import type { NextFunction, Request, Response } from 'express';
import { getDatabase } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';

interface AttemptBucket {
  count: number;
  resetAtMs: number;
}

const MAX_FAILED_PER_ACCOUNT = 5;
const ACCOUNT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

const MAX_ATTEMPTS_PER_IP = 15;
const IP_WINDOW_MS = 60 * 1000; // 1 minute

const failedAccountBuckets = new Map<string, AttemptBucket>();
const ipAttemptBuckets = new Map<string, AttemptBucket>();

function normalizeKeyPart(value: string): string {
  return value.trim().toLowerCase();
}

function resolveIdentifierKey(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return 'unknown';
  }
  const obj = body as Record<string, unknown>;
  if (typeof obj.email === 'string' && obj.email.trim()) {
    return normalizeKeyPart(obj.email);
  }
  if (typeof obj.identifier === 'string' && obj.identifier.trim()) {
    return normalizeKeyPart(obj.identifier);
  }
  return 'unknown';
}

function logRateLimitBlock(ip: string | undefined, accountKey: string) {
  try {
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
      null,
      null,
      'LOGIN_RATE_LIMITED',
      `Blocked excessive sign-in attempts for identifier key '${accountKey}'.`,
      ip || null,
      nowEat.iso,
      nowEat.display,
    );
  } catch {
    // Non-blocking audit insert
  }
}

export function loginRateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  const ip = req.ip || 'unknown';
  const accountKey = resolveIdentifierKey(req.body);
  const compositeKey = `${ip}:${accountKey}`;

  // 1. Check IP-wide burst limit
  const ipBucket = ipAttemptBuckets.get(ip);
  if (!ipBucket || now > ipBucket.resetAtMs) {
    ipAttemptBuckets.set(ip, { count: 1, resetAtMs: now + IP_WINDOW_MS });
  } else {
    ipBucket.count += 1;
    if (ipBucket.count > MAX_ATTEMPTS_PER_IP) {
      const retryAfterSec = Math.max(1, Math.ceil((ipBucket.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      logRateLimitBlock(ip, accountKey);
      res.status(429).json({
        error: 'Too many sign-in attempts from this connection. Please wait a minute and try again.',
      });
      return;
    }
  }

  // 2. Check failed attempts limit for specific identifier + IP
  if (accountKey !== 'unknown') {
    const failedBucket = failedAccountBuckets.get(compositeKey);
    if (failedBucket && now <= failedBucket.resetAtMs && failedBucket.count >= MAX_FAILED_PER_ACCOUNT) {
      const retryAfterSec = Math.max(1, Math.ceil((failedBucket.resetAtMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      logRateLimitBlock(ip, accountKey);
      res.status(429).json({
        error:
          'Too many failed sign-in attempts. Please wait a few minutes before trying again.',
      });
      return;
    }
    if (failedBucket && now > failedBucket.resetAtMs) {
      failedAccountBuckets.delete(compositeKey);
    }
  }

  next();
}

export function recordFailedLoginAttempt(ip: string | undefined, rawIdentifier: string) {
  const now = Date.now();
  const key = `${ip || 'unknown'}:${normalizeKeyPart(rawIdentifier)}`;
  const existing = failedAccountBuckets.get(key);

  if (!existing || now > existing.resetAtMs) {
    failedAccountBuckets.set(key, { count: 1, resetAtMs: now + ACCOUNT_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

export function clearFailedLoginAttempts(ip: string | undefined, rawIdentifier: string) {
  const key = `${ip || 'unknown'}:${normalizeKeyPart(rawIdentifier)}`;
  failedAccountBuckets.delete(key);
}
