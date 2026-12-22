import crypto from 'node:crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'ecg_session';

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.get('x-forwarded-proto');
  if (forwardedProto && forwardedProto.toLowerCase().includes('https')) {
    return true;
  }
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.NETLIFY) ||
    Boolean(process.env.VERCEL)
  );
}

export function setSessionCookie(req: Request, res: Response, rawToken: string, ttlMs: number): void {
  const maxAgeSec = Math.max(1, Math.floor(ttlMs / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }

  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = pair.slice(0, eqIndex).trim();
    if (key === SESSION_COOKIE_NAME) {
      const value = pair.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }

  return null;
}

export function extractClientIp(req: Request): string {
  if (process.env.VERCEL) {
    const vercelForwarded = req.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
    if (vercelForwarded) return vercelForwarded;
    const realIp = req.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  } else if (process.env.NETLIFY) {
    const netlifyIp = req.get('x-nf-client-connection-ip')?.trim();
    if (netlifyIp) return netlifyIp;
    const realIp = req.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  } else if (req.get('cf-ray')) {
    const cloudflareIp = req.get('cf-connecting-ip')?.trim();
    if (cloudflareIp) return cloudflareIp;
  }

  const realIp = req.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = req.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return req.ip || 'unknown';
}

export function hashBucketKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}
