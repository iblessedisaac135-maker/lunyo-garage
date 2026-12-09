import type { NextFunction, Request, Response } from 'express';
import { getDatabase } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { hashSessionToken } from '../utils/password.ts';

export type UserRole = 'customer' | 'staff' | 'admin';

export interface AuthenticatedUser {
  userId: number;
  customerId: number | null;
  accountCode: string | null;
  role: UserRole;
  status: 'active';
  phoneE164: string;
  email: string;
}

export type AuthenticatedCustomer = AuthenticatedUser;

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
  sessionTokenHash?: string;
}

interface SessionLookupRow {
  session_id: number;
  expires_at_ms: number;
  user_id: number;
  customer_id: number | null;
  account_code: string | null;
  role: string;
  status: string;
  phone_e164: string;
  email: string;
}

export type OwnedRecordTable =
  | 'vehicles'
  | 'service_requests'
  | 'appointment_requests'
  | 'repair_jobs'
  | 'service_history';

const OWNED_TABLE_QUERIES: Record<OwnedRecordTable, string> = {
  vehicles: 'SELECT id, customer_id FROM vehicles WHERE id = ? LIMIT 1',
  service_requests: 'SELECT id, customer_id FROM service_requests WHERE id = ? LIMIT 1',
  appointment_requests: 'SELECT id, customer_id FROM appointment_requests WHERE id = ? LIMIT 1',
  repair_jobs: 'SELECT id, customer_id FROM repair_jobs WHERE id = ? LIMIT 1',
  service_history: 'SELECT id, customer_id FROM service_history WHERE id = ? LIMIT 1',
};

function writeAccessDeniedAudit(
  actorUserId: number,
  targetCustomerId: number | null,
  action: string,
  details: string,
  ipAddress: string | undefined,
) {
  const db = getDatabase();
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
    actorUserId,
    targetCustomerId,
    action,
    details,
    ipAddress || null,
    nowEat.iso,
    nowEat.display,
  );
}

/**
 * Verifies the Bearer token from Authorization header against active database sessions.
 */
export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to access your Lunyo Garage account.',
    });
    return;
  }

  const rawToken = authHeader.slice('Bearer '.length).trim();
  if (!rawToken || rawToken.length < 20) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const db = getDatabase();

  const sessionRow = db
    .prepare(
      `SELECT
        s.id AS session_id,
        s.expires_at_ms,
        u.id AS user_id,
        c.id AS customer_id,
        c.account_code,
        u.role,
        u.status,
        u.phone_e164,
        u.email
      FROM sessions s
      INNER JOIN users u ON u.id = s.user_id
      LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.token_hash = ?
      LIMIT 1`,
    )
    .get(tokenHash) as SessionLookupRow | undefined;

  if (!sessionRow) {
    res.status(401).json({ error: 'Session not found or has been signed out.' });
    return;
  }

  if (Date.now() > sessionRow.expires_at_ms) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionRow.session_id);
    res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    return;
  }

  if (sessionRow.status !== 'active') {
    res.status(403).json({ error: 'Account access is suspended or inactive.' });
    return;
  }

  if (
    sessionRow.role !== 'customer' &&
    sessionRow.role !== 'staff' &&
    sessionRow.role !== 'admin'
  ) {
    res.status(403).json({ error: 'Unrecognized account role.' });
    return;
  }

  if (sessionRow.role === 'customer' && !sessionRow.customer_id) {
    res.status(403).json({ error: 'Customer profile mapping is missing.' });
    return;
  }

  req.authUser = {
    userId: sessionRow.user_id,
    customerId: sessionRow.customer_id,
    accountCode: sessionRow.account_code,
    role: sessionRow.role,
    status: 'active',
    phoneE164: sessionRow.phone_e164,
    email: sessionRow.email,
  };
  req.sessionTokenHash = tokenHash;

  next();
}

/**
 * Role-based access control guard separating customer accounts from staff/admin functions.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(authUser.role)) {
      writeAccessDeniedAudit(
        authUser.userId,
        authUser.customerId,
        'ACCESS_DENIED_ROLE',
        `Blocked role '${authUser.role}' from accessing staff/admin resource ${req.originalUrl}.`,
        req.ip,
      );

      res.status(403).json({
        error: 'Access denied. Staff or administrator authorization is required for this resource.',
      });
      return;
    }

    next();
  };
}

/**
 * FR-10 Strict Data Isolation Guard:
 * Ensures a logged-in customer can ONLY view or modify their own customer profile,
 * vehicles, service requests, appointments, repair jobs, and service history.
 */
export function enforceCustomerOwnership(paramName: string = 'customerId') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const rawParam = req.params[paramName];
    const requestedCustomerId = Number(rawParam);

    if (!Number.isInteger(requestedCustomerId) || requestedCustomerId <= 0) {
      res.status(400).json({ error: 'Invalid customer account reference.' });
      return;
    }

    if (authUser.role !== 'customer' || authUser.customerId === null) {
      res.status(403).json({
        error: 'This endpoint is scoped strictly to an authenticated customer account.',
      });
      return;
    }

    if (requestedCustomerId !== authUser.customerId) {
      writeAccessDeniedAudit(
        authUser.userId,
        requestedCustomerId,
        'ACCESS_DENIED_OWNERSHIP',
        `Blocked cross-customer access attempt from customer #${authUser.customerId} to #${requestedCustomerId}.`,
        req.ip,
      );

      res.status(403).json({
        error:
          'Access denied. You are only authorized to view or update your own Lunyo Garage customer records.',
      });
      return;
    }

    next();
  };
}

/**
 * FR-10 Generic IDOR Guard for direct record endpoints:
 * Vehicles, service requests, appointment requests, repair jobs, and service history.
 */
export function enforceOwnedRecord(
  table: OwnedRecordTable,
  paramName: string,
  recordLabel: string,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (authUser.role !== 'customer' || authUser.customerId === null) {
      res.status(403).json({
        error: 'Access denied. Only the owning customer account can access this record.',
      });
      return;
    }

    const recordId = Number(req.params[paramName]);
    if (!Number.isInteger(recordId) || recordId <= 0) {
      res.status(400).json({ error: `Invalid ${recordLabel} reference.` });
      return;
    }

    const db = getDatabase();
    const recordRow = db
      .prepare(OWNED_TABLE_QUERIES[table])
      .get(recordId) as { id: number; customer_id: number } | undefined;

    if (!recordRow) {
      res.status(404).json({ error: `${recordLabel} record not found.` });
      return;
    }

    if (recordRow.customer_id !== authUser.customerId) {
      writeAccessDeniedAudit(
        authUser.userId,
        recordRow.customer_id,
        'ACCESS_DENIED_RECORD_OWNERSHIP',
        `Blocked ${recordLabel} access attempt by customer #${authUser.customerId} for ${table} #${recordId}.`,
        req.ip,
      );

      res.status(403).json({
        error: `Access denied. This ${recordLabel} belongs to another customer account.`,
      });
      return;
    }

    next();
  };
}

/**
 * Enforces ownership on direct vehicle endpoints (/api/vehicles/:vehicleId).
 */
export function enforceVehicleOwnership(paramName: string = 'vehicleId') {
  return enforceOwnedRecord('vehicles', paramName, 'vehicle');
}
