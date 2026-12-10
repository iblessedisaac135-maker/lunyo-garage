import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import { createApiApp } from './src/server/app.ts';
import { ensureDatabaseSchema, isDatabaseConfigured } from './src/server/db/database.ts';

async function startServer() {
  if (isDatabaseConfigured()) {
    try {
      await ensureDatabaseSchema();
      console.log('PostgreSQL schema verified.');
    } catch (error) {
      console.error('PostgreSQL startup schema check failed:', error);
    }
  } else {
    console.warn(
      'DATABASE_URL / NETLIFY_DATABASE_URL is not set. API database endpoints will return HTTP 503 until PostgreSQL is configured.',
    );
  }

  const app = createApiApp();
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.use((_req: Request, res: Response) => {
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Entebbe Central Garage server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
