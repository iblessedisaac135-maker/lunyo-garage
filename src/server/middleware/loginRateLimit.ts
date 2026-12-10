import type { NextFunction, Request, Response } from 'express';
import { query } from '../db/database.ts';
import { getNowEat } from '../utils/eatTime.ts';
import { extractClientIp } from '../utils/sessionCookie.ts';
import {
  clearRateLimitBucket,
  consumeRateLimitBucket,
  getRateLimitBucket,
} from './rateLimitStore.ts';

const MAX_FAILED_PER_ACCOUNT = 5;
const ACCOUNT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

const MAX_ATTEMPTS_PER_IP = 15;
const IP_WINDOW_MS = 60 * 1000; // 1 minute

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

async function logRateLimitBlock(ip: string, accountKey: string): Promise<void> {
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
        'LOGIN_RATE_LIMITED',
        `Blocked excessive sign-in attempts for identifier key '${accountKey}'.`,
        ip || null,
        nowEat.iso,
        nowEat.display,
      ],
    );
  } catch {
    // Non-blocking audit insert
  }
}

export async function loginRateLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const ip = extractClientIp(req);
    const accountKey = resolveIdentifierKey(req.body);

    // 1. Check IP-wide burst limit
    const ipCheck = await consumeRateLimitBucket(
      `login-ip:${ip}`,
      MAX_ATTEMPTS_PER_IP,
      IP_WINDOW_MS,
    );
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      await logRateLimitBlock(ip, accountKey);
      res.status(429).json({
        error: 'Too many sign-in attempts from this connection. Please wait a minute and try again.',
      });
      return;
    }

    // 2. Check failed attempts limit for specific identifier + IP
    if (accountKey !== 'unknown') {
      const failedBucket = await getRateLimitBucket(`login-fail:${ip}:${accountKey}`);
      if (failedBucket && failedBucket.count >= MAX_FAILED_PER_ACCOUNT) {
        const retryAfterSec = Math.max(1, Math.ceil((failedBucket.resetAtMs - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        await logRateLimitBlock(ip, accountKey);
        res.status(429).json({
          error: 'Too many failed sign-in attempts. Please wait a few minutes before trying again.',
        });
        return;
      }
    }

    next();
  } catch (error) {
    next(error);
  }
}

export async function recordFailedLoginAttempt(
  req: Request,
  rawIdentifier: string,
): Promise<void> {
  const ip = extractClientIp(req);
  const key = `login-fail:${ip}:${normalizeKeyPart(rawIdentifier)}`;
  await consumeRateLimitBucket(key, MAX_FAILED_PER_ACCOUNT, ACCOUNT_WINDOW_MS);
}

export async function clearFailedLoginAttempts(
  req: Request,
  rawIdentifier: string,
): Promise<void> {
  const ip = extractClientIp(req);
  const key = `login-fail:${ip}:${normalizeKeyPart(rawIdentifier)}`;
  await clearRateLimitBucket(key);
}
