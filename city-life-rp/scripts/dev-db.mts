/** Standalone local database process: `npm run dev:db` */
import 'dotenv/config';
import { databaseUrlFromEnv, probeDatabase, startEmbeddedDatabase } from './lib/db.mts';

const url = databaseUrlFromEnv();
const running = await probeDatabase(url);
if (running) {
  console.log('[db] a PostgreSQL server already answers on DATABASE_URL - nothing to do');
  process.exit(0);
}

console.log('[db] starting embedded PostgreSQL ...');
const handle = await startEmbeddedDatabase(url);
console.log(`[db] ready on port ${handle.startedOnPort}`);

const shutdown = async () => {
  console.log('[db] stopping');
  await handle.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
await new Promise(() => undefined);
