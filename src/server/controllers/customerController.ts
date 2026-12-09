import net from 'node:net';
import type { Request, Response } from 'express';
import { getDatabase, runInTransaction } from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import {
  generateSessionToken,
  hashSessionToken,
  verifyPassword,
} from '../utils/password.ts';
import {
  validateAppointmentRequestPayload,
  validateEmailChangeRequestPayload,
  validateProfileUpdateRequest,
  validateServiceRequestPayload,
  validateVehicleRequest,
} from '../validators/customerValidator.ts';

interface CustomerProfileRow {
  id: number;
  account_code: string;
  full_name: string;
  phone_e164: string;
  email: string;
  home_area: string | null;
  role: 'customer' | 'staff' | 'admin';
  status: 'active' | 'suspended';
  created_at_eat_iso: string;
  created_at_eat_display: string;
  updated_at_eat_iso: string;
  updated_at_eat_display: string;
}

const PRIVILEGED_BODY_KEYS = new Set([
  'role',
  'status',
  'permissions',
  'privileges',
  'id',
  'user_id',
  'userId',
  'customer_id',
  'customerId',
  'account_code',
  'accountCode',
  'is_admin',
  'isAdmin',
  'is_staff',
  'isStaff',
  'is_superuser',
  'isSuperuser',
  'password_hash',
  'passwordHash',
  'email_verified',
  'emailVerified',
]);

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local')) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (ipVersion === 6) {
    return (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
  return false;
}

function getConfiguredEmailWebhook(): URL | null {
  const rawUrl = process.env.EMAIL_VERIFICATION_WEBHOOK_URL?.trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function verifyOwnedVehicleId(
  customerId: number,
  userId: number,
  vehicleId: number,
  ipAddress: string | undefined,
  res: Response,
): boolean {
  const db = getDatabase();
  const vehicle = db
    .prepare('SELECT id, customer_id FROM vehicles WHERE id = ? LIMIT 1')
    .get(vehicleId) as { id: number; customer_id: number } | undefined;

  if (!vehicle) {
    res.status(404).json({
      error: 'Selected vehicle was not found.',
      fieldErrors: { vehicle_id: 'Vehicle not found.' },
    });
    return false;
  }

  if (vehicle.customer_id !== customerId) {
    const nowEat = getNowEat();
    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      vehicle.customer_id,
      'ACCESS_DENIED_VEHICLE_REFERENCE',
      `Blocked attempt by customer #${customerId} to attach vehicle #${vehicleId} belonging to customer #${vehicle.customer_id}.`,
      ipAddress || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(403).json({
      error: 'Access denied. You cannot attach another customer’s vehicle to your request.',
      fieldErrors: { vehicle_id: 'Vehicle belongs to another customer.' },
    });
    return false;
  }

  return true;
}

export function getCustomerPortalData(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const profile = db
    .prepare(
      `SELECT
        c.id,
        c.account_code,
        c.full_name,
        c.phone_e164,
        u.email,
        c.home_area,
        u.role,
        u.status,
        c.created_at_eat_iso,
        c.created_at_eat_display,
        c.updated_at_eat_iso,
        c.updated_at_eat_display
      FROM customers c
      INNER JOIN users u ON u.id = c.user_id
      WHERE c.id = ?
      LIMIT 1`,
    )
    .get(customerId) as CustomerProfileRow | undefined;

  if (!profile) {
    res.status(404).json({ error: 'Customer profile not found.' });
    return;
  }

  const pendingEmailChange = db
    .prepare(
      `SELECT
        pending_email,
        created_at_eat_display,
        expires_at_ms
      FROM email_change_requests
      WHERE customer_id = ?
        AND verified_at_eat_iso IS NULL
        AND expires_at_ms > ?
      ORDER BY id DESC
      LIMIT 1`,
    )
    .get(customerId, Date.now()) as
    | { pending_email: string; created_at_eat_display: string; expires_at_ms: number }
    | undefined;

  const vehicles = db
    .prepare(
      `SELECT
        id,
        customer_id,
        plate_number,
        make_model,
        vehicle_year,
        notes,
        created_at_eat_iso,
        created_at_eat_display
      FROM vehicles
      WHERE customer_id = ?
      ORDER BY id DESC`,
    )
    .all(customerId);

  const serviceRequests = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.customer_id = ?
      ORDER BY sr.id DESC`,
    )
    .all(customerId);

  const appointmentRequests = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.customer_id = ?
      ORDER BY ar.id DESC`,
    )
    .all(customerId);

  const repairJobs = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.customer_id = ?
      ORDER BY rj.id DESC`,
    )
    .all(customerId);

  const serviceHistory = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.customer_id = ?
      ORDER BY sh.id DESC`,
    )
    .all(customerId);

  const auditLogs = db
    .prepare(
      `SELECT
        id,
        action,
        details,
        occurred_at_eat_iso,
        occurred_at_eat_display
      FROM audit_logs
      WHERE target_customer_id = ?
      ORDER BY id DESC
      LIMIT 15`,
    )
    .all(customerId);

  res.status(200).json({
    customer: {
      id: profile.id,
      accountCode: profile.account_code,
      fullName: profile.full_name,
      phoneE164: profile.phone_e164,
      email: profile.email,
      homeArea: profile.home_area,
      role: profile.role,
      status: profile.status,
      createdAtEatIso: profile.created_at_eat_iso,
      createdAtEatDisplay: profile.created_at_eat_display,
      updatedAtEatIso: profile.updated_at_eat_iso,
      updatedAtEatDisplay: profile.updated_at_eat_display || profile.created_at_eat_display,
    },
    emailVerificationConfigured: Boolean(getConfiguredEmailWebhook()),
    pendingEmailChange: pendingEmailChange
      ? {
          pendingEmail: pendingEmailChange.pending_email,
          requestedAtEatDisplay: pendingEmailChange.created_at_eat_display,
          expiresAtMs: pendingEmailChange.expires_at_ms,
        }
      : null,
    vehicles,
    serviceRequests,
    appointmentRequests,
    repairJobs,
    serviceHistory,
    auditLogs,
  });
}

export function updateCustomerProfile(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const db = getDatabase();

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    const attemptedPrivilegedKeys = Object.keys(req.body as Record<string, unknown>).filter((key) =>
      PRIVILEGED_BODY_KEYS.has(key),
    );
    if (attemptedPrivilegedKeys.length > 0) {
      const nowEat = getNowEat();
      db.prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        userId,
        customerId,
        'PROFILE_FORBIDDEN_FIELD_ATTEMPT',
        `Blocked attempt to modify protected system fields (${attemptedPrivilegedKeys.join(', ')}) on customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

      res.status(403).json({
        error:
          'Protected account fields (Customer ID, Role, Permissions, Status) cannot be edited.',
      });
      return;
    }
  }

  const validation = validateProfileUpdateRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, submittedEmail, homeArea } = validation.data;

  // Enforce FR-08 rule: Do not change the authenticated login identity merely by updating a normal profile field
  const currentUserRow = db
    .prepare('SELECT email, role, status FROM users WHERE id = ? LIMIT 1')
    .get(userId) as { email: string; role: string; status: string } | undefined;

  if (!currentUserRow) {
    res.status(404).json({ error: 'Authenticated account not found.' });
    return;
  }

  if (submittedEmail !== null && submittedEmail !== currentUserRow.email) {
    const nowEat = getNowEat();
    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      customerId,
      'EMAIL_DIRECT_MUTATION_BLOCKED',
      `Blocked direct email modification attempt via regular profile PATCH on customer #${customerId}.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(403).json({
      error:
        'Your sign-in email cannot be changed directly as a regular profile field. Use the verified email-change workflow.',
      fieldErrors: {
        email:
          'Sign-in email requires identity confirmation and verification. Use the Change Sign-In Email section.',
      },
    });
    return;
  }

  // Ensure the updated phone number is not already registered to ANOTHER user
  const phoneConflict = db
    .prepare('SELECT id FROM users WHERE phone_e164 = ? AND id != ? LIMIT 1')
    .get(phoneE164, userId) as { id: number } | undefined;

  if (phoneConflict) {
    res.status(409).json({
      error: 'Phone number is already registered to another customer.',
      fieldErrors: {
        phone: 'This phone number is already registered to another customer account.',
      },
    });
    return;
  }

  const nowEat = getNowEat();

  try {
    const updated = runInTransaction((txDb) => {
      txDb
        .prepare(
          `UPDATE users
           SET full_name = ?,
               phone_e164 = ?,
               updated_at_eat_iso = ?,
               updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(fullName, phoneE164, nowEat.iso, nowEat.display, userId);

      txDb
        .prepare(
          `UPDATE customers
           SET full_name = ?,
               phone_e164 = ?,
               home_area = ?,
               updated_at_eat_iso = ?,
               updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(fullName, phoneE164, homeArea, nowEat.iso, nowEat.display, customerId);

      txDb
        .prepare(
          `INSERT INTO audit_logs (
            actor_user_id,
            target_customer_id,
            action,
            details,
            ip_address,
            occurred_at_eat_iso,
            occurred_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          customerId,
          'PROFILE_UPDATED',
          `Updated customer personal details (${fullName}, ${phoneE164}). Login email remained ${currentUserRow.email}.`,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );

      return txDb
        .prepare(
          `SELECT
            c.id,
            c.account_code,
            c.full_name,
            c.phone_e164,
            u.email,
            c.home_area,
            u.role,
            u.status,
            c.created_at_eat_iso,
            c.created_at_eat_display,
            c.updated_at_eat_iso,
            c.updated_at_eat_display
          FROM customers c
          INNER JOIN users u ON u.id = c.user_id
          WHERE c.id = ?
          LIMIT 1`,
        )
        .get(customerId) as unknown as CustomerProfileRow;
    });

    // Confirm success ONLY after transaction commit completes
    res.status(200).json({
      message: 'Profile Updated!',
      customer: {
        id: updated.id,
        accountCode: updated.account_code,
        fullName: updated.full_name,
        phoneE164: updated.phone_e164,
        email: updated.email,
        homeArea: updated.home_area,
        role: updated.role,
        status: updated.status,
        createdAtEatIso: updated.created_at_eat_iso,
        createdAtEatDisplay: updated.created_at_eat_display,
        updatedAtEatIso: updated.updated_at_eat_iso,
        updatedAtEatDisplay: updated.updated_at_eat_display,
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({
        error: 'Phone number is already taken by another customer.',
        fieldErrors: {
          phone: 'Phone number is already in use.',
        },
      });
      return;
    }

    console.error('Failed to update customer profile:', error);
    res.status(500).json({
      error: 'Unable to save your profile updates right now. Please try again.',
    });
  }
}

export async function requestCustomerEmailChange(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const db = getDatabase();

  const validation = validateEmailChangeRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { newEmail, currentPassword } = validation.data;

  const userRow = db
    .prepare('SELECT id, full_name, email, password_hash FROM users WHERE id = ? LIMIT 1')
    .get(userId) as
    | { id: number; full_name: string; email: string; password_hash: string }
    | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Authenticated account not found.' });
    return;
  }

  if (newEmail === userRow.email) {
    res.status(400).json({
      error: 'The new email address is the same as your current sign-in email.',
      fieldErrors: {
        new_email: 'Enter a different email address from your current sign-in email.',
      },
    });
    return;
  }

  const emailConflict = db
    .prepare('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1')
    .get(newEmail, userId) as { id: number } | undefined;

  if (emailConflict) {
    res.status(409).json({
      error: 'This email address is already registered to another account.',
      fieldErrors: {
        new_email: 'This email address is already in use by another account.',
      },
    });
    return;
  }

  const passwordValid = await verifyPassword(currentPassword, userRow.password_hash);
  if (!passwordValid) {
    const nowEat = getNowEat();
    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      customerId,
      'EMAIL_CHANGE_REAUTH_FAILED',
      `Incorrect password supplied during email-change request for customer #${customerId}.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(401).json({
      error: 'Current password is incorrect. Your sign-in email remains unchanged.',
      fieldErrors: {
        current_password: 'Incorrect current password.',
      },
    });
    return;
  }

  const webhookUrl = getConfiguredEmailWebhook();
  const nowEat = getNowEat();

  if (!webhookUrl) {
    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      customerId,
      'EMAIL_CHANGE_UNAVAILABLE_NO_TRANSPORT',
      `Blocked unverified email change to ${newEmail} because automated email delivery is not configured.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(503).json({
      code: 'EMAIL_DELIVERY_NOT_CONFIGURED',
      error:
        'Automated email verification delivery is not configured on this server. To protect your sign-in identity, your email cannot be changed without inbox verification. Please contact Entebbe Central Garage staff or configure an email delivery provider.',
    });
    return;
  }

  const { rawToken, tokenHash } = generateSessionToken();
  const expiresAtMs = Date.now() + 30 * 60 * 1000;

  try {
    runInTransaction((txDb) => {
      txDb
        .prepare('DELETE FROM email_change_requests WHERE user_id = ? AND verified_at_eat_iso IS NULL')
        .run(userId);

      txDb
        .prepare(
          `INSERT INTO email_change_requests (
            user_id,
            customer_id,
            current_email,
            pending_email,
            token_hash,
            expires_at_ms,
            created_at_eat_iso,
            created_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          userId,
          customerId,
          userRow.email,
          newEmail,
          tokenHash,
          expiresAtMs,
          nowEat.iso,
          nowEat.display,
        );
    });

    const apiKey = process.env.EMAIL_VERIFICATION_API_KEY?.trim();
    const appBaseUrl = process.env.APP_URL?.trim() || '';
    const dispatchRes = await fetch(webhookUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        type: 'email_change_verification',
        recipientEmail: newEmail,
        recipientName: userRow.full_name,
        verificationToken: rawToken,
        verificationUrl: appBaseUrl
          ? `${appBaseUrl.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawToken)}`
          : undefined,
        expiresAtIso: new Date(expiresAtMs).toISOString(),
      }),
    });

    if (!dispatchRes.ok) {
      db.prepare('DELETE FROM email_change_requests WHERE token_hash = ?').run(tokenHash);
      res.status(502).json({
        error: 'Unable to send the verification email right now. Your sign-in email remains unchanged.',
      });
      return;
    }

    db.prepare(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      userId,
      customerId,
      'EMAIL_CHANGE_VERIFICATION_SENT',
      `Dispatched email verification for pending email ${newEmail}. Current email remains ${userRow.email} until verified.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(202).json({
      message: `Verification instructions were sent to ${newEmail}. Your sign-in email will remain ${userRow.email} until verified.`,
      pendingEmailChange: {
        pendingEmail: newEmail,
        requestedAtEatDisplay: nowEat.display,
        expiresAtMs,
      },
    });
  } catch (error) {
    console.error('Email change dispatch error:', error);
    db.prepare('DELETE FROM email_change_requests WHERE token_hash = ?').run(tokenHash);
    res.status(500).json({
      error: 'Unable to initiate email verification right now. Your sign-in email remains unchanged.',
    });
  }
}

export function cancelCustomerEmailChange(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const db = getDatabase();

  db.prepare(
    'DELETE FROM email_change_requests WHERE customer_id = ? AND user_id = ? AND verified_at_eat_iso IS NULL',
  ).run(customerId, userId);

  res.status(200).json({ message: 'Pending email change request cancelled.' });
}

export function verifyCustomerEmailChange(req: Request, res: Response) {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!rawToken || rawToken.length < 20) {
    res.status(400).json({ error: 'Invalid or missing verification token.' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const db = getDatabase();
  const requestRow = db
    .prepare(
      `SELECT id, user_id, customer_id, current_email, pending_email, expires_at_ms, verified_at_eat_iso
       FROM email_change_requests
       WHERE token_hash = ?
       LIMIT 1`,
    )
    .get(tokenHash) as
    | {
        id: number;
        user_id: number;
        customer_id: number;
        current_email: string;
        pending_email: string;
        expires_at_ms: number;
        verified_at_eat_iso: string | null;
      }
    | undefined;

  if (!requestRow || requestRow.verified_at_eat_iso !== null) {
    res.status(400).json({ error: 'Verification token is invalid or has already been used.' });
    return;
  }

  if (Date.now() > requestRow.expires_at_ms) {
    db.prepare('DELETE FROM email_change_requests WHERE id = ?').run(requestRow.id);
    res.status(400).json({ error: 'Verification token has expired. Please request a new one.' });
    return;
  }

  const nowEat = getNowEat();

  try {
    runInTransaction((txDb) => {
      const conflict = txDb
        .prepare('SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1')
        .get(requestRow.pending_email, requestRow.user_id) as { id: number } | undefined;

      if (conflict) {
        throw new Error('EMAIL_ALREADY_IN_USE');
      }

      txDb
        .prepare(
          `UPDATE users
           SET email = ?, updated_at_eat_iso = ?, updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(requestRow.pending_email, nowEat.iso, nowEat.display, requestRow.user_id);

      txDb
        .prepare(
          `UPDATE customers
           SET email = ?, updated_at_eat_iso = ?, updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(requestRow.pending_email, nowEat.iso, nowEat.display, requestRow.customer_id);

      txDb
        .prepare('UPDATE email_change_requests SET verified_at_eat_iso = ? WHERE id = ?')
        .run(nowEat.iso, requestRow.id);

      txDb
        .prepare(
          `INSERT INTO audit_logs (
            actor_user_id,
            target_customer_id,
            action,
            details,
            ip_address,
            occurred_at_eat_iso,
            occurred_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          requestRow.user_id,
          requestRow.customer_id,
          'EMAIL_CHANGE_VERIFIED',
          `Verified email change from ${requestRow.current_email} to ${requestRow.pending_email}.`,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );
    });

    res.status(200).json({
      message: 'Your sign-in email address has been verified and updated.',
      email: requestRow.pending_email,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'EMAIL_ALREADY_IN_USE' || msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({
        error: 'This email address is already used by another account.',
      });
      return;
    }
    console.error('Email verification confirm error:', error);
    res.status(500).json({ error: 'Unable to complete email verification.' });
  }
}

export function getOwnedVehicle(req: AuthenticatedRequest, res: Response) {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const vehicle = db
    .prepare(
      `SELECT
        id,
        customer_id,
        plate_number,
        make_model,
        vehicle_year,
        notes,
        created_at_eat_iso,
        created_at_eat_display
      FROM vehicles
      WHERE id = ? AND customer_id = ?
      LIMIT 1`,
    )
    .get(vehicleId, customerId);

  if (!vehicle) {
    res.status(404).json({ error: 'Vehicle not found.' });
    return;
  }

  res.status(200).json({ vehicle });
}

export function addCustomerVehicle(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateVehicleRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { plateNumber, makeModel, vehicleYear, notes } = validation.data;
  const db = getDatabase();

  const existingPlate = db
    .prepare('SELECT id FROM vehicles WHERE customer_id = ? AND plate_number = ? LIMIT 1')
    .get(customerId, plateNumber) as { id: number } | undefined;

  if (existingPlate) {
    res.status(409).json({
      error: 'You have already registered a vehicle with that number plate.',
      fieldErrors: {
        plate_number: 'This number plate is already registered under your account.',
      },
    });
    return;
  }

  const nowEat = getNowEat();

  const createdVehicle = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO vehicles (
          customer_id,
          plate_number,
          make_model,
          vehicle_year,
          notes,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(customerId, plateNumber, makeModel, vehicleYear, notes, nowEat.iso, nowEat.display);

    const vehicleId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'VEHICLE_REGISTERED',
        `Added vehicle ${plateNumber} (${makeModel}) locked to customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          id,
          customer_id,
          plate_number,
          make_model,
          vehicle_year,
          notes,
          created_at_eat_iso,
          created_at_eat_display
        FROM vehicles
        WHERE id = ?`,
      )
      .get(vehicleId);
  });

  res.status(201).json({
    message: 'Vehicle saved to your private account.',
    vehicle: createdVehicle,
  });
}

export function deleteCustomerVehicle(req: AuthenticatedRequest, res: Response) {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM vehicles WHERE id = ? AND customer_id = ?')
      .run(vehicleId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'VEHICLE_REMOVED',
        `Removed vehicle #${vehicleId} from customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Vehicle removed.' });
}

// --- Service Requests (FR-10 Ownership Isolated) ---

export function getCustomerServiceRequests(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceRequests = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.customer_id = ?
      ORDER BY sr.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ serviceRequests });
}

export function getOwnedServiceRequest(req: AuthenticatedRequest, res: Response) {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceRequest = db
    .prepare(
      `SELECT
        sr.id,
        sr.customer_id,
        sr.vehicle_id,
        v.plate_number AS vehicle_plate,
        sr.service_type,
        sr.description,
        sr.status,
        sr.created_at_eat_iso,
        sr.created_at_eat_display
      FROM service_requests sr
      LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
      WHERE sr.id = ? AND sr.customer_id = ?
      LIMIT 1`,
    )
    .get(requestId, customerId);

  if (!serviceRequest) {
    res.status(404).json({ error: 'Service request not found.' });
    return;
  }

  res.status(200).json({ serviceRequest });
}

export function createCustomerServiceRequest(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateServiceRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, serviceType, description } = validation.data;
  if (vehicleId !== null && !verifyOwnedVehicleId(customerId, userId, vehicleId, req.ip, res)) {
    return;
  }

  const nowEat = getNowEat();
  const created = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO service_requests (
          customer_id,
          vehicle_id,
          service_type,
          description,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, 'Submitted', ?, ?)`,
      )
      .run(customerId, vehicleId, serviceType, description, nowEat.iso, nowEat.display);

    const requestId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'SERVICE_REQUEST_CREATED',
        `Submitted service request #${requestId} (${serviceType}) for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          sr.id,
          sr.customer_id,
          sr.vehicle_id,
          v.plate_number AS vehicle_plate,
          sr.service_type,
          sr.description,
          sr.status,
          sr.created_at_eat_iso,
          sr.created_at_eat_display
        FROM service_requests sr
        LEFT JOIN vehicles v ON v.id = sr.vehicle_id AND v.customer_id = sr.customer_id
        WHERE sr.id = ? AND sr.customer_id = ?
        LIMIT 1`,
      )
      .get(requestId, customerId);
  });

  res.status(201).json({
    message: 'Service request submitted to Lunyo Garage.',
    serviceRequest: created,
  });
}

export function deleteOwnedServiceRequest(req: AuthenticatedRequest, res: Response) {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM service_requests WHERE id = ? AND customer_id = ?')
      .run(requestId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'SERVICE_REQUEST_CANCELLED',
        `Removed service request #${requestId} for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Service request cancelled.' });
}

// --- Appointment Requests (FR-10 Ownership Isolated) ---

export function getCustomerAppointments(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const appointmentRequests = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.customer_id = ?
      ORDER BY ar.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ appointmentRequests });
}

export function getOwnedAppointment(req: AuthenticatedRequest, res: Response) {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const appointment = db
    .prepare(
      `SELECT
        ar.id,
        ar.customer_id,
        ar.vehicle_id,
        v.plate_number AS vehicle_plate,
        ar.preferred_date,
        ar.preferred_time,
        ar.reason,
        ar.status,
        ar.created_at_eat_iso,
        ar.created_at_eat_display
      FROM appointment_requests ar
      LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
      WHERE ar.id = ? AND ar.customer_id = ?
      LIMIT 1`,
    )
    .get(appointmentId, customerId);

  if (!appointment) {
    res.status(404).json({ error: 'Appointment request not found.' });
    return;
  }

  res.status(200).json({ appointment });
}

export function createCustomerAppointment(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  const validation = validateAppointmentRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, preferredDate, preferredTime, reason } = validation.data;
  if (vehicleId !== null && !verifyOwnedVehicleId(customerId, userId, vehicleId, req.ip, res)) {
    return;
  }

  const nowEat = getNowEat();
  const created = runInTransaction((txDb) => {
    const insertRes = txDb
      .prepare(
        `INSERT INTO appointment_requests (
          customer_id,
          vehicle_id,
          preferred_date,
          preferred_time,
          reason,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, 'Pending', ?, ?)`,
      )
      .run(
        customerId,
        vehicleId,
        preferredDate,
        preferredTime,
        reason,
        nowEat.iso,
        nowEat.display,
      );

    const appointmentId = Number(insertRes.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'APPOINTMENT_REQUESTED',
        `Requested appointment #${appointmentId} for ${preferredDate} at ${preferredTime}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

    return txDb
      .prepare(
        `SELECT
          ar.id,
          ar.customer_id,
          ar.vehicle_id,
          v.plate_number AS vehicle_plate,
          ar.preferred_date,
          ar.preferred_time,
          ar.reason,
          ar.status,
          ar.created_at_eat_iso,
          ar.created_at_eat_display
        FROM appointment_requests ar
        LEFT JOIN vehicles v ON v.id = ar.vehicle_id AND v.customer_id = ar.customer_id
        WHERE ar.id = ? AND ar.customer_id = ?
        LIMIT 1`,
      )
      .get(appointmentId, customerId);
  });

  res.status(201).json({
    message: 'Appointment request saved to your account.',
    appointment: created,
  });
}

export function deleteOwnedAppointment(req: AuthenticatedRequest, res: Response) {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const nowEat = getNowEat();

  runInTransaction((txDb) => {
    txDb
      .prepare('DELETE FROM appointment_requests WHERE id = ? AND customer_id = ?')
      .run(appointmentId, customerId);

    txDb
      .prepare(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        customerId,
        'APPOINTMENT_CANCELLED',
        `Cancelled appointment request #${appointmentId} for customer #${customerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  res.status(200).json({ message: 'Appointment request cancelled.' });
}

// --- Repair Jobs & Service History (FR-10 Ownership Isolated) ---

export function getCustomerRepairJobs(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const repairJobs = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.customer_id = ?
      ORDER BY rj.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ repairJobs });
}

export function getOwnedRepairJob(req: AuthenticatedRequest, res: Response) {
  const jobId = Number(req.params.jobId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const repairJob = db
    .prepare(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.status,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      WHERE rj.id = ? AND rj.customer_id = ?
      LIMIT 1`,
    )
    .get(jobId, customerId);

  if (!repairJob) {
    res.status(404).json({ error: 'Repair job record not found.' });
    return;
  }

  res.status(200).json({ repairJob });
}

export function getCustomerServiceHistory(req: AuthenticatedRequest, res: Response) {
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const serviceHistory = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.customer_id = ?
      ORDER BY sh.id DESC`,
    )
    .all(customerId);

  res.status(200).json({ serviceHistory });
}

export function getOwnedServiceHistoryRecord(req: AuthenticatedRequest, res: Response) {
  const historyId = Number(req.params.historyId);
  const customerId = req.authUser!.customerId!;
  const db = getDatabase();

  const record = db
    .prepare(
      `SELECT
        sh.id,
        sh.customer_id,
        sh.vehicle_id,
        v.plate_number AS vehicle_plate,
        sh.service_type,
        sh.status,
        sh.summary,
        sh.recorded_at_eat_iso,
        sh.recorded_at_eat_display
      FROM service_history sh
      LEFT JOIN vehicles v ON v.id = sh.vehicle_id AND v.customer_id = sh.customer_id
      WHERE sh.id = ? AND sh.customer_id = ?
      LIMIT 1`,
    )
    .get(historyId, customerId);

  if (!record) {
    res.status(404).json({ error: 'Service history record not found.' });
    return;
  }

  res.status(200).json({ serviceHistoryRecord: record });
}

// --- Staff / Admin Management Endpoints (RBAC Protected) ---

export function listCustomersForStaff(_req: AuthenticatedRequest, res: Response) {
  const db = getDatabase();
  const customers = db
    .prepare(
      `SELECT
        id,
        account_code,
        full_name,
        phone_e164,
        email,
        home_area,
        created_at_eat_display
      FROM customers
      ORDER BY id DESC
      LIMIT 100`,
    )
    .all();

  res.status(200).json({ customers });
}

export function listAuditLogsForAdmin(_req: AuthenticatedRequest, res: Response) {
  const db = getDatabase();
  const auditLogs = db
    .prepare(
      `SELECT
        id,
        actor_user_id,
        target_customer_id,
        action,
        details,
        occurred_at_eat_iso,
        occurred_at_eat_display
      FROM audit_logs
      ORDER BY id DESC
      LIMIT 100`,
    )
    .all();

  res.status(200).json({ auditLogs });
}
