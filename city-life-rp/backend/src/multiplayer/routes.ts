import { Router } from 'express';
import { z } from 'zod';
import { getCityLayout } from '@city/shared';
import { prisma, getSettings } from '../database/client';
import { asyncHandler, badRequest, conflict, forbidden, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { sensitiveLimiter } from '../security/rateLimit';
import { getRoom, joinRoom, listRoomCounts, loadRooms } from '../multiplayer/roomManager';
import { normaliseAppearance } from '../players/service';
import type { Appearance } from '@city/shared';

export const serversRouter = Router();

serversRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    await loadRooms();
    const dbServers = await prisma.gameServer.findMany({ where: { isPublic: true }, orderBy: { createdAt: 'asc' } });
    const live = new Map(listRoomCounts().map((r) => [r.id, r]));
    res.json(
      dbServers.map((server) => {
        const room = live.get(server.id);
        return {
          id: server.id,
          name: server.name,
          region: server.region,
          description: server.description,
          maxPlayers: room?.maxPlayers ?? server.maxPlayers,
          players: room?.players ?? 0,
          status: room?.status ?? server.status,
          motd: server.motd,
        };
      }),
    );
  }),
);

serversRouter.use(authenticate);

serversRouter.post(
  '/:id/join',
  asyncHandler(async (req, res) => {
    await loadRooms();
    const room = getRoom(req.params.id);
    if (!room) throw notFound('Server not found');
    if (room.status === 'OFFLINE') throw forbidden('That server is offline');
    if (room.status === 'MAINTENANCE' && req.auth!.role === 'PLAYER') throw forbidden('That server is under maintenance');
    if (room.players.size >= room.maxPlayers) throw conflict('That server is full');

    const account = await prisma.account.findUnique({
      where: { userId: req.auth!.userId },
      include: { character: { include: { jobAssignment: true } } },
    });
    if (!account?.character) throw badRequest('Create a character first');

    const spawn = getCityLayout().spawnPoints[0] ?? { x: 0, z: 0, rotationY: 0 };
    res.json({
      server: {
        id: room.id,
        name: room.name,
        region: 'EU',
        description: '',
        maxPlayers: room.maxPlayers,
        players: room.players.size,
        status: room.status,
        motd: room.motd,
      },
      spawn,
      playerId: account.character.id,
    });
  }),
);

serversRouter.post(
  '/',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(3).max(40),
        region: z.enum(['EU', 'NA', 'ASIA']).default('EU'),
        description: z.string().trim().max(200).default(''),
        maxPlayers: z.number().int().min(2).max(120).default(30),
        isPublic: z.boolean().default(false),
      })
      .parse(req.body);

    const settings = await getSettings();
    const isStaff = req.auth!.role !== 'PLAYER';
    if (input.isPublic && !isStaff) throw forbidden('Only staff can publish public servers');

    const existing = await prisma.gameServer.findUnique({ where: { name: input.name } });
    if (existing) throw conflict('A server with that name already exists');

    const created = await prisma.gameServer.create({
      data: {
        name: input.name,
        region: input.region,
        description: input.description,
        maxPlayers: Math.min(input.maxPlayers, isStaff ? 120 : settings.maxPlayersDefault),
        isPublic: input.isPublic,
        createdByUserId: req.auth!.userId,
      },
    });
    await loadRooms();
    res.status(201).json({ id: created.id, name: created.name, maxPlayers: created.maxPlayers, status: created.status });
  }),
);

/** Used by the client to place its avatar before the first join. */
serversRouter.post(
  '/:id/spawn',
  asyncHandler(async (req, res) => {
    const account = await prisma.account.findUnique({ where: { userId: req.auth!.userId }, include: { character: true } });
    if (!account?.character) throw badRequest('Create a character first');
    const spawn = getCityLayout().spawnPoints[Math.floor(Math.random() * getCityLayout().spawnPoints.length)];
    await prisma.character.update({
      where: { id: account.character.id },
      data: { positionX: spawn.x, positionY: 0, positionZ: spawn.z, rotationY: spawn.rotationY },
    });
    res.json(spawn);
  }),
);

/** Server-side warm-up of a room entry used by integration tests. */
serversRouter.get(
  '/:id/room',
  asyncHandler(async (req, res) => {
    const room = getRoom(req.params.id);
    if (!room) throw notFound('Server not found');
    res.json({
      id: room.id,
      players: [...room.players.values()].map((p) => ({ name: p.name, characterId: p.characterId })),
      vehicles: [...room.vehicles.values()].map((v) => ({ id: v.id, modelKey: v.modelKey, driver: v.driverCharacterId })),
    });
  }),
);

export async function ensureDefaultServer() {
  await loadRooms();
  const count = await prisma.gameServer.count();
  if (count === 0) {
    const settings = await getSettings();
    await prisma.gameServer.create({
      data: {
        name: 'Downtown 01',
        region: 'EU',
        description: 'The flagship 24/7 roleplay server.',
        maxPlayers: settings.maxPlayersDefault,
        motd: 'Welcome to CITY LIFE RP ONLINE. Type /help in chat for commands.',
      },
    });
    await loadRooms();
  }
}

export async function joinRoomForTest(serverId: string, input: {
  socketId: string;
  userId: string;
  role: 'PLAYER';
  characterId: string;
  name: string;
  jobKey: string | null;
  appearance: Appearance;
}) {
  return joinRoom(serverId, { ...input, x: 0, y: 0, z: 0, rotationY: 0 });
}

export { normaliseAppearance };
