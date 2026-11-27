import { PrismaClient } from '@prisma/client';
import { config } from '../config';

declare global {
  // eslint-disable-next-line no-var
  var __citylifePrisma: PrismaClient | undefined;
}

export const prisma =
  global.__citylifePrisma ??
  new PrismaClient({
    datasources: { db: { url: config.DATABASE_URL } },
    log: config.isDevelopment ? ['warn', 'error'] : ['error'],
  });

if (!config.isProduction) global.__citylifePrisma = prisma;

/** Cached game settings row (id = 1). Admin writes invalidate the cache. */
let settingsCache: Awaited<ReturnType<typeof prisma.gameSettings.findUnique>> | null = null;

export async function getSettings() {
  if (settingsCache) return settingsCache;
  let row = await prisma.gameSettings.findUnique({ where: { id: 1 } });
  if (!row) {
    row = await prisma.gameSettings.create({
      data: {
        id: 1,
        maxPlayersDefault: config.DEFAULT_MAX_PLAYERS,
        startingCash: config.STARTING_CASH,
        startingBank: config.STARTING_BANK,
      },
    });
  }
  settingsCache = row;
  return row;
}

export function invalidateSettingsCache() {
  settingsCache = null;
}

export async function logServerEvent(serverId: string | null, level: string, message: string, data?: unknown) {
  await prisma.serverEvent
    .create({ data: { serverId, level, message, data: data === undefined ? undefined : (data as never) } })
    .catch(() => undefined);
}
