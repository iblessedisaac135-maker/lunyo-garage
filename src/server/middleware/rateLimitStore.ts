import { DatabaseNotConfiguredError, query } from '../db/database.ts';
import { hashBucketKey } from '../utils/sessionCookie.ts';

export interface BucketIncrementResult {
  allowed: boolean;
  count: number;
  retryAfterSec: number;
}

/**
 * Atomic serverless-safe fixed-window counter backed by PostgreSQL rate_limit_buckets.
 */
export async function consumeRateLimitBucket(
  rawBucketKey: string,
  maxAttempts: number,
  windowMs: number,
): Promise<BucketIncrementResult> {
  const bucketKey = hashBucketKey(rawBucketKey);
  const now = Date.now();
  const nextResetAtMs = now + windowMs;

  try {
    const result = await query<{ attempt_count: number; reset_at_ms: string | number }>(
      `INSERT INTO rate_limit_buckets (bucket_key, attempt_count, reset_at_ms)
       VALUES ($1, 1, $2)
       ON CONFLICT (bucket_key) DO UPDATE SET
         attempt_count = CASE
           WHEN rate_limit_buckets.reset_at_ms < $3 THEN 1
           ELSE rate_limit_buckets.attempt_count + 1
         END,
         reset_at_ms = CASE
           WHEN rate_limit_buckets.reset_at_ms < $3 THEN $2
           ELSE rate_limit_buckets.reset_at_ms
         END
       RETURNING attempt_count, reset_at_ms`,
      [bucketKey, nextResetAtMs, now],
    );

    const row = result.rows[0];
    const count = Number(row?.attempt_count ?? 1);
    const resetAtMs = Number(row?.reset_at_ms ?? nextResetAtMs);
    const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - now) / 1000));

    return {
      allowed: count <= maxAttempts,
      count,
      retryAfterSec,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      throw error;
    }
    console.error('Rate limit storage error:', error);
    return { allowed: true, count: 1, retryAfterSec: 1 };
  }
}

export async function getRateLimitBucket(
  rawBucketKey: string,
): Promise<{ count: number; resetAtMs: number } | null> {
  const bucketKey = hashBucketKey(rawBucketKey);
  const now = Date.now();

  try {
    const result = await query<{ attempt_count: number; reset_at_ms: string | number }>(
      `SELECT attempt_count, reset_at_ms
       FROM rate_limit_buckets
       WHERE bucket_key = $1
       LIMIT 1`,
      [bucketKey],
    );

    const row = result.rows[0];
    if (!row) return null;

    const resetAtMs = Number(row.reset_at_ms);
    if (now > resetAtMs) {
      await query('DELETE FROM rate_limit_buckets WHERE bucket_key = $1', [bucketKey]);
      return null;
    }

    return {
      count: Number(row.attempt_count),
      resetAtMs,
    };
  } catch (error) {
    if (error instanceof DatabaseNotConfiguredError) {
      throw error;
    }
    return null;
  }
}

export async function clearRateLimitBucket(rawBucketKey: string): Promise<void> {
  const bucketKey = hashBucketKey(rawBucketKey);
  try {
    await query('DELETE FROM rate_limit_buckets WHERE bucket_key = $1', [bucketKey]);
  } catch {
    // Non-fatal cleanup
  }
}
