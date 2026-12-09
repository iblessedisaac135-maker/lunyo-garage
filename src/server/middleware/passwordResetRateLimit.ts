import type { NextFunction, Request, Response } from 'express';
import { normalizePhone } from '../../shared/validation.ts';
import { getDatabase } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';

const MAX_RESET_REQUESTS_PER_WINDOW = 3;
const RESET_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

const ipBuckets = new Map<string, number[]>();
const identifierBuckets = new Map<string, number[]>();

function pruneWindow(timestamps: number[], nowMs: number): number[] {
  const cutoff = nowMs - RESET_WINDOW_MS;
  return timestamps.filter((ts) => ts > cutoff);
}

function resolveCanonicalResetKey(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }
  const obj = body as Record<string, unknown>;
  const raw =
    typeof obj.identifier === 'string'
      ? obj.identifier.trim()
      : typeof obj.email === 'string'
        ? obj.email.trim()
        : '';

  if (!raw) return null;

  if (raw.includes('@')) {
    return `email:${raw.toLowerCase()}`;
  }

  const normalized = normalizePhone(raw);
  if (normalized.valid && normalized.e164) {
    return `phone:${normalized.e164}`;
  }

  return `raw:${raw.toLowerCase()}`;
}

function logPasswordResetRateLimit(ip: string, identifierKey: string | null) {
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
      'PASSWORD_RESET_RATE_LIMITED',
      `Blocked excessive password reset request (>3 in 15 min) from ${ip}${identifierKey ? ` (${identifierKey})` : ''}.`,
      ip,
      nowEat.iso,
      nowEat.display,
    );
  } catch {
    // Non-blocking audit log write
  }
}

export function passwordResetRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const now = Date.now();
  const ip = req.ip || 'unknown';
  const identifierKey = resolveCanonicalResetKey(req.body);

  const recentIp = pruneWindow(ipBuckets.get(ip) || [], now);
  const recentIdentifier = identifierKey
    ? pruneWindow(identifierBuckets.get(identifierKey) || [], now)
    : [];

  if (
    recentIp.length >= MAX_RESET_REQUESTS_PER_WINDOW ||
    (identifierKey !== null && recentIdentifier.length >= MAX_RESET_REQUESTS_PER_WINDOW)
  ) {
    const oldestRelevant = Math.min(
      recentIp[0] ?? now,
      recentIdentifier[0] ?? now,
    );
    const retryAfterSec = Math.max(1, Math.ceil((oldestRelevant + RESET_WINDOW_MS - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    logPasswordResetRateLimit(ip, identifierKey);

    res.status(429).json({
      error:
        'Too many password reset requests. For security, you can only submit up to 3 requests every 15 minutes. Please try again shortly.',
    });
    return;
  }

  recentIp.push(now);
  ipBuckets.set(ip, recentIp);

  if (identifierKey) {
    recentIdentifier.push(now);
    identifierBuckets.set(identifierKey, recentIdentifier);
  }

  next();
}
