import type { Appearance, PlayerNetState, ServerStatus, UserRole, VehicleNetState } from '@city/shared';
import {
  MAX_GROUND_SPEED,
  MAX_VEHICLE_SPEED,
  POSITION_TOLERANCE,
  RUN_SPEED,
  SNAPSHOT_INTERVAL_MS,
} from '@city/shared';
import type { Server as SocketServer } from 'socket.io';
import { prisma, logServerEvent } from '../database/client';
import { addPlaytime, savePosition } from '../players/service';
import { getCityLayout } from '@city/shared';

export interface RoomPlayer {
  socketId: string;
  userId: string;
  role: UserRole;
  characterId: string;
  name: string;
  appearance: Appearance;
  jobKey: string | null;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animation: PlayerNetState['animation'];
  vehicleId: string | null;
  joinedAt: number;
  lastMoveAt: number;
  lastPersistAt: number;
  lastPosition: { x: number; z: number };
  distanceWalked: number;
  distanceDriven: number;
  violations: number;
  lastChatAt: number;
  eventCount: number;
  eventWindowStart: number;
}

export interface RoomVehicle {
  id: string;
  modelKey: string;
  color: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  speed: number;
  driverCharacterId: string | null;
  lights: boolean;
  brake: boolean;
  indicator: VehicleNetState['indicator'];
  topSpeed: number;
  lastUpdateAt: number;
  lastPersistAt: number;
}

export interface Room {
  id: string;
  name: string;
  maxPlayers: number;
  status: ServerStatus;
  motd: string | null;
  players: Map<string, RoomPlayer>;
  vehicles: Map<string, RoomVehicle>;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const socketToRoom = new Map<string, string>();

const WORLD_LIMIT = getCityLayout().halfExtent + 40;

export async function loadRooms() {
  const servers = await prisma.gameServer.findMany();
  for (const server of servers) {
    if (!rooms.has(server.id)) {
      rooms.set(server.id, {
        id: server.id,
        name: server.name,
        maxPlayers: server.maxPlayers,
        status: server.status,
        motd: server.motd,
        players: new Map(),
        vehicles: new Map(),
        createdAt: Date.now(),
      });
    }
  }
  return rooms;
}

export function getRoom(serverId: string): Room | undefined {
  return rooms.get(serverId);
}

export function listRoomCounts() {
  return [...rooms.values()].map((room) => ({
    id: room.id,
    name: room.name,
    players: room.players.size,
    maxPlayers: room.maxPlayers,
    status: room.status,
    motd: room.motd,
  }));
}

export function onlinePlayers() {
  const seen = new Map<string, { characterId: string; name: string; serverId: string; serverName: string }>();
  for (const room of rooms.values()) {
    for (const player of room.players.values()) {
      seen.set(player.characterId, {
        characterId: player.characterId,
        name: player.name,
        serverId: room.id,
        serverName: room.name,
      });
    }
  }
  return [...seen.values()];
}

export function isOnline(characterId: string) {
  for (const room of rooms.values()) {
    for (const player of room.players.values()) if (player.characterId === characterId) return true;
  }
  return false;
}

export function isSocketInRoom(socketId: string) {
  return socketToRoom.has(socketId);
}

export function getRoomPlayer(socketId: string) {
  const roomId = socketToRoom.get(socketId);
  if (!roomId) return null;
  const room = rooms.get(roomId);
  if (!room) return null;
  const player = room.players.get(socketId);
  return player ? { room, player } : null;
}

export interface JoinInput {
  socketId: string;
  userId: string;
  role: UserRole;
  characterId: string;
  name: string;
  appearance: Appearance;
  jobKey: string | null;
  x: number;
  y: number;
  z: number;
  rotationY: number;
}

export async function joinRoom(serverId: string, input: JoinInput) {
  const room = rooms.get(serverId);
  if (!room) throw new Error('Server not found');
  if (room.status === 'OFFLINE') throw new Error('That server is offline');
  if (room.status === 'MAINTENANCE' && input.role === 'PLAYER') throw new Error('That server is under maintenance');
  if (room.players.size >= room.maxPlayers) throw new Error('Server is full');

  // one session per character: drop any previous socket for this character
  for (const [socketId, player] of room.players) {
    if (player.characterId === input.characterId && socketId !== input.socketId) {
      room.players.delete(socketId);
      socketToRoom.delete(socketId);
    }
  }

  const now = Date.now();
  const player: RoomPlayer = {
    ...input,
    animation: 'idle',
    vehicleId: null,
    joinedAt: now,
    lastMoveAt: now,
    lastPersistAt: now,
    lastPosition: { x: input.x, z: input.z },
    distanceWalked: 0,
    distanceDriven: 0,
    violations: 0,
    lastChatAt: 0,
    eventCount: 0,
    eventWindowStart: now,
  };
  room.players.set(input.socketId, player);
  socketToRoom.set(input.socketId, serverId);

  await prisma.character
    .update({ where: { id: input.characterId }, data: { lastServerId: serverId } })
    .catch(() => undefined);

  // load this player's owned vehicles into the room
  const owned = await prisma.vehicle.findMany({
    where: { ownerId: input.characterId },
    include: { model: true },
  });
  for (const vehicle of owned) {
    room.vehicles.set(vehicle.id, {
      id: vehicle.id,
      modelKey: vehicle.modelKey,
      color: vehicle.color,
      x: vehicle.positionX,
      y: 0,
      z: vehicle.positionZ,
      rotationY: vehicle.rotationY,
      speed: 0,
      driverCharacterId: null,
      lights: false,
      brake: false,
      indicator: 'none',
      topSpeed: vehicle.model.topSpeed,
      lastUpdateAt: now,
      lastPersistAt: now,
    });
  }

  return room;
}

export async function leaveRoom(socketId: string) {
  const roomId = socketToRoom.get(socketId);
  if (!roomId) return null;
  const room = rooms.get(roomId);
  socketToRoom.delete(socketId);
  const player = room?.players.get(socketId);
  if (!room || !player) return null;
  room.players.delete(socketId);
  if (player.vehicleId) {
    const vehicle = room.vehicles.get(player.vehicleId);
    if (vehicle) vehicle.driverCharacterId = null;
  }
  await savePosition(player.characterId, player.x, player.y, player.z, player.rotationY);
  const account = await prisma.character.findUnique({ where: { id: player.characterId }, select: { accountId: true } });
  if (account) {
    const seconds = (Date.now() - player.joinedAt) / 1000;
    await addPlaytime(player.characterId, account.accountId, seconds, player.distanceWalked, player.distanceDriven);
  }
  await prisma.character.update({ where: { id: player.characterId }, data: { lastServerId: null } }).catch(() => undefined);
  return { room, player };
}

export function roomSnapshot(room: Room) {
  const players: PlayerNetState[] = [...room.players.values()].map((p) => ({
    id: p.socketId,
    characterId: p.characterId,
    name: p.name,
    x: p.x,
    y: p.y,
    z: p.z,
    rotationY: p.rotationY,
    animation: p.animation,
    vehicleId: p.vehicleId,
    appearance: p.appearance,
    role: p.role,
  }));
  const vehicles: VehicleNetState[] = [...room.vehicles.values()].map((v) => ({
    id: v.id,
    modelKey: v.modelKey,
    color: v.color,
    x: v.x,
    y: v.y,
    z: v.z,
    rotationY: v.rotationY,
    speed: v.speed,
    driverId: v.driverCharacterId,
    lights: v.lights,
    brake: v.brake,
    indicator: v.indicator,
  }));
  return { t: Date.now(), tick: Math.floor(Date.now() / SNAPSHOT_INTERVAL_MS), players, vehicles };
}

function clampToWorld(value: number) {
  return Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, value));
}

/** Server-authoritative movement check. Returns true when the update was applied. */
export function movePlayer(socketId: string, input: { x: number; y: number; z: number; rotationY: number; animation: PlayerNetState['animation']; vehicleId: string | null }) {
  const found = getRoomPlayer(socketId);
  if (!found) return { ok: false, reason: 'not-in-room' as const };
  const { room, player } = found;

  if (![input.x, input.y, input.z, input.rotationY].every(Number.isFinite)) {
    return { ok: false, reason: 'invalid' as const };
  }

  const now = Date.now();
  const dt = Math.max(0.016, (now - player.lastMoveAt) / 1000);
  player.lastMoveAt = now;

  if (input.vehicleId) {
    const vehicle = room.vehicles.get(input.vehicleId);
    if (!vehicle || vehicle.driverCharacterId !== player.characterId) {
      // rogue vehicle claim - ignore the vehicle binding
      input.vehicleId = null;
    }
  }

  const maxDistance = (input.vehicleId ? MAX_VEHICLE_SPEED : MAX_GROUND_SPEED) * dt + POSITION_TOLERANCE;
  const dx = input.x - player.x;
  const dz = input.z - player.z;
  const distance = Math.hypot(dx, dz);

  let targetX = clampToWorld(input.x);
  let targetZ = clampToWorld(input.z);
  let violated = false;

  if (distance > maxDistance) {
    violated = true;
    const ratio = maxDistance / distance;
    targetX = player.x + dx * ratio;
    targetZ = player.z + dz * ratio;
    player.violations += 1;
  }

  const actual = Math.hypot(targetX - player.x, targetZ - player.z);
  if (input.vehicleId) player.distanceDriven += actual;
  else player.distanceWalked += actual;

  player.x = targetX;
  player.y = input.vehicleId ? 0.8 : Math.max(0, Math.min(8, input.y));
  player.z = targetZ;
  player.rotationY = input.rotationY;
  player.animation = input.animation;
  player.vehicleId = input.vehicleId;

  // throttle database writes (once every 10s per player)
  if (now - player.lastPersistAt > 10_000) {
    player.lastPersistAt = now;
    void savePosition(player.characterId, player.x, player.y, player.z, player.rotationY);
  }

  return { ok: !violated, reason: violated ? ('speed' as const) : undefined, violations: player.violations };
}

export function enterVehicle(socketId: string, vehicleId: string) {
  const found = getRoomPlayer(socketId);
  if (!found) return { ok: false, message: 'You are not in a server' };
  const { room, player } = found;
  const vehicle = room.vehicles.get(vehicleId);
  if (!vehicle) return { ok: false, message: 'Vehicle not available here' };
  if (vehicle.driverCharacterId && vehicle.driverCharacterId !== player.characterId) {
    return { ok: false, message: 'Someone else is driving that vehicle' };
  }
  const distance = Math.hypot(player.x - vehicle.x, player.z - vehicle.z);
  if (distance > 12) return { ok: false, message: 'Get closer to the vehicle' };

  for (const other of room.players.values()) {
    if (other.vehicleId === vehicleId && other.characterId !== player.characterId) {
      other.vehicleId = null;
    }
  }

  vehicle.driverCharacterId = player.characterId;
  vehicle.lastUpdateAt = Date.now();
  player.vehicleId = vehicleId;
  player.x = vehicle.x;
  player.z = vehicle.z;
  return { ok: true, vehicle };
}

export function exitVehicle(socketId: string) {
  const found = getRoomPlayer(socketId);
  if (!found) return { ok: false };
  const { room, player } = found;
  if (!player.vehicleId) return { ok: false, message: 'You are not in a vehicle' };
  const vehicle = room.vehicles.get(player.vehicleId);
  if (vehicle) {
    vehicle.driverCharacterId = null;
    vehicle.speed = 0;
    vehicle.brake = false;
    vehicle.indicator = 'none';
    // step out to the driver's left
    const side = vehicle.rotationY + Math.PI / 2;
    player.x = clampToWorld(vehicle.x + Math.cos(side) * 2.2);
    player.z = clampToWorld(vehicle.z + Math.sin(side) * 2.2);
    player.y = 0;
    void prisma.vehicle
      .update({
        where: { id: vehicle.id },
        data: { positionX: vehicle.x, positionZ: vehicle.z, rotationY: vehicle.rotationY },
      })
      .catch(() => undefined);
  }
  player.vehicleId = null;
  player.animation = 'idle';
  return { ok: true, position: { x: player.x, y: player.y, z: player.z, rotationY: player.rotationY } };
}

export function updateVehicle(
  socketId: string,
  input: { id: string; x: number; z: number; rotationY: number; speed: number; lights: boolean; brake: boolean; indicator: VehicleNetState['indicator'] },
) {
  const found = getRoomPlayer(socketId);
  if (!found) return { ok: false };
  const { room, player } = found;
  const vehicle = room.vehicles.get(input.id);
  if (!vehicle || vehicle.driverCharacterId !== player.characterId) return { ok: false, reason: 'not-driver' };
  if (![input.x, input.z, input.rotationY, input.speed].every(Number.isFinite)) return { ok: false, reason: 'invalid' };

  const now = Date.now();
  const dt = Math.max(0.016, (now - vehicle.lastUpdateAt) / 1000);
  vehicle.lastUpdateAt = now;
  const maxDistance = MAX_VEHICLE_SPEED * dt + POSITION_TOLERANCE;
  const distance = Math.hypot(input.x - vehicle.x, input.z - vehicle.z);

  if (distance > maxDistance) {
    player.violations += 1;
    const ratio = maxDistance / distance;
    vehicle.x += (input.x - vehicle.x) * ratio;
    vehicle.z += (input.z - vehicle.z) * ratio;
  } else {
    vehicle.x = clampToWorld(input.x);
    vehicle.z = clampToWorld(input.z);
  }
  vehicle.rotationY = input.rotationY;
  vehicle.speed = Math.max(-12, Math.min(vehicle.topSpeed + 12, input.speed));
  vehicle.lights = Boolean(input.lights);
  vehicle.brake = Boolean(input.brake);
  vehicle.indicator = input.indicator;

  player.x = vehicle.x;
  player.z = vehicle.z;
  player.rotationY = vehicle.rotationY;
  player.animation = Math.abs(vehicle.speed) > 0.5 ? 'walk' : 'idle';

  if (now - vehicle.lastPersistAt > 8000) {
    vehicle.lastPersistAt = now;
    void prisma.vehicle
      .update({ where: { id: vehicle.id }, data: { positionX: vehicle.x, positionZ: vehicle.z, rotationY: vehicle.rotationY } })
      .catch(() => undefined);
  }
  return { ok: true };
}

export function playersNear(socketId: string, range: number) {
  const found = getRoomPlayer(socketId);
  if (!found) return [];
  return [...found.room.players.values()].filter(
    (p) => p.characterId !== found.player.characterId && Math.hypot(p.x - found.player.x, p.z - found.player.z) <= range,
  );
}

export function broadcastSystem(serverId: string, io: SocketServer, message: string) {
  const room = rooms.get(serverId);
  if (!room) return 0;
  io.to(serverId).emit('system', { body: message, at: Date.now() });
  void logServerEvent(serverId, 'INFO', `[broadcast] ${message}`);
  return room.players.size;
}

export function broadcastAll(io: SocketServer, message: string) {
  for (const room of rooms.values()) {
    io.to(room.id).emit('system', { body: message, at: Date.now() });
  }
}

export async function updateRoomSettings(serverId: string, data: { maxPlayers?: number; status?: ServerStatus; motd?: string | null }) {
  const room = rooms.get(serverId);
  if (!room) throw new Error('Server not found');
  if (data.maxPlayers !== undefined) room.maxPlayers = data.maxPlayers;
  if (data.status !== undefined) room.status = data.status;
  if (data.motd !== undefined) room.motd = data.motd;
  await prisma.gameServer.update({
    where: { id: serverId },
    data: {
      maxPlayers: data.maxPlayers,
      status: data.status,
      motd: data.motd,
    },
  });
  return room;
}

export function disconnectRoom(serverId: string, io: SocketServer, reason: string) {
  const room = rooms.get(serverId);
  if (!room) return 0;
  const count = room.players.size;
  io.to(serverId).emit('kicked', { reason });
  const sockets = io.sockets.adapter.rooms.get(serverId);
  if (sockets) {
    for (const socketId of [...sockets]) {
      io.sockets.sockets.get(socketId)?.disconnect(true);
    }
  }
  void logServerEvent(serverId, 'WARN', `[admin] room restarted: ${reason}`);
  return count;
}

export function getOnlineCount() {
  let total = 0;
  for (const room of rooms.values()) total += room.players.size;
  return total;
}

export async function tickRooms(io: SocketServer) {
  for (const room of rooms.values()) {
    if (room.players.size === 0) continue;
    // idle vehicles decay their speed so a dropped driver does not slide forever
    for (const vehicle of room.vehicles.values()) {
      if (!vehicle.driverCharacterId && vehicle.speed !== 0) vehicle.speed = 0;
    }
    io.to(room.id).emit('snapshot', roomSnapshot(room));
  }
}

export function startRoomLoop(io: SocketServer) {
  const interval = setInterval(() => {
    void tickRooms(io);
  }, SNAPSHOT_INTERVAL_MS);
  return () => clearInterval(interval);
}

export function validateReportedSpeed(speed: number, topSpeed: number) {
  return Math.abs(speed) <= topSpeed + 12;
}

export { RUN_SPEED };
