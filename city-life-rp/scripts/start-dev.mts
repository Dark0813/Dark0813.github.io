/**
 * One-command development launcher.
 *
 *   1. creates .env from .env.example (with freshly generated JWT secrets)
 *   2. generates the Prisma client
 *   3. boots PostgreSQL (embedded, unless EMBEDDED_DB=0)
 *   4. applies migrations and seeds reference data on an empty database
 *   5. starts the API (tsx watch) and the client (vite)
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function ensureEnv() {
  const envPath = path.join(root, '.env');
  if (existsSync(envPath)) return;
  const example = readFileSync(path.join(root, '.env.example'), 'utf8');
  const filled = example
    .replace('JWT_ACCESS_SECRET=replace-me-with-a-long-random-string', `JWT_ACCESS_SECRET=${randomBytes(48).toString('hex')}`)
    .replace('JWT_REFRESH_SECRET=replace-me-with-another-long-random-string', `JWT_REFRESH_SECRET=${randomBytes(48).toString('hex')}`);
  writeFileSync(envPath, filled);
  console.log('[env] created .env with generated JWT secrets');
}

await import('dotenv/config').then(() => undefined);

function run(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv } = {}) {
  return new Promise<number>((resolve) => {
    const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...opts.env } });
    child.on('exit', (code) => resolve(code ?? 1));
  });
}

async function applySchema() {
  const hasMigrations = existsSync(path.join(root, 'prisma', 'migrations'));
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const code = hasMigrations
    ? await run(cmd, ['prisma', 'migrate', 'deploy'])
    : await run(cmd, ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss']);
  if (code !== 0) {
    console.error('[db] schema apply failed');
    process.exit(code);
  }
}

async function seedIfEmpty() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const users = await prisma.user.count();
    if (users === 0) {
      console.log('[db] empty database - seeding reference data');
      const code = await run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['tsx', 'prisma/seed.mts']);
      if (code !== 0) console.warn('[db] seed failed - game catalogues may be empty');
    }
  } finally {
    await prisma.$disconnect();
  }
}

const children: ChildProcess[] = [];
function spawnLong(name: string, cmd: string, args: string[], color: number) {
  const child = spawn(cmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, FORCE_COLOR: String(color) },
  });
  child.on('exit', (code) => console.log(`[${name}] exited with code ${code}`));
  children.push(child);
  return child;
}

async function main() {
  ensureEnv();
  const { databaseUrlFromEnv, probeDatabase, startEmbeddedDatabase } = await import('./lib/db.mts');
  const url = databaseUrlFromEnv();

  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  console.log('[setup] prisma generate');
  if ((await run(npx, ['prisma', 'generate'])) !== 0) process.exit(1);

  let dbHandle: { stop: () => Promise<void> } | null = null;
  const embeddedDisabled = process.env.EMBEDDED_DB === '0';
  let reachable = await probeDatabase(url);
  if (!reachable && !embeddedDisabled) {
    dbHandle = await startEmbeddedDatabase(url);
    for (let i = 0; i < 40 && !reachable; i++) {
      reachable = await probeDatabase(url, 1500);
      if (!reachable) await new Promise((r) => setTimeout(r, 350));
    }
  }
  if (!reachable) {
    console.error('[db] cannot reach DATABASE_URL. Start PostgreSQL or run `npm run dev:db`.');
    process.exit(1);
  }

  await applySchema();
  await seedIfEmpty();

  const api = spawnLong('api', npx, ['tsx', 'watch', 'backend/src/index.ts'], 2);
  const web = spawnLong('web', npx, ['vite', '--clearScreen', 'false'], 5);
  void api;
  void web;

  const shutdown = async (signal: string) => {
    console.log(`\n[dev] ${signal} received, shutting down`);
    for (const child of children) child.kill('SIGTERM');
    if (dbHandle) await dbHandle.stop();
    setTimeout(() => process.exit(0), 400);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

await main();
