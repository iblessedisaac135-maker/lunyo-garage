import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  DatabaseNotConfiguredError,
  DatabaseTemporarilyUnavailableError,
} from './db/database.ts';
import { createApiRouter } from './routes/api.ts';
import { enforceSameOriginCookieMutation } from './middleware/originGuard.ts';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('X-Download-Options', 'noopen');
    const forwardedProto = req.get('x-forwarded-proto')?.toLowerCase() || '';
    if (req.secure || forwardedProto.includes('https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api') || req.path.startsWith('/.netlify/functions/api')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  app.use(enforceSameOriginCookieMutation);

  const apiRouter = createApiRouter();
  app.use('/api', apiRouter);
  app.use('/.netlify/functions/api', apiRouter);

  // Global JSON error handler for async routes, transient DB recovery, & missing DB configuration
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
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
  });

  return app;
}
