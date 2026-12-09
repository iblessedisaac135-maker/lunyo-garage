import type { Request, Response } from 'express';
import { getDatabase, runInTransaction } from '../db/database.ts';
import {
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} from '../middleware/loginRateLimit.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { dispatchPasswordResetNotification } from '../services/resetNotificationService.ts';
import { getNowEat } from '../utils/eatTime.ts';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../utils/password.ts';
import {
  validateForgotPasswordRequest,
  validateLoginRequest,
  validateRegistrationRequest,
  validateResetPasswordRequest,
} from '../validators/customerValidator.ts';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account matches those details, we have sent password reset instructions.';
// Precomputed scrypt hash used solely for constant-time comparison when an account is not found
const DUMMY_PASSWORD_HASH =
  'scrypt$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

interface ExistingUserRow {
  id: number;
  email: string;
  phone_e164: string;
}

interface LoginUserRow {
  user_id: number;
  customer_id: number | null;
  account_code: string | null;
  full_name: string;
  email: string;
  phone_e164: string;
  home_area: string | null;
  password_hash: string;
  role: string;
  status: string;
  created_at_eat_iso: string;
  created_at_eat_display: string;
  updated_at_eat_iso: string;
  updated_at_eat_display: string;
}

export async function registerCustomer(req: Request, res: Response) {
  const validation = validateRegistrationRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, email, homeArea, password } = validation.data;
  const db = getDatabase();

  // Check duplicate canonical E.164 phone OR duplicate email upfront
  const duplicateRow = db
    .prepare(
      'SELECT id, email, phone_e164 FROM users WHERE phone_e164 = ? OR email = ? LIMIT 1',
    )
    .get(phoneE164, email) as ExistingUserRow | undefined;

  if (duplicateRow) {
    const fieldErrors: Record<string, string> = {};
    if (duplicateRow.phone_e164 === phoneE164) {
      fieldErrors.phone =
        'An account with this phone number already exists (local 07XX and +2567XX numbers share one account).';
    }
    if (duplicateRow.email === email) {
      fieldErrors.email = 'An account with this email address already exists.';
    }
    res.status(409).json({
      error: 'An account already exists with those contact details.',
      fieldErrors,
    });
    return;
  }

  try {
    const passwordHash = await hashPassword(password);
    const nowEat = getNowEat();
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAtMs = Date.now() + SESSION_TTL_MS;

    const created = runInTransaction((txDb) => {
      // Role and status are strictly server-controlled ('customer' / 'active')
      const userInsert = txDb
        .prepare(
          `INSERT INTO users (
            full_name,
            email,
            phone_e164,
            password_hash,
            role,
            status,
            created_at_eat_iso,
            created_at_eat_display,
            updated_at_eat_iso,
            updated_at_eat_display
          ) VALUES (?, ?, ?, ?, 'customer', 'active', ?, ?, ?, ?)`,
        )
        .run(
          fullName,
          email,
          phoneE164,
          passwordHash,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        );

      const userId = Number(userInsert.lastInsertRowid);

      const customerInsert = txDb
        .prepare(
          `INSERT INTO customers (
            account_code,
            user_id,
            full_name,
            phone_e164,
            email,
            home_area,
            created_at_eat_iso,
            created_at_eat_display,
            updated_at_eat_iso,
            updated_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          `LG-TEMP-${userId}`,
          userId,
          fullName,
          phoneE164,
          email,
          homeArea,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        );

      const customerId = Number(customerInsert.lastInsertRowid);
      const accountCode = `LG-CUST-${String(customerId).padStart(4, '0')}`;

      txDb
        .prepare('UPDATE customers SET account_code = ? WHERE id = ?')
        .run(accountCode, customerId);

      txDb
        .prepare(
          `INSERT INTO sessions (
            user_id,
            customer_id,
            token_hash,
            expires_at_ms,
            created_at_eat_iso
          ) VALUES (?, ?, ?, ?, ?)`,
        )
        .run(userId, customerId, tokenHash, expiresAtMs, nowEat.iso);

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
          'CUSTOMER_REGISTERED',
          `Registered customer account ${accountCode} with phone ${phoneE164}.`,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );

      return {
        userId,
        customerId,
        accountCode,
      };
    });

    // Returned strictly AFTER transaction COMMIT succeeds
    res.status(201).json({
      message: 'Account Created Successfully',
      token: rawToken,
      customer: {
        id: created.customerId,
        accountCode: created.accountCode,
        fullName,
        phoneE164,
        email,
        homeArea,
        role: 'customer',
        status: 'active',
        createdAtEatIso: nowEat.iso,
        createdAtEatDisplay: nowEat.display,
        updatedAtEatIso: nowEat.iso,
        updatedAtEatDisplay: nowEat.display,
      },
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('UNIQUE constraint failed')) {
      res.status(409).json({
        error: 'An account with this phone number or email address already exists.',
        fieldErrors: {
          phone: 'Phone number or email is already registered.',
        },
      });
      return;
    }

    console.error('Customer registration failed:', error);
    res.status(500).json({
      error: 'Unable to save your registration right now. Please try again shortly.',
    });
  }
}

export async function loginCustomer(req: Request, res: Response) {
  const validation = validateLoginRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { identifierType, identifierValue, password } = validation.data;
  const db = getDatabase();

  const querySql =
    identifierType === 'email'
      ? `SELECT
          u.id AS user_id,
          c.id AS customer_id,
          c.account_code,
          COALESCE(c.full_name, u.full_name) AS full_name,
          u.email,
          u.phone_e164,
          c.home_area,
          u.password_hash,
          u.role,
          u.status,
          COALESCE(c.created_at_eat_iso, u.created_at_eat_iso) AS created_at_eat_iso,
          COALESCE(c.created_at_eat_display, u.created_at_eat_display) AS created_at_eat_display,
          COALESCE(c.updated_at_eat_iso, u.updated_at_eat_iso) AS updated_at_eat_iso,
          COALESCE(c.updated_at_eat_display, u.updated_at_eat_display) AS updated_at_eat_display
        FROM users u
        LEFT JOIN customers c ON c.user_id = u.id
        WHERE u.email = ?
        LIMIT 1`
      : `SELECT
          u.id AS user_id,
          c.id AS customer_id,
          c.account_code,
          COALESCE(c.full_name, u.full_name) AS full_name,
          u.email,
          u.phone_e164,
          c.home_area,
          u.password_hash,
          u.role,
          u.status,
          COALESCE(c.created_at_eat_iso, u.created_at_eat_iso) AS created_at_eat_iso,
          COALESCE(c.created_at_eat_display, u.created_at_eat_display) AS created_at_eat_display,
          COALESCE(c.updated_at_eat_iso, u.updated_at_eat_iso) AS updated_at_eat_iso,
          COALESCE(c.updated_at_eat_display, u.updated_at_eat_display) AS updated_at_eat_display
        FROM users u
        LEFT JOIN customers c ON c.user_id = u.id
        WHERE u.phone_e164 = ?
        LIMIT 1`;

  const row = db.prepare(querySql).get(identifierValue) as LoginUserRow | undefined;

  if (!row) {
    // Perform dummy verification so timing matches valid-email checks
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    recordFailedLoginAttempt(req.ip, identifierValue);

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
      null,
      null,
      'LOGIN_FAILED',
      `Failed sign-in attempt for unrecognized identifier '${identifierValue}'.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(401).json({
      error: 'Invalid email or password.',
      fieldErrors: {},
    });
    return;
  }

  const passwordValid = await verifyPassword(password, row.password_hash);
  if (!passwordValid || row.status !== 'active') {
    recordFailedLoginAttempt(req.ip, identifierValue);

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
      row.user_id,
      row.customer_id,
      'LOGIN_FAILED',
      `Failed sign-in attempt for user #${row.user_id}.`,
      req.ip || null,
      nowEat.iso,
      nowEat.display,
    );

    res.status(401).json({
      error: 'Invalid email or password.',
      fieldErrors: {},
    });
    return;
  }

  if (row.role === 'customer' && !row.customer_id) {
    res.status(403).json({
      error: 'Customer profile is not configured for this account.',
    });
    return;
  }

  clearFailedLoginAttempts(req.ip, identifierValue);

  const nowEat = getNowEat();
  const { rawToken, tokenHash } = generateSessionToken();
  const expiresAtMs = Date.now() + SESSION_TTL_MS;

  runInTransaction((txDb) => {
    txDb
      .prepare(
        `INSERT INTO sessions (
          user_id,
          customer_id,
          token_hash,
          expires_at_ms,
          created_at_eat_iso
        ) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(row.user_id, row.customer_id, tokenHash, expiresAtMs, nowEat.iso);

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
        row.user_id,
        row.customer_id,
        row.role === 'customer' ? 'CUSTOMER_LOGIN' : 'STAFF_OR_ADMIN_LOGIN',
        row.role === 'customer'
          ? `Customer ${row.account_code} signed in.`
          : `Authenticated ${row.role} user #${row.user_id} signed in.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );
  });

  if (row.role !== 'customer') {
    res.status(200).json({
      message: 'Signed in.',
      token: rawToken,
      user: {
        id: row.user_id,
        fullName: row.full_name,
        email: row.email,
        phoneE164: row.phone_e164,
        role: row.role,
        status: row.status,
      },
      customer: null,
    });
    return;
  }

  res.status(200).json({
    message: 'Signed in successfully.',
    token: rawToken,
    customer: {
      id: row.customer_id,
      accountCode: row.account_code,
      fullName: row.full_name,
      phoneE164: row.phone_e164,
      email: row.email,
      homeArea: row.home_area,
      role: 'customer',
      status: 'active',
      createdAtEatIso: row.created_at_eat_iso,
      createdAtEatDisplay: row.created_at_eat_display,
      updatedAtEatIso: row.updated_at_eat_iso,
      updatedAtEatDisplay: row.updated_at_eat_display,
    },
  });
}

export function getCurrentSession(req: AuthenticatedRequest, res: Response) {
  const authUser = req.authUser;
  if (!authUser) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }

  res.status(200).json({
    authenticated: true,
    user: {
      userId: authUser.userId,
      customerId: authUser.customerId,
      accountCode: authUser.accountCode,
      role: authUser.role,
      status: authUser.status,
      email: authUser.email,
      phoneE164: authUser.phoneE164,
    },
  });
}

export function logoutCustomer(req: AuthenticatedRequest, res: Response) {
  const authUser = req.authUser;
  const sessionTokenHash = req.sessionTokenHash;
  const nowEat = getNowEat();

  if (sessionTokenHash) {
    runInTransaction((txDb) => {
      txDb.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sessionTokenHash);

      if (authUser) {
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
            authUser.userId,
            authUser.customerId,
            authUser.role === 'customer' ? 'CUSTOMER_LOGOUT' : 'STAFF_OR_ADMIN_LOGOUT',
            authUser.role === 'customer'
              ? `Customer ${authUser.accountCode || '#' + authUser.customerId} signed out.`
              : `Authenticated ${authUser.role} user #${authUser.userId} signed out.`,
            req.ip || null,
            nowEat.iso,
            nowEat.display,
          );
      }
    });
  }

  res.status(200).json({ message: 'You have been signed out securely.' });
}

function maskResetIdentifier(type: 'email' | 'phone', value: string): string {
  if (type === 'email') {
    const [localPart, domain] = value.split('@');
    if (!localPart || !domain) return '***';
    return `${localPart.slice(0, 2)}***@${domain}`;
  }
  return `${value.slice(0, 6)}***${value.slice(-3)}`;
}

function resolvePublicBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

export async function forgotPassword(req: Request, res: Response) {
  const validation = validateForgotPasswordRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { identifierType, identifierValue } = validation.data;
  const db = getDatabase();

  const userRow = (
    identifierType === 'email'
      ? db
          .prepare(
            `SELECT u.id AS user_id, c.id AS customer_id, c.account_code, COALESCE(c.full_name, u.full_name) AS full_name, u.email, u.phone_e164, u.status
             FROM users u
             LEFT JOIN customers c ON c.user_id = u.id
             WHERE u.email = ?
             LIMIT 1`,
          )
          .get(identifierValue)
      : db
          .prepare(
            `SELECT u.id AS user_id, c.id AS customer_id, c.account_code, COALESCE(c.full_name, u.full_name) AS full_name, u.email, u.phone_e164, u.status
             FROM users u
             LEFT JOIN customers c ON c.user_id = u.id
             WHERE u.phone_e164 = ?
             LIMIT 1`,
          )
          .get(identifierValue)
  ) as
    | {
        user_id: number;
        customer_id: number | null;
        account_code: string | null;
        full_name: string;
        email: string;
        phone_e164: string;
        status: string;
      }
    | undefined;

  if (!userRow || userRow.status !== 'active') {
    // Perform equivalent token/hash work to keep timing uniform without leaking account existence
    generateSessionToken();
    res.status(200).json({
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
    return;
  }

  try {
    const now = new Date();
    const nowEat = getNowEat(now);
    const expiresAtMs = now.getTime() + RESET_TOKEN_TTL_MS;
    const expiresEat = getNowEat(new Date(expiresAtMs));
    const { rawToken, tokenHash } = generateSessionToken();
    const maskedIdentifier = maskResetIdentifier(identifierType, identifierValue);

    runInTransaction((txDb) => {
      // Invalidate any previous active reset tokens for this user so only the newest one is valid
      txDb
        .prepare(
          `UPDATE password_reset_tokens
           SET status = 'revoked'
           WHERE user_id = ? AND status = 'active'`,
        )
        .run(userRow.user_id);

      txDb
        .prepare(
          `INSERT INTO password_reset_tokens (
            user_id,
            customer_id,
            channel,
            identifier_masked,
            token_hash,
            status,
            expires_at_ms,
            expires_at_eat_display,
            requested_ip,
            created_at_eat_iso,
            created_at_eat_display
          ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
        )
        .run(
          userRow.user_id,
          userRow.customer_id,
          identifierType,
          maskedIdentifier,
          tokenHash,
          expiresAtMs,
          expiresEat.display,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );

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
          userRow.user_id,
          userRow.customer_id,
          'PASSWORD_RESET_REQUESTED',
          `Issued single-use 15-minute password reset instructions via ${identifierType} (${maskedIdentifier}).`,
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );
    });

    const resetUrl = `${resolvePublicBaseUrl(req)}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await dispatchPasswordResetNotification({
      channel: identifierType,
      recipient: identifierValue,
      fullName: userRow.full_name,
      accountCode: userRow.account_code,
      resetCode: rawToken,
      resetUrl,
      requestedAtEatDisplay: nowEat.display,
      expiresAtEatDisplay: expiresEat.display,
    });
  } catch (error) {
    // Log gateway error internally without leaking account existence or internal errors to caller
    console.error('Password reset notification warning:', error);
  }

  // Always return identical privacy-safe response
  res.status(200).json({
    message: GENERIC_FORGOT_PASSWORD_MESSAGE,
  });
}

export function validatePasswordResetToken(req: Request, res: Response) {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!rawToken || rawToken.length < 20 || rawToken.length > 256 || !/^[A-Za-z0-9_-]+$/.test(rawToken)) {
    res.status(400).json({
      valid: false,
      error:
        'This password reset link or code is invalid. Please request a new password reset.',
    });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const db = getDatabase();
  const row = db
    .prepare(
      `SELECT id, status, expires_at_ms, expires_at_eat_display, used_at_eat_iso
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1`,
    )
    .get(tokenHash) as
    | {
        id: number;
        status: string;
        expires_at_ms: number;
        expires_at_eat_display: string;
        used_at_eat_iso: string | null;
      }
    | undefined;

  if (!row || row.status !== 'active' || row.used_at_eat_iso !== null) {
    res.status(400).json({
      valid: false,
      error:
        'This password reset link or code has already been used or cancelled. Please request a new password reset.',
    });
    return;
  }

  if (Date.now() > row.expires_at_ms) {
    db.prepare("UPDATE password_reset_tokens SET status = 'revoked' WHERE id = ?").run(row.id);
    res.status(400).json({
      valid: false,
      error:
        'This password reset link or code has expired after its 15-minute limit. Please request a new one.',
    });
    return;
  }

  res.status(200).json({
    valid: true,
    expiresAtEatDisplay: row.expires_at_eat_display,
  });
}

export async function resetPassword(req: Request, res: Response) {
  const validation = validateResetPasswordRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { token, newPassword } = validation.data;
  const tokenHash = hashSessionToken(token);
  const db = getDatabase();

  const tokenRow = db
    .prepare(
      `SELECT
        prt.id,
        prt.user_id,
        prt.customer_id,
        prt.status,
        prt.expires_at_ms,
        prt.used_at_eat_iso,
        u.status AS user_status
       FROM password_reset_tokens prt
       INNER JOIN users u ON u.id = prt.user_id
       WHERE prt.token_hash = ?
       LIMIT 1`,
    )
    .get(tokenHash) as
    | {
        id: number;
        user_id: number;
        customer_id: number | null;
        status: string;
        expires_at_ms: number;
        used_at_eat_iso: string | null;
        user_status: string;
      }
    | undefined;

  if (!tokenRow || tokenRow.status !== 'active' || tokenRow.used_at_eat_iso !== null) {
    res.status(400).json({
      error:
        'This password reset link or code is invalid or has already been used. Please request a new password reset.',
      fieldErrors: {
        token: 'Reset link or code has already been used or is invalid.',
      },
    });
    return;
  }

  if (Date.now() > tokenRow.expires_at_ms) {
    db.prepare("UPDATE password_reset_tokens SET status = 'revoked' WHERE id = ?").run(tokenRow.id);
    res.status(400).json({
      error:
        'This password reset link or code has expired after its 15-minute limit. Please request a new one.',
      fieldErrors: {
        token: 'Reset link or code expired. Please request a new one.',
      },
    });
    return;
  }

  if (tokenRow.user_status !== 'active') {
    res.status(403).json({
      error: 'This account is currently suspended or inactive.',
    });
    return;
  }

  try {
    const newPasswordHash = await hashPassword(newPassword);
    const nowEat = getNowEat();
    const currentMs = Date.now();

    runInTransaction((txDb) => {
      // Atomic single-use consume check inside transaction prevents concurrent double-use
      const consumeResult = txDb
        .prepare(
          `UPDATE password_reset_tokens
           SET status = 'used',
               used_at_eat_iso = ?,
               used_at_eat_display = ?
           WHERE id = ?
             AND status = 'active'
             AND used_at_eat_iso IS NULL
             AND expires_at_ms >= ?`,
        )
        .run(nowEat.iso, nowEat.display, tokenRow.id, currentMs);

      if (consumeResult.changes !== 1) {
        throw new Error('TOKEN_ALREADY_CONSUMED_OR_EXPIRED');
      }

      // Permanently revoke any remaining active reset tokens for this user
      txDb
        .prepare(
          `UPDATE password_reset_tokens
           SET status = 'revoked'
           WHERE user_id = ? AND id != ? AND status = 'active'`,
        )
        .run(tokenRow.user_id, tokenRow.id);

      // Update encrypted password hash
      txDb
        .prepare(
          `UPDATE users
           SET password_hash = ?,
               updated_at_eat_iso = ?,
               updated_at_eat_display = ?
           WHERE id = ?`,
        )
        .run(newPasswordHash, nowEat.iso, nowEat.display, tokenRow.user_id);

      // Log customer out of ALL old devices immediately
      txDb.prepare('DELETE FROM sessions WHERE user_id = ?').run(tokenRow.user_id);

      // Record password change in audit log in Uganda EAT time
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
          tokenRow.user_id,
          tokenRow.customer_id,
          'PASSWORD_RESET_COMPLETED',
          'Password changed safely via one-time reset verification; all previous sessions revoked.',
          req.ip || null,
          nowEat.iso,
          nowEat.display,
        );
    });

    // Returned strictly AFTER transaction COMMIT succeeds
    res.status(200).json({
      message: 'Password reset successful! Please log in',
      updatedAtEatDisplay: nowEat.display,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'TOKEN_ALREADY_CONSUMED_OR_EXPIRED') {
      res.status(400).json({
        error:
          'This password reset link or code has expired or has already been used. Please request a new one.',
      });
      return;
    }

    console.error('Password reset execution failed:', error);
    res.status(500).json({
      error: 'Unable to save your new password right now. Please try again shortly.',
    });
  }
}
