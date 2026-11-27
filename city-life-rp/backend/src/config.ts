import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Support running from the repository root (npm run dev) or from backend/.
for (const candidate of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '../.env')]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}

// Hosting platforms such as Render expose their public URL to the container.
// Use it as the default app origin so same-origin browser calls and Socket.IO
// pass the CORS check without extra configuration.
const externalUrl = (process.env.RENDER_EXTERNAL_URL ?? '').replace(/\/+$/, '');
const defaultAppUrl = externalUrl || 'http://localhost:3000';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  ACCESS_TOKEN_TTL: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL: z.coerce.number().int().positive().default(1_209_600),
  PUBLIC_APP_URL: z.string().default(defaultAppUrl),
  CORS_ORIGINS: z.string().default(defaultAppUrl),
  COOKIE_DOMAIN: z.string().optional().default(''),
  DEFAULT_MAX_PLAYERS: z.coerce.number().int().positive().default(30),
  STARTING_CASH: z.coerce.number().int().nonnegative().default(1500),
  STARTING_BANK: z.coerce.number().int().nonnegative().default(2500),
  SMTP_HOST: z.string().optional().default(''),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('[config] invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;

export const config = {
  ...env,
  isProduction: env.NODE_ENV === 'production',
  isDevelopment: env.NODE_ENV === 'development',
  corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  smtpConfigured: Boolean(env.SMTP_HOST),
  accessTtlSeconds: env.ACCESS_TOKEN_TTL,
  refreshTtlSeconds: env.REFRESH_TOKEN_TTL,
};

export type AppConfig = typeof config;
