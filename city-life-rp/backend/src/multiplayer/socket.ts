import type { Server as HttpServer } from 'node:http';
import { Server as SocketServer, type Socket } from 'socket.io';
import { z } from 'zod';
import type { Appearance, UserRole } from '@city/shared';
import { CHAT_LOCAL_RANGE, CHAT_MAX_LENGTH } from '@city/shared';
import { config } from '../config';
import { prisma } from '../database/client';
import { verifyAccessToken } from '../security/tokens';
import { normaliseAppearance } from '../players/service';
import {
  enterVehicle,
  exitVehicle,
  getRoom,
  getRoomPlayer,
  isSocketInRoom,
  joinRoom,
  leaveRoom,
  listRoomCounts,
  movePlayer,
  playersNear,
  roomSnapshot,
  updateVehicle,
  startRoomLoop,
} from './roomManager';
import { chatHistory, checkChatRate, persistChat, sanitiseChatBody, systemEntry } from '../chat/service';
import { bindIo, deliverMessage, registerSocket, unregisterSocket, isCharacterConnected } from './socketRegistry';

interface SocketAuth {
  userId: string;
  role: UserRole;
  characterId: string;
  name: string;
  appearance: Appearance;
  jobKey: string | null;
  position: { x: number; y: number; z: number; rotationY: number };
  status: string;
}

const moveSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  rotationY: z.number().finite(),
  animation: z.enum(['idle', 'walk', 'run', 'jump', 'sit']),
  vehicleId: z.string().uuid().nullable(),
});

const vehicleUpdateSchema = z.object({
  id: z.string().uuid(),
  x: z.number().finite(),
  z: z.number().finite(),
  rotationY: z.number().finite(),
  speed: z.number().finite().min(-60).max(120),
  lights: z.boolean(),
  brake: z.boolean(),
  indicator: z.enum(['none', 'left', 'right', 'hazard']),
});

const chatSchema = z.object({
  channel: z.enum(['GLOBAL', 'LOCAL', 'WHISPER', 'JOB']),
  body: z.string().min(1).max(CHAT_MAX_LENGTH),
  targetCharacterId: z.string().uuid().optional(),
});

export function createSocketServer(httpServer: HttpServer) {
  const io = new SocketServer(httpServer, {
    cors: { origin: config.corsOrigins, credentials: true },
    pingInterval: 20_000,
    pingTimeout: 25_000,
    maxHttpBufferSize: 64 * 1024,
  });
  bindIo(io);

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth?.token ?? '') as string;
      if (!token) return next(new Error('AUTH_REQUIRED'));
      const payload = verifyAccessToken(token);

      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true, status: true, banExpiresAt: true, account: { include: { character: { include: { jobAssignment: true } } } } },
      });
      if (!user) return next(new Error('AUTH_REQUIRED'));
      if (user.status === 'BANNED') return next(new Error('ACCOUNT_BANNED'));
      if (user.status === 'SUSPENDED' && (!user.banExpiresAt || user.banExpiresAt.getTime() > Date.now())) {
        return next(new Error('ACCOUNT_SUSPENDED'));
      }
      const character = user.account?.character;
      if (!character) return next(new Error('NO_CHARACTER'));

      const data: SocketAuth = {
        userId: user.id,
        role: user.role as UserRole,
        characterId: character.id,
        name: character.name,
        appearance: normaliseAppearance(character.appearance as Partial<Appearance>),
        jobKey: character.jobAssignment?.jobId ?? null,
        position: {
          x: character.positionX,
          y: character.positionY,
          z: character.positionZ,
          rotationY: character.rotationY,
        },
        status: 'OK',
      };
      (socket.data as { auth: SocketAuth }).auth = data;
      next();
    } catch {
      next(new Error('AUTH_INVALID'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const auth = (socket.data as { auth: SocketAuth }).auth;
    registerSocket(auth.characterId, socket.id);
    let currentServerId: string | null = null;
    let chatWindowStart = Date.now();
    let chatCount = 0;

    socket.emit('ready', { characterId: auth.characterId, name: auth.name, servers: listRoomCounts() });

    socket.on('join', async (raw: unknown, ack?: (result: unknown) => void) => {
      try {
        const { serverId } = z.object({ serverId: z.string().uuid() }).parse(raw);
        if (isSocketInRoom(socket.id)) {
          const existing = getRoomPlayer(socket.id);
          if (existing?.room.id === serverId) {
            ack?.({ ok: true, already: true });
            return;
          }
          await leaveRoom(socket.id);
          socket.leave(currentServerId ?? '');
        }
        const room = await joinRoom(serverId, {
          socketId: socket.id,
          userId: auth.userId,
          role: auth.role,
          characterId: auth.characterId,
          name: auth.name,
          appearance: auth.appearance,
          jobKey: auth.jobKey,
          x: auth.position.x,
          y: auth.position.y,
          z: auth.position.z,
          rotationY: auth.position.rotationY,
        });
        currentServerId = serverId;
        socket.join(serverId);

        const history = await chatHistory(serverId, 40);
        const announcements = await prisma.announcement.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' }, take: 5 });

        ack?.({
          ok: true,
          serverId,
          snapshot: roomSnapshot(room),
          chat: history,
          announcements: announcements.map((a) => ({ id: a.id, title: a.title, body: a.body, level: a.level, createdAt: a.createdAt.toISOString() })),
          you: { characterId: auth.characterId, name: auth.name, appearance: auth.appearance, role: auth.role, position: auth.position },
          motd: room.motd,
          maxPlayers: room.maxPlayers,
        });

        socket.to(serverId).emit('playerJoined', { characterId: auth.characterId, name: auth.name, at: Date.now() });
        const entry = systemEntry(`${auth.name} entered the city`);
        socket.to(serverId).emit('chat', entry);
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Join failed' });
      }
    });

    socket.on('move', (raw: unknown) => {
      const parsed = moveSchema.safeParse(raw);
      if (!parsed.success) return;
      const result = movePlayer(socket.id, parsed.data);
      if (result.violations && result.violations >= 12) {
        socket.emit('kicked', { reason: 'Unusual movement detected. Please reconnect.' });
        socket.disconnect(true);
      }
    });

    socket.on('vehicle:enter', (raw: unknown, ack?: (v: unknown) => void) => {
      const parsed = z.object({ vehicleId: z.string().uuid() }).safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, message: 'Invalid request' });
      const result = enterVehicle(socket.id, parsed.data.vehicleId);
      ack?.(result);
    });

    socket.on('vehicle:exit', (_raw: unknown, ack?: (v: unknown) => void) => {
      ack?.(exitVehicle(socket.id));
    });

    socket.on('vehicle:update', (raw: unknown) => {
      const parsed = vehicleUpdateSchema.safeParse(raw);
      if (!parsed.success) return;
      updateVehicle(socket.id, parsed.data);
    });

    socket.on('chat', async (raw: unknown, ack?: (v: unknown) => void) => {
      const parsed = chatSchema.safeParse(raw);
      if (!parsed.success) return ack?.({ ok: false, error: 'Invalid message' });
      const now = Date.now();
      if (now - chatWindowStart > 3000) {
        chatWindowStart = now;
        chatCount = 0;
      }
      chatCount += 1;
      if (chatCount > 8) return ack?.({ ok: false, error: 'You are sending messages too fast' });
      if (!checkChatRate(auth.characterId)) return ack?.({ ok: false, error: 'Slow down a little' });

      const body = sanitiseChatBody(parsed.data.body);
      if (!body) return ack?.({ ok: false, error: 'Empty message' });
      const found = getRoomPlayer(socket.id);
      if (!found) return ack?.({ ok: false, error: 'Join a server first' });
      const { room } = found;

      const entry = {
        id: `${auth.characterId}-${now}`,
        channel: parsed.data.channel,
        name: auth.name,
        characterId: auth.characterId,
        body,
        at: now,
      } as const;

      try {
        await persistChat({ serverId: room.id, characterId: auth.characterId, name: auth.name, channel: parsed.data.channel, body });
      } catch {
        // chat persistence is best-effort; the live message still goes out
      }

      if (parsed.data.channel === 'WHISPER') {
        const target = parsed.data.targetCharacterId;
        if (!target) return ack?.({ ok: false, error: 'Pick someone to whisper' });
        const targetPlayer = [...room.players.values()].find((p) => p.characterId === target);
        if (!targetPlayer) return ack?.({ ok: false, error: 'That player is not in this server' });
        io.to(targetPlayer.socketId).emit('chat', entry);
        socket.emit('chat', entry);
        return ack?.({ ok: true });
      }

      if (parsed.data.channel === 'LOCAL') {
        const near = playersNear(socket.id, CHAT_LOCAL_RANGE);
        const ids = new Set(near.map((p) => p.socketId));
        ids.add(socket.id);
        for (const id of ids) io.to(id).emit('chat', entry);
        return ack?.({ ok: true });
      }

      if (parsed.data.channel === 'JOB') {
        for (const player of room.players.values()) {
          if (player.jobKey && player.jobKey === found.player.jobKey) io.to(player.socketId).emit('chat', entry);
        }
        socket.emit('chat', entry);
        return ack?.({ ok: true });
      }

      io.to(room.id).emit('chat', entry);
      ack?.({ ok: true });
    });

    socket.on('ping:client', (t: number, ack?: (v: unknown) => void) => {
      ack?.({ t, serverTime: Date.now() });
    });

    socket.on('server:list', (ack?: (v: unknown) => void) => {
      ack?.(listRoomCounts());
    });

    socket.on('leave', async () => {
      await leaveRoom(socket.id);
      if (currentServerId) socket.leave(currentServerId);
      currentServerId = null;
    });

    socket.on('disconnect', async () => {
      unregisterSocket(auth.characterId, socket.id);
      const left = await leaveRoom(socket.id);
      if (left && !isCharacterConnected(auth.characterId)) {
        io.to(left.room.id).emit('playerLeft', { characterId: left.player.characterId, name: left.player.name });
        io.to(left.room.id).emit('chat', systemEntry(`${left.player.name} left the city`));
      }
    });
  });

  const stopLoop = startRoomLoop(io);
  const cleanup = setInterval(() => {
    void prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => undefined);
  }, 3600_000);

  return {
    io,
    stop: () => {
      stopLoop();
      clearInterval(cleanup);
      io.close();
    },
  };
}

export { deliverMessage, getRoom };
