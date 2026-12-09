import type { NextFunction, Request, Response } from 'express';
import { getDatabase } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { hashSessionToken } from '../utils/password.ts';

export interface AuthenticatedCustomer {
  userId: number;
  customerId: number;
  accountCode: string;
  role: 'customer';
  status: 'active';
  phoneE164: string;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedCustomer;
  sessionTokenHash?: string;
}

interface SessionLookupRow {
  session_id: number;
  expires_at_ms: number;
  user_id: number;
  customer_id: number;
  account_code: string;
  role: string;
  status: string;
  phone_e164: string;
  email: string;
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
      INNER JOIN customers c ON c.id = s.customer_id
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

  if (sessionRow.status !== 'active' || sessionRow.role !== 'customer') {
    res.status(403).json({ error: 'Account access is not active for this portal.' });
    return;
  }

  req.authUser = {
    userId: sessionRow.user_id,
    customerId: sessionRow.customer_id,
    accountCode: sessionRow.account_code,
    role: 'customer',
    status: 'active',
    phoneE164: sessionRow.phone_e164,
    email: sessionRow.email,
  };
  req.sessionTokenHash = tokenHash;

  next();
}

/**
 * FR-10 Strict Data Isolation Guard:
 * Ensures a logged-in customer can ONLY view or modify their own customer record,
 * vehicles, and repair history — never another customer's account.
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

    if (requestedCustomerId !== authUser.customerId) {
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
        authUser.userId,
        requestedCustomerId,
        'ACCESS_DENIED_OWNERSHIP',
        `Blocked cross-customer access attempt from customer #${authUser.customerId} to #${requestedCustomerId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

      res.status(403).json({
        error:
          'Access denied. You are only authorized to view or update your own Lunyo Garage account and vehicle records.',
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
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const vehicleId = Number(req.params[paramName]);
    if (!Number.isInteger(vehicleId) || vehicleId <= 0) {
      res.status(400).json({ error: 'Invalid vehicle reference.' });
      return;
    }

    const db = getDatabase();
    const vehicleRow = db
      .prepare('SELECT id, customer_id FROM vehicles WHERE id = ? LIMIT 1')
      .get(vehicleId) as { id: number; customer_id: number } | undefined;

    if (!vehicleRow) {
      res.status(404).json({ error: 'Vehicle record not found.' });
      return;
    }

    if (vehicleRow.customer_id !== authUser.customerId) {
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
        authUser.userId,
        vehicleRow.customer_id,
        'ACCESS_DENIED_VEHICLE_OWNERSHIP',
        `Blocked vehicle access attempt by customer #${authUser.customerId} for vehicle #${vehicleId}.`,
        req.ip || null,
        nowEat.iso,
        nowEat.display,
      );

      res.status(403).json({
        error: 'Access denied. This vehicle belongs to another customer account.',
      });
      return;
    }

    next();
  };
}
