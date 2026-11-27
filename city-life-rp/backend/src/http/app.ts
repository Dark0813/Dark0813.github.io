import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { config } from '../config';
import { globalLimiter } from '../security/rateLimit';
import { errorHandler, notFound } from '../security/errors';
import { authRouter } from '../auth/routes';
import { playersRouter } from '../players/routes';
import { economyRouter } from '../economy/routes';
import { vehiclesRouter } from '../vehicles/routes';
import { housingRouter } from '../housing/routes';
import { inventoryRouter } from '../inventory/routes';
import { jobsRouter } from '../jobs/routes';
import { socialRouter } from '../social/routes';
import { serversRouter } from '../multiplayer/routes';
import { adminRouter } from '../admin/routes';
import { prisma } from '../database/client';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  // Same-origin browser requests send an Origin header too, so the host the
  // request arrived on is always allowed. That lets a deployment work without
  // knowing its public URL up front.
  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      const host = req.headers.host;
      const sameOrigin = Boolean(origin && host && origin.replace(/^https?:\/\//, '') === host);
      const allowed = !origin || sameOrigin || config.isDevelopment || config.corsOrigins.includes(origin as string);
      callback(null, { origin: allowed ? origin ?? true : false, credentials: true });
    }),
  );
  app.use(express.json({ limit: '128kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(cookieParser());
  app.use(globalLimiter);

  app.get('/api/health', async (_req, res) => {
    const dbOk = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    res.status(dbOk ? 200 : 503).json({
      ok: dbOk,
      service: 'city-life-rp-api',
      version: '1.0.0',
      uptime: Math.round(process.uptime()),
      database: dbOk ? 'up' : 'down',
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', playersRouter);
  app.use('/api/economy', economyRouter);
  app.use('/api/vehicles', vehiclesRouter);
  app.use('/api/properties', housingRouter);
  app.use('/api/inventory', inventoryRouter);
  app.use('/api/jobs', jobsRouter);
  app.use('/api/social', socialRouter);
  app.use('/api/servers', serversRouter);
  app.use('/api/admin', adminRouter);

  // In production the built client can be served by the API process as well
  // (nginx is the documented default, this is a convenience fallback).
  // tsx runs this file from source, so check the repository layout as well as
  // the compiled layout (`dist/http` -> repository root).
  const clientDist = [path.resolve(process.cwd(), 'frontend/dist'), path.resolve(__dirname, '../../frontend/dist')].find(
    (candidate) => existsSync(path.join(candidate, 'index.html')),
  );
  if (config.isProduction && clientDist) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use((_req, _res, next) => next(notFound('Route not found')));
  app.use(errorHandler);
  return app;
}
