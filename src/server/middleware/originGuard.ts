import type { NextFunction, Request, Response } from 'express';
import { SESSION_COOKIE_NAME } from '../utils/sessionCookie.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hasSessionCookie(req: Request): boolean {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return false;
  return cookieHeader.split(';').some((part) => {
    const idx = part.indexOf('=');
    return idx > 0 && part.slice(0, idx).trim() === SESSION_COOKIE_NAME;
  });
}

function normalizeHost(raw: string | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim().toLowerCase();
  if (!first) return null;
  return first;
}

function extractUrlOriginHost(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Protects cookie-authenticated state-changing endpoints against cross-site request forgery
 * by rejecting requests whose Origin/Referer host does not match the application host.
 * Requests authenticated purely via Authorization: Bearer are exempt from Origin CSRF checks.
 */
export function enforceSameOriginCookieMutation(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  if (!hasSessionCookie(req)) {
    next();
    return;
  }

  const originHost =
    extractUrlOriginHost(req.get('origin')) || extractUrlOriginHost(req.get('referer'));

  // Non-browser CLI clients without Origin/Referer headers are permitted when host headers are absent
  if (!originHost) {
    next();
    return;
  }

  const allowedHosts = new Set<string>();
  const forwardedHost = normalizeHost(req.get('x-forwarded-host'));
  if (forwardedHost) allowedHosts.add(forwardedHost);

  const directHost = normalizeHost(req.get('host'));
  if (directHost) allowedHosts.add(directHost);

  const appUrlHost = extractUrlOriginHost(process.env.APP_URL?.trim());
  if (appUrlHost) allowedHosts.add(appUrlHost);

  const netlifyUrlHost = extractUrlOriginHost(process.env.URL?.trim());
  if (netlifyUrlHost) allowedHosts.add(netlifyUrlHost);

  const vercelHost = normalizeHost(process.env.VERCEL_URL?.trim());
  if (vercelHost) allowedHosts.add(vercelHost);

  const vercelProdHost = normalizeHost(process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim());
  if (vercelProdHost) allowedHosts.add(vercelProdHost);

  if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
    res.status(403).json({
      error: 'Cross-origin request rejected for session security.',
    });
    return;
  }

  next();
}
