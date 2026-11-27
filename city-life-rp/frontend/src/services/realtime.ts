/** Socket.IO transport plus a mutable snapshot buffer that the render loop reads. */
import { io, type Socket } from 'socket.io-client';
import type { AnnouncementDto, ChatEntry, ChatChannel, PlayerNetState, VehicleNetState } from '@city/shared';
import { useGame } from '../stores/gameStore';

export interface NetBuffer {
  players: PlayerNetState[];
  vehicles: VehicleNetState[];
  selfCharacterId: string;
  at: number;
  ping: number;
}

export const netState: NetBuffer = {
  players: [],
  vehicles: [],
  selfCharacterId: '',
  at: 0,
  ping: 0,
};

export interface JoinResult {
  ok: boolean;
  error?: string;
  serverId?: string;
  snapshot?: { t: number; players: PlayerNetState[]; vehicles: VehicleNetState[] };
  chat?: ChatEntry[];
  announcements?: AnnouncementDto[];
  you?: { characterId: string; name: string; position: { x: number; y: number; z: number; rotationY: number } };
  motd?: string | null;
  maxPlayers?: number;
}

type Handler<T> = (payload: T) => void;

class Realtime {
  private socket: Socket | null = null;
  private pingTimer: number | null = null;

  connect(token: string): Promise<void> {
    this.disconnect();
    return new Promise((resolve, reject) => {
      const socket = io('/', {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 1200,
      });
      this.socket = socket;

      const timer = window.setTimeout(() => reject(new Error('Connection timed out')), 10_000);
      socket.once('ready', () => {
        window.clearTimeout(timer);
        socket.on('snapshot', (snap: { players: PlayerNetState[]; vehicles: VehicleNetState[]; t: number }) => {
          netState.players = snap.players;
          netState.vehicles = snap.vehicles;
          netState.at = snap.t;
          useGame.getState().setPlayerCount(snap.players.length);
        });
        socket.on('chat', (entry: ChatEntry) => useGame.getState().pushChat(entry));
        socket.on('system', (payload: { body: string }) => {
          useGame.getState().pushChat({ id: `sys-${Date.now()}`, channel: 'SYSTEM', name: 'CITY', body: payload.body, at: Date.now() });
        });
        socket.on('playerJoined', (payload: { name: string }) => useGame.getState().toast(`${payload.name} joined the city`));
        socket.on('playerLeft', (payload: { name: string }) => useGame.getState().toast(`${payload.name} left the city`));
        socket.on('kicked', (payload: { reason: string }) => {
          useGame.getState().toast(payload.reason, 'error');
          useGame.getState().setConnect('error', payload.reason);
          useGame.getState().setServer(null);
        });
        socket.on('forceLogout', () => {
          useGame.getState().toast('Signed out by an administrator', 'error');
          useGame.getState().setConnect('error', 'Signed out by an administrator');
          useGame.getState().setServer(null);
        });
        socket.on('phone:message', (payload: { fromName: string; body: string }) => {
          useGame.getState().toast(`SMS from ${payload.fromName}: ${payload.body.slice(0, 60)}`);
        });
        socket.on('connect_error', (err) => {
          useGame.getState().setConnect('error', err.message);
        });
        socket.on('disconnect', (reason) => {
          if (reason !== 'io client disconnect') useGame.getState().toast('Connection lost - reconnecting', 'error');
        });
        socket.on('reconnect', () => useGame.getState().toast('Reconnected', 'success'));

        this.pingTimer = window.setInterval(() => {
          const sent = performance.now();
          socket.emit('ping:client', Date.now(), () => {
            netState.ping = Math.round(performance.now() - sent);
          });
        }, 5000);

        resolve();
      });
      socket.once('connect_error', (err) => {
        window.clearTimeout(timer);
        reject(new Error(err.message));
      });
    });
  }

  join(serverId: string): Promise<JoinResult> {
    if (!this.socket) return Promise.resolve({ ok: false, error: 'Not connected' });
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => resolve({ ok: false, error: 'Join timed out' }), 10_000);
      this.socket!.emit('join', { serverId }, (result: JoinResult) => {
        window.clearTimeout(timer);
        if (result?.ok && result.you) {
          netState.selfCharacterId = result.you.characterId;
          if (result.snapshot) {
            netState.players = result.snapshot.players;
            netState.vehicles = result.snapshot.vehicles;
            netState.at = result.snapshot.t;
          }
        }
        resolve(result);
      });
    });
  }

  sendMove(x: number, y: number, z: number, rotationY: number, animation: PlayerNetState['animation'], vehicleId: string | null) {
    this.socket?.emit('move', { x, y, z, rotationY, animation, vehicleId });
  }

  chat(channel: ChatChannel, body: string, targetCharacterId?: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.socket) return Promise.resolve({ ok: false, error: 'Not connected' });
    return new Promise((resolve) => {
      this.socket!.emit('chat', { channel, body, targetCharacterId }, (res: { ok: boolean; error?: string }) => resolve(res ?? { ok: false }));
    });
  }

  enterVehicle(vehicleId: string): Promise<{ ok: boolean; message?: string }> {
    if (!this.socket) return Promise.resolve({ ok: false, message: 'Not connected' });
    return new Promise((resolve) => {
      this.socket!.emit('vehicle:enter', { vehicleId }, (res: { ok: boolean; message?: string }) => resolve(res ?? { ok: false }));
    });
  }

  exitVehicle(): Promise<{ ok: boolean; position?: { x: number; y: number; z: number; rotationY: number }; message?: string }> {
    if (!this.socket) return Promise.resolve({ ok: false });
    return new Promise((resolve) => {
      this.socket!.emit('vehicle:exit', {}, (res: { ok: boolean; position?: { x: number; y: number; z: number; rotationY: number }; message?: string }) => resolve(res ?? { ok: false }));
    });
  }

  updateVehicle(payload: { id: string; x: number; z: number; rotationY: number; speed: number; lights: boolean; brake: boolean; indicator: VehicleNetState['indicator'] }) {
    this.socket?.emit('vehicle:update', payload);
  }

  leave() {
    this.socket?.emit('leave');
  }

  disconnect() {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
  }

  isConnected() {
    return Boolean(this.socket?.connected);
  }

  on<T>(event: string, handler: Handler<T>) {
    this.socket?.on(event, handler);
  }
}

export const realtime = new Realtime();
