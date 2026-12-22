import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Context } from 'hono';
import {
  DatabaseNotConfiguredError,
  DatabaseTemporarilyUnavailableError,
} from '../src/server/db/database.ts';
import { enforceSameOriginCookieMutation } from '../src/server/middleware/originGuard.ts';
import { consumeRateLimitBucket } from '../src/server/middleware/rateLimitStore.ts';
import { extractClientIp } from '../src/server/utils/sessionCookie.ts';

const MAX_JSON_BODY_BYTES = 64 * 1024;
const encoder = new TextEncoder();

class PayloadTooLargeError extends Error {
  constructor() {
    super('Request body exceeds the 64kb JSON limit.');
    this.name = 'PayloadTooLargeError';
  }
}

interface ExpressLikeRequest {
  method: string;
  url: string;
  originalUrl: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string | string[]>;
  headers: Record<string, string>;
  ip: string;
  protocol: string;
  secure: boolean;
  body: unknown;
  socket: { remoteAddress: string };
  get(name: string): string | undefined;
  header(name: string): string | undefined;
}

interface ExpressLikeResponse {
  statusCode: number;
  headersSent: boolean;
  status(code: number): ExpressLikeResponse;
  setHeader(name: string, value: string | number | readonly string[]): ExpressLikeResponse;
  set(name: string, value: string | number | readonly string[]): ExpressLikeResponse;
  getHeader(name: string): string | null;
  removeHeader(name: string): ExpressLikeResponse;
  append(name: string, value: string | readonly string[]): ExpressLikeResponse;
  json(payload: unknown): ExpressLikeResponse;
  send(payload?: unknown): ExpressLikeResponse;
  sendStatus(code: number): ExpressLikeResponse;
  end(payload?: unknown): ExpressLikeResponse;
  toResponse(): globalThis.Response;
}

async function parseJsonBodyWithLimit(request: globalThis.Request): Promise<unknown> {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return {};
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return {};
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
  }

  const rawText = await request.text();
  if (!rawText.trim()) {
    return {};
  }

  if (encoder.encode(rawText).byteLength > MAX_JSON_BODY_BYTES) {
    throw new PayloadTooLargeError();
  }

  return JSON.parse(rawText);
}

function buildQueryObject(searchParams: URLSearchParams): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  for (const [key, value] of searchParams.entries()) {
    const existing = query[key];
    if (existing === undefined) {
      query[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      query[key] = [existing, value];
    }
  }
  return query;
}

function buildExpressReq(
  c: Context,
  body: unknown,
  apiSubPath: string,
): ExpressLikeRequest {
  const parsedUrl = new URL(c.req.url);
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const forwardedProto = headers['x-forwarded-proto']?.split(',')[0]?.trim().toLowerCase();
  const protocol = forwardedProto === 'https' || forwardedProto === 'http'
    ? forwardedProto
    : parsedUrl.protocol.replace(/:$/, '').toLowerCase();

  const cfIp = headers['cf-connecting-ip']?.trim();
  const forwardedIp = headers['x-forwarded-for']?.split(',')[0]?.trim();
  const ip = cfIp || forwardedIp || 'unknown';

  const getHeader = (name: string): string | undefined => headers[name.toLowerCase()];

  return {
    method: c.req.method.toUpperCase(),
    url: `${apiSubPath}${parsedUrl.search}`,
    originalUrl: `${parsedUrl.pathname}${parsedUrl.search}`,
    path: apiSubPath,
    params: { ...c.req.param() },
    query: buildQueryObject(parsedUrl.searchParams),
    headers,
    ip,
    protocol,
    secure: protocol === 'https',
    body,
    socket: { remoteAddress: ip },
    get: getHeader,
    header: getHeader,
  };
}

function buildExpressRes(): ExpressLikeResponse {
  const headers = new Headers();
  let statusCode = 200;
  let headersSent = false;
  let bodyContent: BodyInit | null = null;

  const res: ExpressLikeResponse = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    get headersSent() {
      return headersSent;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      if (Array.isArray(value)) {
        headers.delete(name);
        for (const item of value) {
          headers.append(name, String(item));
        }
      } else {
        headers.set(name, String(value));
      }
      return res;
    },
    set(name: string, value: string | number | readonly string[]) {
      return res.setHeader(name, value);
    },
    getHeader(name: string) {
      return headers.get(name);
    },
    removeHeader(name: string) {
      headers.delete(name);
      return res;
    },
    append(name: string, value: string | readonly string[]) {
      if (Array.isArray(value)) {
        for (const item of value) {
          headers.append(name, String(item));
        }
      } else {
        headers.append(name, String(value));
      }
      return res;
    },
    json(payload: unknown) {
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json; charset=utf-8');
      }
      bodyContent = JSON.stringify(payload);
      headersSent = true;
      return res;
    },
    send(payload?: unknown) {
      if (payload === undefined || payload === null) {
        bodyContent = null;
        headersSent = true;
        return res;
      }
      if (typeof payload === 'string') {
        if (!headers.has('content-type')) {
          headers.set('content-type', 'text/plain; charset=utf-8');
        }
        bodyContent = payload;
        headersSent = true;
        return res;
      }
      if (payload instanceof Uint8Array || payload instanceof ArrayBuffer) {
        bodyContent = payload as BodyInit;
        headersSent = true;
        return res;
      }
      return res.json(payload);
    },
    sendStatus(code: number) {
      statusCode = code;
      if (!headers.has('content-type')) {
        headers.set('content-type', 'text/plain; charset=utf-8');
      }
      bodyContent = String(code);
      headersSent = true;
      return res;
    },
    end(payload?: unknown) {
      if (payload !== undefined) {
        return res.send(payload);
      }
      headersSent = true;
      return res;
    },
    toResponse() {
      const noBodyStatus = statusCode === 204 || statusCode === 304;
      return new globalThis.Response(noBodyStatus ? null : bodyContent, {
        status: statusCode,
        headers,
      });
    },
  };

  return res;
}

function applyDefaultApiHeaders(res: ExpressLikeResponse, isHttps: boolean): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('X-Download-Options', 'noopen');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function handleApiError(err: unknown, req: ExpressLikeRequest, res: ExpressLikeResponse): void {
  if (err instanceof PayloadTooLargeError) {
    if (!res.headersSent) {
      res.status(413).json({ error: 'Request body is too large.' });
    }
    return;
  }

  if (err instanceof SyntaxError) {
    if (!res.headersSent) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    return;
  }

  if (err instanceof DatabaseNotConfiguredError) {
    console.error(
      `[${req.method} ${req.originalUrl}] DatabaseNotConfiguredError: No valid PostgreSQL connection string configured.`,
    );
    if (!res.headersSent) {
      res.status(503).json({
        code: 'DATABASE_NOT_CONFIGURED',
        error:
          'Online customer accounts are temporarily unavailable while our database connection is being finalized. Please try again in a few minutes or call Entebbe Central Garage directly.',
      });
    }
    return;
  }

  if (err instanceof DatabaseTemporarilyUnavailableError) {
    const causeCode =
      err.causeError && typeof err.causeError === 'object'
        ? (err.causeError as { code?: unknown }).code
        : undefined;
    console.warn(
      `[${req.method} ${req.originalUrl}] DatabaseTemporarilyUnavailableError (code=${String(causeCode ?? 'unknown')}): ${err.message}`,
    );
    if (!res.headersSent) {
      res.setHeader('Retry-After', '3');
      res.status(503).json({
        code: 'DATABASE_TEMPORARILY_UNAVAILABLE',
        error:
          'Our database is waking up or temporarily busy. Please try again in a few seconds.',
      });
    }
    return;
  }

  const errCode =
    err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
  console.error(`[${req.method} ${req.originalUrl}] Unhandled API error:`, {
    name: err instanceof Error ? err.name : typeof err,
    code: errCode,
    message: err instanceof Error ? err.message : String(err),
  });
  if (!res.headersSent) {
    res.status(500).json({
      error: 'An unexpected server error occurred. Please try again shortly.',
    });
  }
}

export function extractApiSubPath(pathname: string): string {
  if (pathname === '/api' || pathname === '/api/') {
    return '/';
  }
  if (pathname.startsWith('/api/')) {
    return pathname.slice('/api'.length);
  }
  return pathname;
}

export function expressRoute(...handlers: RequestHandler[]) {
  return async (c: Context): Promise<globalThis.Response> => {
    const parsedUrl = new URL(c.req.url);
    const apiSubPath = extractApiSubPath(parsedUrl.pathname);
    const res = buildExpressRes();
    const forwardedProto = c.req.header('x-forwarded-proto')?.toLowerCase() || '';
    const isHttps = parsedUrl.protocol === 'https:' || forwardedProto.includes('https');
    applyDefaultApiHeaders(res, isHttps);

    let req: ExpressLikeRequest = buildExpressReq(c, {}, apiSubPath);

    try {
      const parsedBody = await parseJsonBodyWithLimit(c.req.raw);
      req = buildExpressReq(c, parsedBody, apiSubPath);

      const chain: RequestHandler[] = [enforceSameOriginCookieMutation, ...handlers];

      for (const handler of chain) {
        if (res.headersSent) {
          break;
        }

        let nextCalled = false;
        let nextError: unknown = undefined;

        await new Promise<void>((resolve, reject) => {
          const next: NextFunction = (err?: unknown) => {
            if (err) {
              nextError = err;
              reject(err);
              return;
            }
            nextCalled = true;
            resolve();
          };

          try {
            const result = (
              handler as (
                r: Request,
                w: Response,
                n: NextFunction,
              ) => unknown | Promise<unknown>
            )(req as unknown as Request, res as unknown as Response, next);

            if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
              Promise.resolve(result)
                .then(() => {
                  if (!nextCalled && !nextError) {
                    resolve();
                  }
                })
                .catch(reject);
            } else if (res.headersSent && !nextCalled) {
              resolve();
            } else if (handler.length < 3 && !nextCalled) {
              // Two-arg handlers that neither call next() nor send yet (shouldn't happen for sync handlers)
              resolve();
            }
          } catch (syncError) {
            reject(syncError);
          }
        });

        if (nextError) {
          throw nextError;
        }

        if (!nextCalled) {
          break;
        }
      }

      if (!res.headersSent) {
        res.status(404).json({ error: 'API endpoint not found.' });
      }
    } catch (error) {
      handleApiError(error, req, res);
    }

    return res.toResponse();
  };
}

export function rateLimitAuth(maxAttempts: number, windowMs: number): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const ip = extractClientIp(req);
    const check = await consumeRateLimitBucket(
      `auth-route:${ip}:${req.path}`,
      maxAttempts,
      windowMs,
    );

    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      res.status(429).json({
        error: 'Too many attempts from this connection. Please wait a minute and try again.',
      });
      return;
    }

    next();
  };
}
