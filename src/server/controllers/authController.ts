import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  DatabaseNotConfiguredError,
  DatabaseTemporarilyUnavailableError,
  isUniqueViolation,
  query,
  queryOne,
  runInTransaction,
} from '../db/database.ts';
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
  clearSessionCookie,
  extractClientIp,
  setSessionCookie,
} from '../utils/sessionCookie.ts';
import {
  validateForgotPasswordRequest,
  validateLoginRequest,
  validateRegistrationRequest,
  validateResetPasswordRequest,
} from '../validators/customerValidator.ts';
import { validateAdminBootstrapRequest } from '../validators/staffValidator.ts';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'If an account matches those details, we have sent password reset instructions.';
// Precomputed scrypt hash used solely for constant-time comparison when an account is not found
const DUMMY_PASSWORD_HASH =
  'scrypt$16384$8$1$00112233445566778899aabbccddeeff$0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

interface ExistingUserRow {
  id: string | number;
  email: string;
  phone_e164: string;
}

interface LoginUserRow {
  user_id: string | number;
  customer_id: string | number | null;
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

export async function registerCustomer(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateRegistrationRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, email, homeArea, password } = validation.data;
  const clientIp = extractClientIp(req);

  try {
    // Check duplicate canonical E.164 phone OR duplicate email upfront
    const duplicateRow = await queryOne<ExistingUserRow>(
      'SELECT id, email, phone_e164 FROM users WHERE phone_e164 = $1 OR email = $2 LIMIT 1',
      [phoneE164, email],
    );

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

    const passwordHash = await hashPassword(password);
    const nowEat = getNowEat();
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAtMs = Date.now() + SESSION_TTL_MS;

    const created = await runInTransaction(async (client) => {
      // Role and status are strictly server-controlled ('customer' / 'active')
      const userInsert = await client.query<{ id: string | number }>(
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
          updated_at_eat_display,
          last_login_at_eat_iso,
          last_login_at_eat_display,
          last_login_ip
        ) VALUES ($1, $2, $3, $4, 'customer', 'active', $5, $6, $7, $8, $9, $10, $11)
        RETURNING id`,
        [
          fullName,
          email,
          phoneE164,
          passwordHash,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          clientIp || null,
        ],
      );

      const userId = Number(userInsert.rows[0].id);

      const customerInsert = await client.query<{ id: string | number }>(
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
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id`,
        [
          `ECG-TEMP-${userId}`,
          userId,
          fullName,
          phoneE164,
          email,
          homeArea,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const customerId = Number(customerInsert.rows[0].id);
      const accountCode = `ECG-CUST-${String(customerId).padStart(4, '0')}`;

      await client.query('UPDATE customers SET account_code = $1 WHERE id = $2', [
        accountCode,
        customerId,
      ]);

      await client.query(
        `INSERT INTO sessions (
          user_id,
          customer_id,
          token_hash,
          expires_at_ms,
          created_at_eat_iso
        ) VALUES ($1, $2, $3, $4, $5)`,
        [userId, customerId, tokenHash, expiresAtMs, nowEat.iso],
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
          'CUSTOMER_REGISTERED',
          `Registered customer account ${accountCode} with phone ${phoneE164}.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      return {
        userId,
        customerId,
        accountCode,
      };
    });

    // Establish HttpOnly session cookie AND return confirmation strictly AFTER commit succeeds
    setSessionCookie(req, res, rawToken, SESSION_TTL_MS);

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
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }

    if (isUniqueViolation(error)) {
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

export async function loginCustomer(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateLoginRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { identifierType, identifierValue, password } = validation.data;
  const clientIp = extractClientIp(req);

  try {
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
          WHERE u.email = $1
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
          WHERE u.phone_e164 = $1
          LIMIT 1`;

    const row = await queryOne<LoginUserRow>(querySql, [identifierValue]);

    if (!row) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      await recordFailedLoginAttempt(req, identifierValue);

      const nowEat = getNowEat();
      try {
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
            null,
            null,
            'LOGIN_FAILED',
            `Failed sign-in attempt for unrecognized identifier '${identifierValue}'.`,
            clientIp,
            nowEat.iso,
            nowEat.display,
          ],
        );
      } catch {
        // Non-blocking audit log write
      }

      res.status(401).json({
        error: 'Invalid email or password.',
        fieldErrors: {},
      });
      return;
    }

    const userId = Number(row.user_id);
    const customerId = row.customer_id !== null ? Number(row.customer_id) : null;

    const passwordValid = await verifyPassword(password, row.password_hash);
    if (!passwordValid || row.status !== 'active') {
      await recordFailedLoginAttempt(req, identifierValue);

      const nowEat = getNowEat();
      try {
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
            'LOGIN_FAILED',
            `Failed sign-in attempt for user #${userId}.`,
            clientIp,
            nowEat.iso,
            nowEat.display,
          ],
        );
      } catch {
        // Non-blocking audit log write
      }

      res.status(401).json({
        error: 'Invalid email or password.',
        fieldErrors: {},
      });
      return;
    }

    if (row.role === 'customer' && !customerId) {
      res.status(403).json({
        error: 'Customer profile is not configured for this account.',
      });
      return;
    }

    await clearFailedLoginAttempts(req, identifierValue);

    const nowEat = getNowEat();
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAtMs = Date.now() + SESSION_TTL_MS;

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE users
         SET last_login_at_eat_iso = $1,
             last_login_at_eat_display = $2,
             last_login_ip = $3
         WHERE id = $4`,
        [nowEat.iso, nowEat.display, clientIp || null, userId],
      );

      if (row.role === 'admin' || row.role === 'super_admin') {
        await client.query(
          `UPDATE administrators
           SET last_login_at_eat_iso = $1,
               last_login_at_eat_display = $2,
               last_login_ip = $3
           WHERE user_id = $4`,
          [nowEat.iso, nowEat.display, clientIp || null, userId],
        );
      }

      await client.query(
        `INSERT INTO sessions (
          user_id,
          customer_id,
          token_hash,
          expires_at_ms,
          created_at_eat_iso
        ) VALUES ($1, $2, $3, $4, $5)`,
        [userId, customerId, tokenHash, expiresAtMs, nowEat.iso],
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
          row.role === 'customer' ? 'CUSTOMER_LOGIN' : 'STAFF_OR_ADMIN_LOGIN',
          row.role === 'customer'
            ? `Customer ${row.account_code} signed in.`
            : `Authenticated ${row.role} user #${userId} signed in.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    setSessionCookie(req, res, rawToken, SESSION_TTL_MS);

    if (row.role !== 'customer') {
      const [staffProfile, adminProfile] = await Promise.all([
        queryOne<{
          staff_code: string;
          job_title: string;
          specialization: string | null;
        }>(
          'SELECT staff_code, job_title, specialization FROM staff_profiles WHERE user_id = $1 LIMIT 1',
          [userId],
        ),
        row.role === 'admin' || row.role === 'super_admin'
          ? queryOne<{
              admin_code: string;
              department: string;
            }>('SELECT admin_code, department FROM administrators WHERE user_id = $1 LIMIT 1', [
              userId,
            ])
          : Promise.resolve(null),
      ]);

      res.status(200).json({
        message: 'Signed in.',
        token: rawToken,
        user: {
          id: userId,
          userId,
          fullName: row.full_name,
          email: row.email,
          phoneE164: row.phone_e164,
          role: row.role,
          status: row.status,
          adminCode: adminProfile?.admin_code ?? null,
          department: adminProfile?.department ?? null,
          staffCode: staffProfile?.staff_code ?? adminProfile?.admin_code ?? null,
          jobTitle: staffProfile?.job_title ?? null,
          specialization: staffProfile?.specialization ?? null,
          lastLoginAtEatDisplay: nowEat.display,
        },
        customer: null,
      });
      return;
    }

    res.status(200).json({
      message: 'Signed in successfully.',
      token: rawToken,
      customer: {
        id: customerId,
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
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    console.error('Login failed:', error);
    res.status(500).json({
      error: 'Unable to sign in right now. Please try again shortly.',
    });
  }
}

export async function getCurrentSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authUser = req.authUser;
  if (!authUser) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }

  try {
    let customerPayload: Record<string, unknown> | null = null;
    if (authUser.role === 'customer' && authUser.customerId !== null) {
      const profile = await queryOne<{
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
      }>(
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
        [authUser.customerId],
      );

      if (profile) {
        customerPayload = {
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
        };
      }
    }

    let staffProfilePayload: {
      staffCode: string;
      jobTitle: string;
      specialization: string | null;
      adminCode: string | null;
      department: string | null;
      lastLoginAtEatDisplay: string | null;
    } | null = null;
    if (authUser.role !== 'customer') {
      const [sp, ap, userTiming] = await Promise.all([
        queryOne<{
          staff_code: string;
          job_title: string;
          specialization: string | null;
        }>(
          'SELECT staff_code, job_title, specialization FROM staff_profiles WHERE user_id = $1 LIMIT 1',
          [authUser.userId],
        ),
        authUser.role === 'admin' || authUser.role === 'super_admin'
          ? queryOne<{
              admin_code: string;
              department: string;
              job_title: string;
              last_login_at_eat_display: string | null;
            }>(
              'SELECT admin_code, department, job_title, last_login_at_eat_display FROM administrators WHERE user_id = $1 LIMIT 1',
              [authUser.userId],
            )
          : Promise.resolve(null),
        queryOne<{ last_login_at_eat_display: string | null }>(
          'SELECT last_login_at_eat_display FROM users WHERE id = $1 LIMIT 1',
          [authUser.userId],
        ),
      ]);
      staffProfilePayload = {
        staffCode: sp?.staff_code ?? ap?.admin_code ?? '',
        jobTitle: sp?.job_title ?? ap?.job_title ?? authUser.role,
        specialization: sp?.specialization ?? null,
        adminCode: ap?.admin_code ?? null,
        department: ap?.department ?? null,
        lastLoginAtEatDisplay: ap?.last_login_at_eat_display ?? userTiming?.last_login_at_eat_display ?? null,
      };
    }

    res.status(200).json({
      authenticated: true,
      user: {
        id: authUser.userId,
        userId: authUser.userId,
        customerId: authUser.customerId,
        accountCode: authUser.accountCode,
        fullName: authUser.fullName,
        role: authUser.role,
        status: authUser.status,
        email: authUser.email,
        phoneE164: authUser.phoneE164,
        adminCode: staffProfilePayload?.adminCode ?? null,
        department: staffProfilePayload?.department ?? null,
        staffCode: staffProfilePayload?.staffCode || null,
        jobTitle: staffProfilePayload?.jobTitle ?? null,
        specialization: staffProfilePayload?.specialization ?? null,
        lastLoginAtEatDisplay: staffProfilePayload?.lastLoginAtEatDisplay ?? null,
      },
      customer: customerPayload,
    });
  } catch (error) {
    next(error);
  }
}

export async function logoutCustomer(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authUser = req.authUser;
  const sessionTokenHash = req.sessionTokenHash;
  const nowEat = getNowEat();
  const clientIp = extractClientIp(req);

  try {
    if (sessionTokenHash) {
      await runInTransaction(async (client) => {
        await client.query('DELETE FROM sessions WHERE token_hash = $1', [sessionTokenHash]);

        if (authUser) {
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
              authUser.userId,
              authUser.customerId,
              authUser.role === 'customer' ? 'CUSTOMER_LOGOUT' : 'STAFF_OR_ADMIN_LOGOUT',
              authUser.role === 'customer'
                ? `Customer ${authUser.accountCode || '#' + authUser.customerId} signed out.`
                : `Authenticated ${authUser.role} user #${authUser.userId} signed out.`,
              clientIp,
              nowEat.iso,
              nowEat.display,
            ],
          );
        }
      });
    }

    clearSessionCookie(req, res);
    res.status(200).json({ message: 'You have been signed out securely.' });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    clearSessionCookie(req, res);
    next(error);
  }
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
  const netlifyUrl = process.env.URL?.trim();
  if (netlifyUrl && /^https?:\/\//i.test(netlifyUrl)) {
    return netlifyUrl.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol =
    forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${protocol}://${host}`;
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateForgotPasswordRequest(req.body);
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { identifierType, identifierValue } = validation.data;
  const clientIp = extractClientIp(req);

  try {
    const userRow =
      identifierType === 'email'
        ? await queryOne<{
            user_id: string | number;
            customer_id: string | number | null;
            account_code: string | null;
            full_name: string;
            email: string;
            phone_e164: string;
            status: string;
          }>(
            `SELECT u.id AS user_id, c.id AS customer_id, c.account_code, COALESCE(c.full_name, u.full_name) AS full_name, u.email, u.phone_e164, u.status
             FROM users u
             LEFT JOIN customers c ON c.user_id = u.id
             WHERE u.email = $1
             LIMIT 1`,
            [identifierValue],
          )
        : await queryOne<{
            user_id: string | number;
            customer_id: string | number | null;
            account_code: string | null;
            full_name: string;
            email: string;
            phone_e164: string;
            status: string;
          }>(
            `SELECT u.id AS user_id, c.id AS customer_id, c.account_code, COALESCE(c.full_name, u.full_name) AS full_name, u.email, u.phone_e164, u.status
             FROM users u
             LEFT JOIN customers c ON c.user_id = u.id
             WHERE u.phone_e164 = $1
             LIMIT 1`,
            [identifierValue],
          );

    if (!userRow || userRow.status !== 'active') {
      generateSessionToken();
      res.status(200).json({
        message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      });
      return;
    }

    const userId = Number(userRow.user_id);
    const customerId = userRow.customer_id !== null ? Number(userRow.customer_id) : null;

    const now = new Date();
    const nowEat = getNowEat(now);
    const expiresAtMs = now.getTime() + RESET_TOKEN_TTL_MS;
    const expiresEat = getNowEat(new Date(expiresAtMs));
    const { rawToken, tokenHash } = generateSessionToken();
    const maskedIdentifier = maskResetIdentifier(identifierType, identifierValue);

    await runInTransaction(async (client) => {
      await client.query(
        `UPDATE password_reset_tokens
         SET status = 'revoked'
         WHERE user_id = $1 AND status = 'active'`,
        [userId],
      );

      await client.query(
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
        ) VALUES ($1, $2, $3, $4, $5, 'active', $6, $7, $8, $9, $10)`,
        [
          userId,
          customerId,
          identifierType,
          maskedIdentifier,
          tokenHash,
          expiresAtMs,
          expiresEat.display,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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
          'PASSWORD_RESET_REQUESTED',
          `Issued single-use 15-minute password reset instructions via ${identifierType} (${maskedIdentifier}).`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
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

    res.status(200).json({
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }
    console.error('Password reset notification warning:', error);
    res.status(200).json({
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
  }
}

export async function validatePasswordResetToken(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (
    !rawToken ||
    rawToken.length < 20 ||
    rawToken.length > 256 ||
    !/^[A-Za-z0-9_-]+$/.test(rawToken)
  ) {
    res.status(400).json({
      valid: false,
      error:
        'This password reset link or code is invalid. Please request a new password reset.',
    });
    return;
  }

  try {
    const tokenHash = hashSessionToken(rawToken);
    const row = await queryOne<{
      id: string | number;
      status: string;
      expires_at_ms: string | number;
      expires_at_eat_display: string;
      used_at_eat_iso: string | null;
    }>(
      `SELECT id, status, expires_at_ms, expires_at_eat_display, used_at_eat_iso
       FROM password_reset_tokens
       WHERE token_hash = $1
       LIMIT 1`,
      [tokenHash],
    );

    if (!row || row.status !== 'active' || row.used_at_eat_iso !== null) {
      res.status(400).json({
        valid: false,
        error:
          'This password reset link or code has already been used or cancelled. Please request a new password reset.',
      });
      return;
    }

    if (Date.now() > Number(row.expires_at_ms)) {
      await query("UPDATE password_reset_tokens SET status = 'revoked' WHERE id = $1", [
        Number(row.id),
      ]);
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
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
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
  const clientIp = extractClientIp(req);

  try {
    const tokenRow = await queryOne<{
      id: string | number;
      user_id: string | number;
      customer_id: string | number | null;
      status: string;
      expires_at_ms: string | number;
      used_at_eat_iso: string | null;
      user_status: string;
    }>(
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
       WHERE prt.token_hash = $1
       LIMIT 1`,
      [tokenHash],
    );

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

    const tokenId = Number(tokenRow.id);
    const userId = Number(tokenRow.user_id);
    const customerId = tokenRow.customer_id !== null ? Number(tokenRow.customer_id) : null;

    if (Date.now() > Number(tokenRow.expires_at_ms)) {
      await query("UPDATE password_reset_tokens SET status = 'revoked' WHERE id = $1", [tokenId]);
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

    const newPasswordHash = await hashPassword(newPassword);
    const nowEat = getNowEat();
    const currentMs = Date.now();

    await runInTransaction(async (client) => {
      // Atomic single-use consume check inside transaction prevents concurrent double-use
      const consumeResult = await client.query(
        `UPDATE password_reset_tokens
         SET status = 'used',
             used_at_eat_iso = $1,
             used_at_eat_display = $2
         WHERE id = $3
           AND status = 'active'
           AND used_at_eat_iso IS NULL
           AND expires_at_ms >= $4`,
        [nowEat.iso, nowEat.display, tokenId, currentMs],
      );

      if ((consumeResult.rowCount ?? 0) !== 1) {
        throw new Error('TOKEN_ALREADY_CONSUMED_OR_EXPIRED');
      }

      // Permanently revoke any remaining active reset tokens for this user
      await client.query(
        `UPDATE password_reset_tokens
         SET status = 'revoked'
         WHERE user_id = $1 AND id != $2 AND status = 'active'`,
        [userId, tokenId],
      );

      // Update encrypted password hash
      await client.query(
        `UPDATE users
         SET password_hash = $1,
             updated_at_eat_iso = $2,
             updated_at_eat_display = $3
         WHERE id = $4`,
        [newPasswordHash, nowEat.iso, nowEat.display, userId],
      );

      // Log customer out of ALL old devices immediately
      await client.query('DELETE FROM sessions WHERE user_id = $1', [userId]);

      // Record password change in audit log in Uganda EAT time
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
          'PASSWORD_RESET_COMPLETED',
          'Password changed safely via one-time reset verification; all previous sessions revoked.',
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );
    });

    clearSessionCookie(req, res);

    // Returned strictly AFTER transaction COMMIT succeeds
    res.status(200).json({
      message: 'Password reset successful! Please log in',
      updatedAtEatDisplay: nowEat.display,
    });
  } catch (error) {
    if (
      error instanceof DatabaseNotConfiguredError ||
      error instanceof DatabaseTemporarilyUnavailableError
    ) {
      next(error);
      return;
    }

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

function timingSafeSecretEqual(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export async function getAdminBootstrapStatus(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const existingAdmin = await queryOne<{ id: string | number }>(
      "SELECT id FROM users WHERE role IN ('admin', 'super_admin') LIMIT 1",
    );
    const configuredSecret = process.env.ADMIN_SETUP_SECRET?.trim() || '';
    res.status(200).json({
      adminExists: Boolean(existingAdmin),
      setupSecretRequired: Boolean(configuredSecret),
    });
  } catch (error) {
    next(error);
  }
}

export async function bootstrapFirstAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const validation = validateAdminBootstrapRequest(
    req.body,
    req.get('x-admin-setup-secret'),
  );
  if (validation.valid === false) {
    res.status(400).json({
      error: validation.message,
      fieldErrors: validation.fieldErrors,
    });
    return;
  }

  const { fullName, phoneE164, email, password, jobTitle, setupSecret } = validation.data;
  const configuredSecret = process.env.ADMIN_SETUP_SECRET?.trim() || '';
  if (configuredSecret) {
    if (!setupSecret || !timingSafeSecretEqual(setupSecret, configuredSecret)) {
      res.status(403).json({
        error: 'Invalid administrator setup secret.',
        fieldErrors: { setup_secret: 'Setup secret does not match server configuration.' },
      });
      return;
    }
  }

  const clientIp = extractClientIp(req);

  try {
    const passwordHash = await hashPassword(password);
    const nowEat = getNowEat();
    const { rawToken, tokenHash } = generateSessionToken();
    const expiresAtMs = Date.now() + SESSION_TTL_MS;

    const created = await runInTransaction(async (client) => {
      // Advisory lock prevents concurrent first-run race conditions
      await client.query('SELECT pg_advisory_xact_lock(74829104)');

      const existingAdmin = await client.query<{ id: string | number }>(
        "SELECT id FROM users WHERE role IN ('admin', 'super_admin') LIMIT 1",
      );
      if (existingAdmin.rows.length > 0) {
        throw new Error('ADMIN_ALREADY_CLAIMED');
      }

      const duplicate = await client.query<{ email: string; phone_e164: string }>(
        'SELECT email, phone_e164 FROM users WHERE email = $1 OR phone_e164 = $2 LIMIT 1',
        [email, phoneE164],
      );
      if (duplicate.rows.length > 0) {
        throw new Error('DUPLICATE_CONTACT');
      }

      const userRes = await client.query<{ id: string | number }>(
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
          updated_at_eat_display,
          last_login_at_eat_iso,
          last_login_at_eat_display,
          last_login_ip
        ) VALUES ($1, $2, $3, $4, 'super_admin', 'active', $5, $6, $7, $8, $9, $10, $11)
        RETURNING id`,
        [
          fullName,
          email,
          phoneE164,
          passwordHash,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          clientIp || null,
        ],
      );

      const userId = Number(userRes.rows[0].id);
      const staffCode = `ECG-SUP-${String(userId).padStart(4, '0')}`;

      await client.query(
        `INSERT INTO staff_profiles (
          user_id,
          staff_code,
          full_name,
          phone_e164,
          email,
          job_title,
          specialization,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display
        ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, $8, $9, $10)`,
        [
          userId,
          staffCode,
          fullName,
          phoneE164,
          email,
          jobTitle,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
        ],
      );

      const adminInsert = await client.query<{ id: string | number }>(
        `INSERT INTO administrators (
          admin_code,
          user_id,
          full_name,
          email,
          phone_e164,
          role_key,
          job_title,
          department,
          status,
          created_by_user_id,
          created_at_eat_iso,
          created_at_eat_display,
          updated_at_eat_iso,
          updated_at_eat_display,
          last_login_at_eat_iso,
          last_login_at_eat_display,
          last_login_ip
        ) VALUES ($1, $2, $3, $4, $5, 'super_admin', $6, 'Executive & Workshop Governance', 'active', $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING id`,
        [
          staffCode,
          userId,
          fullName,
          email,
          phoneE164,
          jobTitle,
          userId,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          nowEat.iso,
          nowEat.display,
          clientIp || null,
        ],
      );

      const adminId = Number(adminInsert.rows[0].id);
      await client.query(
        'UPDATE staff_profiles SET managed_by_admin_id = $1 WHERE user_id = $2',
        [adminId, userId],
      );

      await client.query(
        `INSERT INTO sessions (
          user_id,
          customer_id,
          token_hash,
          expires_at_ms,
          created_at_eat_iso
        ) VALUES ($1, NULL, $2, $3, $4)`,
        [userId, tokenHash, expiresAtMs, nowEat.iso],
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
        ) VALUES ($1, NULL, 'ADMIN_BOOTSTRAP_CLAIMED', $2, $3, $4, $5)`,
        [
          userId,
          `Primary Super Administrator account ${staffCode} (${email}) initialized.`,
          clientIp,
          nowEat.iso,
          nowEat.display,
        ],
      );

      return { userId, staffCode };
    });

    setSessionCookie(req, res, rawToken, SESSION_TTL_MS);

    res.status(201).json({
      message: 'Primary Super Administrator account initialized successfully.',
      token: rawToken,
      user: {
        id: created.userId,
        userId: created.userId,
        fullName,
        email,
        phoneE164,
        role: 'super_admin',
        status: 'active',
        adminCode: created.staffCode,
        department: 'Executive & Workshop Governance',
        staffCode: created.staffCode,
        jobTitle,
        specialization: null,
        lastLoginAtEatDisplay: nowEat.display,
      },
      customer: null,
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
    if (msg === 'ADMIN_ALREADY_CLAIMED') {
      res.status(409).json({
        error: 'An administrator account already exists. Sign in with your administrator credentials.',
      });
      return;
    }
    if (msg === 'DUPLICATE_CONTACT' || isUniqueViolation(error)) {
      res.status(409).json({
        error: 'That email address or phone number is already registered.',
      });
      return;
    }
    console.error('Admin bootstrap failed:', error);
    res.status(500).json({ error: 'Unable to initialize administrator account right now.' });
  }
}
