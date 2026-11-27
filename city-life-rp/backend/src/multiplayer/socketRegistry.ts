import type { Server as SocketServer } from 'socket.io';

let ioRef: SocketServer | null = null;
const characterSockets = new Map<string, Set<string>>();

export function bindIo(io: SocketServer) {
  ioRef = io;
}

export function registerSocket(characterId: string, socketId: string) {
  const set = characterSockets.get(characterId) ?? new Set<string>();
  set.add(socketId);
  characterSockets.set(characterId, set);
}

export function unregisterSocket(characterId: string, socketId: string) {
  const set = characterSockets.get(characterId);
  if (!set) return;
  set.delete(socketId);
  if (set.size === 0) characterSockets.delete(characterId);
}

export function deliverMessage(characterId: string, payload: { id: string; fromName: string; body: string; at: number }) {
  const sockets = characterSockets.get(characterId);
  if (!sockets || !ioRef) return false;
  for (const socketId of sockets) ioRef.to(socketId).emit('phone:message', payload);
  return true;
}

export function deliverCall(characterId: string, payload: { fromName: string; fromCharacterId: string; accepted: boolean }) {
  const sockets = characterSockets.get(characterId);
  if (!sockets || !ioRef) return false;
  for (const socketId of sockets) ioRef.to(socketId).emit('phone:call', payload);
  return true;
}

export function forceLogoutUser(userId: string, reason: string) {
  if (!ioRef) return;
  ioRef.emit('forceLogout', { userId, reason });
}

export function kickCharacter(characterId: string, reason: string) {
  const sockets = characterSockets.get(characterId);
  if (!sockets || !ioRef) return;
  for (const socketId of sockets) {
    ioRef.to(socketId).emit('kicked', { reason });
    const socket = ioRef.sockets.sockets.get(socketId);
    socket?.disconnect(true);
  }
}

export function isCharacterConnected(characterId: string): boolean {
  return (characterSockets.get(characterId)?.size ?? 0) > 0;
}
