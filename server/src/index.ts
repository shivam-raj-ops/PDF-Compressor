import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { connectDatabase } from './config/db.js';
import { env, PATHS } from './config/env.js';
import { compressRouter } from './routes/compressRoutes.js';
import { startCleanupScheduler } from './services/cleanupService.js';

async function bootstrap() {
  await connectDatabase();
  startCleanupScheduler();

  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  const allowedOrigins = env.CLIENT_ORIGIN.split(',').map((s) => s.trim());
  app.use(
    cors({
      origin: allowedOrigins.length === 1 && allowedOrigins[0] === '*' ? '*' : allowedOrigins,
    })
  );
  app.use(express.json());

  app.use('/api', compressRouter);

  // Serve built React client in production (single-container ₹0 deployment)
  if (fs.existsSync(PATHS.clientDist)) {
    app.use(express.static(PATHS.clientDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(PATHS.clientDist, 'index.html'));
    });
  }

  app.listen(env.PORT, () => {
    console.log(`[PRESS.PDF] Server listening on http://localhost:${env.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Fatal]', err);
  process.exit(1);
});
