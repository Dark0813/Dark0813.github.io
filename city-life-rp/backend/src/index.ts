import http from 'node:http';
import { config } from './config';
import { createApp } from './http/app';
import { createSocketServer } from './multiplayer/socket';
import { ensureDefaultServer } from './multiplayer/routes';
import { setIo } from './http/runtime';
import { prisma } from './database/client';

async function main() {
  const app = createApp();
  const server = http.createServer(app);
  const sockets = createSocketServer(server);
  setIo(sockets.io);

  await ensureDefaultServer().catch((err) => console.error('[boot] could not prepare servers', err));

  server.listen(config.PORT, '0.0.0.0', () => {
    console.log(`[api] CITY LIFE RP ONLINE listening on http://localhost:${config.PORT}`);
    console.log(`[api] environment: ${config.NODE_ENV}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[api] ${signal} received, shutting down`);
    sockets.stop();
    server.close();
    await prisma.$disconnect().catch(() => undefined);
    setTimeout(() => process.exit(0), 300);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => console.error('[api] unhandled rejection', reason));
}

void main().catch((err) => {
  console.error('[api] fatal', err);
  process.exit(1);
});
