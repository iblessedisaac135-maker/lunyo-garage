import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { DatabaseNotConfiguredError } from './db/database.ts';
import { createApiRouter } from './routes/api.ts';
import { enforceSameOriginCookieMutation } from './middleware/originGuard.ts';

export function createApiApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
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

  // Global JSON error handler for async routes & missing DB configuration
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DatabaseNotConfiguredError) {
      res.status(503).json({
        error:
          'Entebbe Central Garage database is not connected yet. Please enable Netlify DB or configure DATABASE_URL in your environment settings.',
      });
      return;
    }

    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'An unexpected server error occurred. Please try again shortly.',
      });
    }
  });

  return app;
}
