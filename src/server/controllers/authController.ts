import type { Request, Response } from 'express';
import { getDatabase, runInTransaction } from '../db/database.ts';
import type { AuthenticatedRequest } from '../middleware/ownershipGuard.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { generateSessionToken, hashPassword, verifyPassword } from '../utils/password.ts';
import {
  validateLoginRequest,
  validateRegistrationRequest,
} from '../validators/customerValidator.ts';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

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
    res.status(401).json({
      error: 'Invalid phone/email or password.',
      fieldErrors: {
        identifier: 'No account matches that phone number or email.',
      },
    });
    return;
  }

  if (row.status !== 'active') {
    res.status(403).json({
      error: 'This account is suspended or inactive.',
    });
    return;
  }

  const passwordValid = await verifyPassword(password, row.password_hash);
  if (!passwordValid) {
    res.status(401).json({
      error: 'Invalid phone/email or password.',
      fieldErrors: {
        password: 'Incorrect password.',
      },
    });
    return;
  }

  if (row.role === 'customer' && !row.customer_id) {
    res.status(403).json({
      error: 'Customer profile is not configured for this account.',
    });
    return;
  }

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

export function logoutCustomer(req: AuthenticatedRequest, res: Response) {
  if (req.sessionTokenHash) {
    const db = getDatabase();
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  res.status(200).json({ message: 'Signed out safely.' });
}
