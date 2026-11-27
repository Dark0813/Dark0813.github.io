import type { Server as SocketServer } from 'socket.io';

/**
 * Small runtime container so route modules can reach the live Socket.IO server
 * without importing the bootstrap module (which would create a cycle).
 */
let ioInstance: SocketServer | null = null;

export function setIo(io: SocketServer) {
  ioInstance = io;
}

export function getIo(): SocketServer {
  if (!ioInstance) throw new Error('Socket.IO server is not initialised');
  return ioInstance;
}

export const runtime = {
  get io() {
    return getIo();
  },
};
