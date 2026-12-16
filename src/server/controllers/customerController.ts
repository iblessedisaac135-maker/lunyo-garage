import net from 'node:net';
import type { NextFunction, Request, Response } from 'express';
import {
  DatabaseNotConfiguredError,
  DatabaseTemporarilyUnavailableError,
  isUniqueViolation,
  query,
  queryOne,
  runInTransaction,
} from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import {
  generateSessionToken,
  hashSessionToken,
  verifyPassword,
} from '../utils/password.ts';
import { extractClientIp } from '../utils/sessionCookie.ts';
import {
  validateAppointmentRequestPayload,
  validateEmailChangeRequestPayload,
  validateProfileUpdateRequest,
  validateServiceRequestPayload,
  validateVehicleRequest,
} from '../validators/customerValidator.ts';

interface CustomerProfileRow {
  id: string | number;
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

function mapVehicleRow(row: Record<string, unknown>) {
  return {
    ...row,
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    vehicle_year: row.vehicle_year !== null && row.vehicle_year !== undefined ? Number(row.vehicle_year) : null,
  };
}

function mapChildCustomerRecord(row: Record<string, unknown>) {
  return {
    ...row,
    id: Number(row.id),
    customer_id: Number(row.customer_id),
    vehicle_id:
      row.vehicle_id !== null && row.vehicle_id !== undefined ? Number(row.vehicle_id) : null,
  };
}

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

async function verifyOwnedVehicleId(
  customerId: number,
  userId: number,
  vehicleId: number,
  ipAddress: string,
  res: Response,
): Promise<boolean> {
  const vehicle = await queryOne<{ id: string | number; customer_id: string | number }>(
    'SELECT id, customer_id FROM vehicles WHERE id = $1 LIMIT 1',
    [vehicleId],
  );

  if (!vehicle) {
    res.status(404).json({
      error: 'Selected vehicle was not found.',
      fieldErrors: { vehicle_id: 'Vehicle not found.' },
    });
    return false;
  }

  const ownerCustomerId = Number(vehicle.customer_id);
  if (ownerCustomerId !== customerId) {
    const nowEat = getNowEat();
    await query(
      `INSERT INTO audit_logs (
        actor_user_id,
        target_customer_id,
        action,
        details,
        ip_address,
        occurred_at_eat_iso,
        occurred_at_eat_display
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        userId,
        ownerCustomerId,
        'ACCESS_DENIED_VEHICLE_REFERENCE',
        `Blocked attempt by customer #${customerId} to attach vehicle #${vehicleId} belonging to customer #${ownerCustomerId}.`,
        ipAddress || null,
        nowEat.iso,
        nowEat.display,
      ],
    );

    res.status(403).json({
      error: 'Access denied. You cannot attach another customer’s vehicle to your request.',
      fieldErrors: { vehicle_id: 'Vehicle belongs to another customer.' },
    });
    return false;
  }

  return true;
}

export async function getCustomerPortalData(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;

  try {
    const profile = await queryOne<CustomerProfileRow>(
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
      WHERE c.id = $1
      LIMIT 1`,
      [customerId],
    );

    if (!profile) {
      res.status(404).json({ error: 'Customer profile not found.' });
      return;
    }

    const [
      pendingEmailRes,
      vehiclesRes,
      serviceRequestsRes,
      appointmentsRes,
      repairJobsRes,
      serviceHistoryRes,
      auditLogsRes,
    ] = await Promise.all([
      query<{
        pending_email: string;
        created_at_eat_display: string;
        expires_at_ms: string | number;
      }>(
        `SELECT
          pending_email,
          created_at_eat_display,
          expires_at_ms
        FROM email_change_requests
        WHERE customer_id = $1
          AND verified_at_eat_iso IS NULL
          AND expires_at_ms > $2
        ORDER BY id DESC
        LIMIT 1`,
        [customerId, Date.now()],
      ),
      query<Record<string, unknown>>(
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
        WHERE customer_id = $1
        ORDER BY id DESC`,
        [customerId],
      ),
      query<Record<string, unknown>>(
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
        WHERE sr.customer_id = $1
        ORDER BY sr.id DESC`,
        [customerId],
      ),
      query<Record<string, unknown>>(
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
        WHERE ar.customer_id = $1
        ORDER BY ar.id DESC`,
        [customerId],
      ),
      query<Record<string, unknown>>(
        `SELECT
          rj.id,
          rj.customer_id,
          rj.vehicle_id,
          v.plate_number AS vehicle_plate,
          rj.job_code,
          rj.title,
          rj.diagnosis_notes,
          rj.work_notes,
          rj.priority,
          rj.estimated_cost_ugx,
          u.full_name AS assigned_mechanic_name,
          rj.status,
          rj.updated_at_eat_iso,
          rj.updated_at_eat_display
        FROM repair_jobs rj
        LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
        LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
        WHERE rj.customer_id = $1
        ORDER BY rj.id DESC`,
        [customerId],
      ),
      query<Record<string, unknown>>(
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
        WHERE sh.customer_id = $1
        ORDER BY sh.id DESC`,
        [customerId],
      ),
      query<{
        id: string | number;
        action: string;
        details: string;
        occurred_at_eat_iso: string;
        occurred_at_eat_display: string;
      }>(
        `SELECT
          id,
          action,
          details,
          occurred_at_eat_iso,
          occurred_at_eat_display
        FROM audit_logs
        WHERE target_customer_id = $1
        ORDER BY id DESC
        LIMIT 15`,
        [customerId],
      ),
    ]);

    const pendingEmailChange = pendingEmailRes.rows[0];

    res.status(200).json({
      customer: {
        id: Number(profile.id),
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
            expiresAtMs: Number(pendingEmailChange.expires_at_ms),
          }
        : null,
      vehicles: vehiclesRes.rows.map(mapVehicleRow),
      serviceRequests: serviceRequestsRes.rows.map(mapChildCustomerRecord),
      appointmentRequests: appointmentsRes.rows.map(mapChildCustomerRecord),
      repairJobs: repairJobsRes.rows.map(mapChildCustomerRecord),
      serviceHistory: serviceHistoryRes.rows.map(mapChildCustomerRecord),
      auditLogs: auditLogsRes.rows.map((log) => ({
        ...log,
        id: Number(log.id),
      })),
    });
  } catch (error) {
    next(error);
  }
}

export async function updateCustomerProfile(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);

  try {
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
      const attemptedPrivilegedKeys = Object.keys(req.body as Record<string, unknown>).filter(
        (key) => PRIVILEGED_BODY_KEYS.has(key),
      );
      if (attemptedPrivilegedKeys.length > 0) {
        const nowEat = getNowEat();
        await query(
          `INSERT INTO audit_logs (
            actor_user_id,
            target_customer_id,
            action,
            details,
            ip_address,
            occurred_at_eat_iso,
            occurred_at_eat_display
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            userId,
            customerId,
            'PROFILE_FORBIDDEN_FIELD_ATTEMPT',
            `Blocked attempt to modify protected system fields (${attemptedPrivilegedKeys.join(', ')}) on customer #${customerId}.`,
            clientIp,
            nowEat.iso,
            nowEat.display,
          ],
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

    const currentUserRow = await queryOne<{ email: string; role: string; status: string }>(
      'SELECT email, role, status FROM users WHERE id = $1 LIMIT 1',
      [userId],
    );

    if (!currentUserRow) {
      res.status(404).json({ error: 'Authenticated account not found.' });
      return;
    }

    if (submittedEmail !== null && submittedEmail !== currentUserRow.email) {
      const nowEat = getNowEat();
      await query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'EMAIL_DIRECT_MUTATION_BLOCKED',
          `Blocked direct email modification attempt via regular profile PATCH on customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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
    const phoneConflict = await queryOne<{ id: string | number }>(
      'SELECT id FROM users WHERE phone_e164 = $1 AND id != $2 LIMIT 1',
      [phoneE164, userId],
    );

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

    const updated = await runInTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET full_name = $1,
             phone_e164 = $2,
             updated_at_eat_iso = $3,
             updated_at_eat_display = $4
         WHERE id = $5`,
        [fullName, phoneE164, nowEat.iso, nowEat.display, userId],
      );

      await client.query(
        `UPDATE customers
         SET full_name = $1,
             phone_e164 = $2,
             home_area = $3,
             updated_at_eat_iso = $4,
             updated_at_eat_display = $5
         WHERE id = $6`,
        [fullName, phoneE164, homeArea, nowEat.iso, nowEat.display, customerId],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'PROFILE_UPDATED',
          `Updated customer personal details (${fullName}, ${phoneE164}). Login email remained ${currentUserRow.email}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const resRow = await client.query<CustomerProfileRow>(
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
        WHERE c.id = $1
        LIMIT 1`,
        [customerId],
      );

      return resRow.rows[0];
    });

    res.status(200).json({
      message: 'Profile Updated!',
      customer: {
        id: Number(updated.id),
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
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }

    if (isUniqueViolation(error)) {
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

export async function requestCustomerEmailChange(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);

  const validation = validateEmailChangeRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { newEmail, currentPassword } = validation.data;

  try {
    const userRow = await queryOne<{
      id: string | number;
      full_name: string;
      email: string;
      password_hash: string;
    }>('SELECT id, full_name, email, password_hash FROM users WHERE id = $1 LIMIT 1', [userId]);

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

    const emailConflict = await queryOne<{ id: string | number }>(
      'SELECT id FROM users WHERE email = $1 AND id != $2 LIMIT 1',
      [newEmail, userId],
    );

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
      await query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'EMAIL_CHANGE_REAUTH_FAILED',
          `Incorrect password supplied during email-change request for customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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
      await query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'EMAIL_CHANGE_UNAVAILABLE_NO_TRANSPORT',
          `Blocked unverified email change to ${newEmail} because automated email delivery is not configured.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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
      await runInTransaction(async (client) => {
        await client.query(
          'DELETE FROM email_change_requests WHERE user_id = $1 AND verified_at_eat_iso IS NULL',
          [userId],
        );

        await client.query(
          `INSERT INTO email_change_requests (
            user_id,
            customer_id,
            current_email,
            pending_email,
            token_hash,
            expires_at_ms,
            created_at_eat_iso,
            created_at_eat_display
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            userId,
            customerId,
            userRow.email,
            newEmail,
            tokenHash,
            expiresAtMs,
            nowEat.iso,
            nowEat.display,
          ],
        );
      });

      const apiKey = process.env.EMAIL_VERIFICATION_API_KEY?.trim();
      const appBaseUrl = process.env.APP_URL?.trim() || process.env.URL?.trim() || '';
      const dispatchRes = await fetch(webhookUrl.toString(), {
        method: 'POST',
        signal: AbortSignal.timeout(5_000),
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
        await query('DELETE FROM email_change_requests WHERE token_hash = $1', [tokenHash]);
        res.status(502).json({
          error:
            'Unable to send the verification email right now. Your sign-in email remains unchanged.',
        });
        return;
      }

      await query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'EMAIL_CHANGE_VERIFICATION_SENT',
          `Dispatched email verification for pending email ${newEmail}. Current email remains ${userRow.email} until verified.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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
      if (
        error instanceof DatabaseNotConfiguredError ||
        error instanceof DatabaseTemporarilyUnavailableError
      ) {
        next(error);
        return;
      }
      console.error('Email change dispatch error:', error);
      await query('DELETE FROM email_change_requests WHERE token_hash = $1', [tokenHash]).catch(
        () => {},
      );
      res.status(500).json({
        error:
          'Unable to initiate email verification right now. Your sign-in email remains unchanged.',
      });
    }
  } catch (error) {
    next(error);
  }
}

export async function cancelCustomerEmailChange(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;

  try {
    await query(
      'DELETE FROM email_change_requests WHERE customer_id = $1 AND user_id = $2 AND verified_at_eat_iso IS NULL',
      [customerId, userId],
    );

    res.status(200).json({ message: 'Pending email change request cancelled.' });
  } catch (error) {
    next(error);
  }
}

export async function verifyCustomerEmailChange(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!rawToken || rawToken.length < 20) {
    res.status(400).json({ error: 'Invalid or missing verification token.' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const clientIp = extractClientIp(req);

  try {
    const requestRow = await queryOne<{
      id: string | number;
      user_id: string | number;
      customer_id: string | number;
      current_email: string;
      pending_email: string;
      expires_at_ms: string | number;
      verified_at_eat_iso: string | null;
    }>(
      `SELECT id, user_id, customer_id, current_email, pending_email, expires_at_ms, verified_at_eat_iso
       FROM email_change_requests
       WHERE token_hash = $1
       LIMIT 1`,
      [tokenHash],
    );

    if (!requestRow || requestRow.verified_at_eat_iso !== null) {
      res.status(400).json({ error: 'Verification token is invalid or has already been used.' });
      return;
    }

    const requestId = Number(requestRow.id);
    const userId = Number(requestRow.user_id);
    const customerId = Number(requestRow.customer_id);

    if (Date.now() > Number(requestRow.expires_at_ms)) {
      await query('DELETE FROM email_change_requests WHERE id = $1', [requestId]);
      res.status(400).json({ error: 'Verification token has expired. Please request a new one.' });
      return;
    }

    const nowEat = getNowEat();

    await runInTransaction(async (client) => {
      const conflictRes = await client.query<{ id: string | number }>(
        'SELECT id FROM users WHERE email = $1 AND id != $2 LIMIT 1',
        [requestRow.pending_email, userId],
      );

      if (conflictRes.rows.length > 0) {
        throw new Error('EMAIL_ALREADY_IN_USE');
      }

      await client.query(
        `UPDATE users
         SET email = $1, updated_at_eat_iso = $2, updated_at_eat_display = $3
         WHERE id = $4`,
        [requestRow.pending_email, nowEat.iso, nowEat.display, userId],
      );

      await client.query(
        `UPDATE customers
         SET email = $1, updated_at_eat_iso = $2, updated_at_eat_display = $3
         WHERE id = $4`,
        [requestRow.pending_email, nowEat.iso, nowEat.display, customerId],
      );

      await client.query(
        'UPDATE email_change_requests SET verified_at_eat_iso = $1 WHERE id = $2',
        [nowEat.iso, requestId],
      );

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'EMAIL_CHANGE_VERIFIED',
          `Verified email change from ${requestRow.current_email} to ${requestRow.pending_email}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({
      message: 'Your sign-in email address has been verified and updated.',
      email: requestRow.pending_email,
    });
  } catch (error: unknown) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }

    const msg = error instanceof Error ? error.message : '';
    if (msg === 'EMAIL_ALREADY_IN_USE' || isUniqueViolation(error)) {
      res.status(409).json({
        error: 'This email address is already used by another account.',
      });
      return;
    }
    console.error('Email verification confirm error:', error);
    res.status(500).json({ error: 'Unable to complete email verification.' });
  }
}

export async function getOwnedVehicle(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;

  try {
    const vehicle = await queryOne<Record<string, unknown>>(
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
      WHERE id = $1 AND customer_id = $2
      LIMIT 1`,
      [vehicleId, customerId],
    );

    if (!vehicle) {
      res.status(404).json({ error: 'Vehicle not found.' });
      return;
    }

    res.status(200).json({ vehicle: mapVehicleRow(vehicle) });
  } catch (error) {
    next(error);
  }
}

export async function addCustomerVehicle(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);

  const validation = validateVehicleRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { plateNumber, makeModel, vehicleYear, notes } = validation.data;
  const plateNormalized = plateNumber.replace(/[^A-Z0-9]/g, '');

  try {
    const existingPlate = await queryOne<{ id: string | number }>(
      'SELECT id FROM vehicles WHERE customer_id = $1 AND (plate_number = $2 OR plate_normalized = $3) LIMIT 1',
      [customerId, plateNumber, plateNormalized],
    );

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

    const createdVehicle = await runInTransaction(async (client) => {
      const insertRes = await client.query<{ id: string | number }>(
        `INSERT INTO vehicles (
          customer_id,
          plate_number,
          plate_normalized,
          make_model,
          vehicle_year,
          notes,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id`,
        [
          customerId,
          plateNumber,
          plateNormalized,
          makeModel,
          vehicleYear,
          notes,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const vehicleId = Number(insertRes.rows[0].id);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'VEHICLE_REGISTERED',
          `Added vehicle ${plateNumber} (${makeModel}) locked to customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const fetchRes = await client.query<Record<string, unknown>>(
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
        WHERE id = $1`,
        [vehicleId],
      );

      return fetchRes.rows[0];
    });

    res.status(201).json({
      message: 'Vehicle saved to your private account.',
      vehicle: mapVehicleRow(createdVehicle),
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    if (isUniqueViolation(error)) {
      res.status(409).json({
        error: 'You have already registered a vehicle with that number plate.',
        fieldErrors: {
          plate_number: 'This number plate is already registered under your account.',
        },
      });
      return;
    }
    next(error);
  }
}

export async function deleteCustomerVehicle(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const vehicleId = Number(req.params.vehicleId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  try {
    await runInTransaction(async (client) => {
      await client.query('DELETE FROM vehicles WHERE id = $1 AND customer_id = $2', [
        vehicleId,
        customerId,
      ]);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'VEHICLE_REMOVED',
          `Removed vehicle #${vehicleId} from customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Vehicle removed.' });
  } catch (error) {
    next(error);
  }
}

// --- Service Requests (FR-10 Ownership Isolated) ---

export async function getCustomerServiceRequests(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;

  try {
    const result = await query<Record<string, unknown>>(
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
      WHERE sr.customer_id = $1
      ORDER BY sr.id DESC`,
      [customerId],
    );

    res.status(200).json({ serviceRequests: result.rows.map(mapChildCustomerRecord) });
  } catch (error) {
    next(error);
  }
}

export async function getOwnedServiceRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;

  try {
    const serviceRequest = await queryOne<Record<string, unknown>>(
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
      WHERE sr.id = $1 AND sr.customer_id = $2
      LIMIT 1`,
      [requestId, customerId],
    );

    if (!serviceRequest) {
      res.status(404).json({ error: 'Service request not found.' });
      return;
    }

    res.status(200).json({ serviceRequest: mapChildCustomerRecord(serviceRequest) });
  } catch (error) {
    next(error);
  }
}

export async function createCustomerServiceRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);

  const validation = validateServiceRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, serviceType, description } = validation.data;

  try {
    if (
      vehicleId !== null &&
      !(await verifyOwnedVehicleId(customerId, userId, vehicleId, clientIp, res))
    ) {
      return;
    }

    const nowEat = getNowEat();
    const created = await runInTransaction(async (client) => {
      const insertRes = await client.query<{ id: string | number }>(
        `INSERT INTO service_requests (
          customer_id,
          vehicle_id,
          service_type,
          description,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES ($1, $2, $3, $4, 'Submitted', $5, $6)
        RETURNING id`,
        [customerId, vehicleId, serviceType, description, nowEat.iso, nowEat.display],
      );

      const requestId = Number(insertRes.rows[0].id);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'SERVICE_REQUEST_CREATED',
          `Submitted service request #${requestId} (${serviceType}) for customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const fetchRes = await client.query<Record<string, unknown>>(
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
        WHERE sr.id = $1 AND sr.customer_id = $2
        LIMIT 1`,
        [requestId, customerId],
      );

      return fetchRes.rows[0];
    });

    res.status(201).json({
      message: 'Service request submitted to Entebbe Central Garage.',
      serviceRequest: mapChildCustomerRecord(created),
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteOwnedServiceRequest(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const requestId = Number(req.params.requestId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  try {
    await runInTransaction(async (client) => {
      await client.query('DELETE FROM service_requests WHERE id = $1 AND customer_id = $2', [
        requestId,
        customerId,
      ]);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'SERVICE_REQUEST_CANCELLED',
          `Removed service request #${requestId} for customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Service request cancelled.' });
  } catch (error) {
    next(error);
  }
}

// --- Appointment Requests (FR-10 Ownership Isolated) ---

export async function getCustomerAppointments(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;

  try {
    const result = await query<Record<string, unknown>>(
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
      WHERE ar.customer_id = $1
      ORDER BY ar.id DESC`,
      [customerId],
    );

    res.status(200).json({ appointmentRequests: result.rows.map(mapChildCustomerRecord) });
  } catch (error) {
    next(error);
  }
}

export async function getOwnedAppointment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;

  try {
    const appointment = await queryOne<Record<string, unknown>>(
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
      WHERE ar.id = $1 AND ar.customer_id = $2
      LIMIT 1`,
      [appointmentId, customerId],
    );

    if (!appointment) {
      res.status(404).json({ error: 'Appointment request not found.' });
      return;
    }

    res.status(200).json({ appointment: mapChildCustomerRecord(appointment) });
  } catch (error) {
    next(error);
  }
}

export async function createCustomerAppointment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);

  const validation = validateAppointmentRequestPayload(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { vehicleId, preferredDate, preferredTime, reason } = validation.data;

  try {
    if (
      vehicleId !== null &&
      !(await verifyOwnedVehicleId(customerId, userId, vehicleId, clientIp, res))
    ) {
      return;
    }

    const nowEat = getNowEat();
    const created = await runInTransaction(async (client) => {
      const insertRes = await client.query<{ id: string | number }>(
        `INSERT INTO appointment_requests (
          customer_id,
          vehicle_id,
          preferred_date,
          preferred_time,
          reason,
          status,
          created_at_eat_iso,
          created_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, 'Pending', $6, $7)
        RETURNING id`,
        [
          customerId,
          vehicleId,
          preferredDate,
          preferredTime,
          reason,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const appointmentId = Number(insertRes.rows[0].id);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'APPOINTMENT_REQUESTED',
          `Requested appointment #${appointmentId} for ${preferredDate} at ${preferredTime}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const fetchRes = await client.query<Record<string, unknown>>(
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
        WHERE ar.id = $1 AND ar.customer_id = $2
        LIMIT 1`,
        [appointmentId, customerId],
      );

      return fetchRes.rows[0];
    });

    res.status(201).json({
      message: 'Appointment request saved to your account.',
      appointment: mapChildCustomerRecord(created),
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteOwnedAppointment(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const appointmentId = Number(req.params.appointmentId);
  const customerId = req.authUser!.customerId!;
  const userId = req.authUser!.userId;
  const clientIp = extractClientIp(req);
  const nowEat = getNowEat();

  try {
    await runInTransaction(async (client) => {
      await client.query('DELETE FROM appointment_requests WHERE id = $1 AND customer_id = $2', [
        appointmentId,
        customerId,
      ]);

      await client.query(
        `INSERT INTO audit_logs (
          actor_user_id,
          target_customer_id,
          action,
          details,
          ip_address,
          occurred_at_eat_iso,
          occurred_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          userId,
          customerId,
          'APPOINTMENT_CANCELLED',
          `Cancelled appointment request #${appointmentId} for customer #${customerId}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    res.status(200).json({ message: 'Appointment request cancelled.' });
  } catch (error) {
    next(error);
  }
}

// --- Repair Jobs & Service History (FR-10 Ownership Isolated) ---

export async function getCustomerRepairJobs(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;

  try {
    const result = await query<Record<string, unknown>>(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.work_notes,
        rj.priority,
        rj.estimated_cost_ugx,
        rj.status,
        u.full_name AS assigned_mechanic_name,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
      WHERE rj.customer_id = $1
      ORDER BY rj.id DESC`,
      [customerId],
    );

    res.status(200).json({ repairJobs: result.rows.map(mapChildCustomerRecord) });
  } catch (error) {
    next(error);
  }
}

export async function getOwnedRepairJob(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const jobId = Number(req.params.jobId);
  const customerId = req.authUser!.customerId!;

  try {
    const repairJob = await queryOne<Record<string, unknown>>(
      `SELECT
        rj.id,
        rj.customer_id,
        rj.vehicle_id,
        v.plate_number AS vehicle_plate,
        rj.job_code,
        rj.title,
        rj.diagnosis_notes,
        rj.work_notes,
        rj.priority,
        rj.estimated_cost_ugx,
        rj.status,
        u.full_name AS assigned_mechanic_name,
        rj.updated_at_eat_iso,
        rj.updated_at_eat_display
      FROM repair_jobs rj
      LEFT JOIN vehicles v ON v.id = rj.vehicle_id AND v.customer_id = rj.customer_id
      LEFT JOIN users u ON u.id = rj.assigned_mechanic_user_id
      WHERE rj.id = $1 AND rj.customer_id = $2
      LIMIT 1`,
      [jobId, customerId],
    );

    if (!repairJob) {
      res.status(404).json({ error: 'Repair job record not found.' });
      return;
    }

    res.status(200).json({ repairJob: mapChildCustomerRecord(repairJob) });
  } catch (error) {
    next(error);
  }
}

export async function getCustomerServiceHistory(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const customerId = req.authUser!.customerId!;

  try {
    const result = await query<Record<string, unknown>>(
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
      WHERE sh.customer_id = $1
      ORDER BY sh.id DESC`,
      [customerId],
    );

    res.status(200).json({ serviceHistory: result.rows.map(mapChildCustomerRecord) });
  } catch (error) {
    next(error);
  }
}

export async function getOwnedServiceHistoryRecord(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const historyId = Number(req.params.historyId);
  const customerId = req.authUser!.customerId!;

  try {
    const record = await queryOne<Record<string, unknown>>(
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
      WHERE sh.id = $1 AND sh.customer_id = $2
      LIMIT 1`,
      [historyId, customerId],
    );

    if (!record) {
      res.status(404).json({ error: 'Service history record not found.' });
      return;
    }

    res.status(200).json({ serviceHistoryRecord: mapChildCustomerRecord(record) });
  } catch (error) {
    next(error);
  }
}

// --- Staff / Admin Management Endpoints (RBAC Protected) ---

export async function listCustomersForStaff(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await query<Record<string, unknown>>(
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
    );

    res.status(200).json({
      customers: result.rows.map((row) => ({ ...row, id: Number(row.id) })),
    });
  } catch (error) {
    next(error);
  }
}

export async function listAuditLogsForAdmin(
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await query<Record<string, unknown>>(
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
    );

    res.status(200).json({
      auditLogs: result.rows.map((row) => ({
        ...row,
        id: Number(row.id),
        actor_user_id: row.actor_user_id !== null ? Number(row.actor_user_id) : null,
        target_customer_id:
          row.target_customer_id !== null ? Number(row.target_customer_id) : null,
      })),
    });
  } catch (error) {
    next(error);
  }
}
