import type { NextFunction, Request, Response } from 'express';
import { normalizePhone } from '../../shared/validation.ts';
import { query } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { extractClientIp } from '../utils/sessionCookie.ts';
import { consumeRateLimitBucket } from './rateLimitStore.ts';

const MAX_RESET_REQUESTS_PER_WINDOW = 3;
const RESET_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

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

async function logPasswordResetRateLimit(ip: string, identifierKey: string | null): Promise<void> {
  try {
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
        null,
        null,
        'PASSWORD_RESET_RATE_LIMITED',
        `Blocked excessive password reset request (>3 in 15 min) from ${ip}${identifierKey ? ` (${identifierKey})` : ''}.`,
        ip,
        nowEat.iso,
        nowEat.display,
      ],
    );
  } catch {
    // Non-blocking audit log write
  }
}

export async function passwordResetRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const ip = extractClientIp(req);
    const identifierKey = resolveCanonicalResetKey(req.body);

    const ipCheck = await consumeRateLimitBucket(
      `reset-ip:${ip}`,
      MAX_RESET_REQUESTS_PER_WINDOW,
      RESET_WINDOW_MS,
    );

    const idCheck = identifierKey
      ? await consumeRateLimitBucket(
          `reset-id:${identifierKey}`,
          MAX_RESET_REQUESTS_PER_WINDOW,
          RESET_WINDOW_MS,
        )
      : null;

    if (!ipCheck.allowed || (idCheck && !idCheck.allowed)) {
      const retryAfterSec = Math.max(
        ipCheck.allowed ? 1 : ipCheck.retryAfterSec,
        idCheck && !idCheck.allowed ? idCheck.retryAfterSec : 1,
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      await logPasswordResetRateLimit(ip, identifierKey);

      res.status(429).json({
        error:
          'Too many password reset requests. For security, you can only submit up to 3 requests every 15 minutes. Please try again shortly.',
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
}
