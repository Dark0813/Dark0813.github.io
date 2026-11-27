/**
 * Local PostgreSQL for development.
 *
 * Docker is not always available, so this script boots a real PostgreSQL server
 * from the `embedded-postgres` binaries. It is a development convenience only:
 * production uses the DATABASE_URL you provide (docker-compose.yml ships one).
 */
import EmbeddedPostgres from 'embedded-postgres';

export interface DatabaseHandle {
  stop: () => Promise<void>;
  startedOnPort: number;
  embedded: boolean;
}

export function parseDatabaseUrl(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || 'postgres'),
    database: parsed.pathname.replace(/^\//, '') || 'citylife',
  };
}

export async function probeDatabase(url: string, timeoutMs = 2500): Promise<boolean> {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('db probe timeout')), timeoutMs)),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function startEmbeddedDatabase(databaseUrl: string, dataDir = '.pgdata'): Promise<DatabaseHandle> {
  const cfg = parseDatabaseUrl(databaseUrl);
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: cfg.user,
    password: cfg.password,
    port: cfg.port,
    persistent: true,
    onLog: () => undefined,
    onError: (err: unknown) => console.error('[db]', err),
  });

  await pg.initialise().catch((err: unknown) => {
    const message = String(err);
    // initialise() fails when the data directory was already initialised.
    if (!message.includes('already exists') && !message.includes('is not empty')) throw err;
  });
  await pg.start();
  await pg.createDatabase(cfg.database).catch(() => undefined);

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await pg.stop().catch(() => undefined);
  };

  return { stop, startedOnPort: cfg.port, embedded: true };
}

export function databaseUrlFromEnv(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env first.');
  return url;
}
