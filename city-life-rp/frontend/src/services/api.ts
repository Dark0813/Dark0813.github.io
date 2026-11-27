/** Typed REST client with in-memory access token and transparent refresh. */
import type {
  AdminOverview,
  AnnouncementDto,
  AuthResponse,
  ItemCatalogEntry,
  JobDto,
  MissionDto,
  InventoryEntry,
  Paginated,
  PropertyDto,
  ServerSummary,
  TimeSeriesPoint,
  TransactionDto,
  VehicleCatalogEntry,
  VehicleDto,
} from '@city/shared';

const BASE = '/api';

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function refreshAccessToken(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' } });
      if (!res.ok) return false;
      const data = (await res.json()) as AuthResponse;
      accessToken = data.accessToken;
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);

  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: 'include' });

  if (res.status === 401 && retry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) return request<T>(path, init, false);
    onUnauthorized?.();
    throw new ApiError(401, 'Session expired. Please sign in again.');
  }

  const text = await res.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!res.ok) {
    const body = payload as { error?: string; code?: string; details?: unknown } | null;
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`, body?.code, body?.details);
  }
  return payload as T;
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del = <T>(path: string) => request<T>(path, { method: 'DELETE' });

export interface Wallet {
  accountId: string;
  characterId: string | null;
  cash: number;
  bank: number;
  loanRemaining: number;
}

export interface PlayerProfile {
  user: {
    id: string;
    email: string;
    nickname: string;
    role: string;
    status: string;
    emailVerified: boolean;
    createdAt: string;
  };
  character: NonNullable<AuthResponse['character']>;
}

export const api = {
  auth: {
    login: (email: string, password: string) => post<AuthResponse>('/auth/login', { email, password }),
    register: (input: { email: string; password: string; nickname: string; appearance?: unknown }) => post<AuthResponse>('/auth/register', input),
    me: () => get<AuthResponse>('/auth/me'),
    refresh: () => post<AuthResponse>('/auth/refresh'),
    logout: () => post<{ ok: boolean }>('/auth/logout'),
    verifyEmail: (token: string) => post<{ ok: boolean }>('/auth/verify-email', { token }),
    requestReset: (email: string) => post<{ ok: boolean; devResetToken?: string | null }>('/auth/password-reset/request', { email }),
    resetPassword: (token: string, password: string) => post<{ ok: boolean }>('/auth/password-reset/confirm', { token, password }),
  },
  players: {
    me: () => get<PlayerProfile>('/me'),
    publicProfile: (id: string) => get<{ id: string; name: string; level: number; job: { name: string } | null }>(`/players/${id}`),
    createCharacter: (name: string, appearance?: unknown) => post<{ character: NonNullable<AuthResponse['character']> }>('/character', { name, appearance }),
    updateCharacter: (data: { name?: string; appearance?: unknown }) => patch<{ character: NonNullable<AuthResponse['character']> }>('/character', data),
    savePosition: (data: { x: number; y: number; z: number; rotationY: number }) => post<{ ok: boolean }>('/character/position', data),
  },
  servers: {
    list: () => get<ServerSummary[]>('/servers'),
    join: (id: string) => post<{ server: ServerSummary; spawn: { x: number; z: number; rotationY: number }; playerId: string }>(`/servers/${id}/join`),
    create: (data: { name: string; region?: string; description?: string; maxPlayers?: number; isPublic?: boolean }) => post<{ id: string }>('/servers', data),
  },
  economy: {
    summary: () => get<Wallet>('/economy/summary'),
    deposit: (amount: number) => post<Wallet>('/economy/deposit', { amount }),
    withdraw: (amount: number) => post<Wallet>('/economy/withdraw', { amount }),
    transfer: (toName: string, amount: number, memo?: string) => post<Wallet & { recipient: string }>('/economy/transfer', { toName, amount, memo }),
    loan: (amount: number) => post<Wallet>('/economy/loan', { amount }),
    repay: (amount: number) => post<Wallet>('/economy/loan/repay', { amount }),
    transactions: (page = 1) => get<Paginated<TransactionDto & { currency: string }>>(`/economy/transactions?page=${page}`),
  },
  vehicles: {
    catalog: () => get<VehicleCatalogEntry[]>('/vehicles/catalog'),
    owned: () => get<VehicleDto[]>('/vehicles'),
    buy: (modelKey: string, color?: string) => post<{ vehicle: VehicleDto; cash: number }>('/vehicles/buy', { modelKey, color }),
    sell: (id: string) => post<{ sold: boolean; resale: number }>(`/vehicles/${id}/sell`),
    lock: (id: string) => post<VehicleDto>(`/vehicles/${id}/lock`),
    park: (id: string, pos: { x: number; z: number; rotationY: number }) => post<VehicleDto>(`/vehicles/${id}/park`, pos),
    service: (id: string, kind: 'REPAIR' | 'REFUEL') => post<{ vehicle: VehicleDto; paid: number }>(`/vehicles/${id}/service`, { kind }),
  },
  properties: {
    list: () => get<PropertyDto[]>('/properties'),
    owned: () => get<PropertyDto[]>('/properties/owned'),
    buy: (id: string) => post<PropertyDto>(`/properties/${id}/buy`),
    rent: (id: string) => post<PropertyDto>(`/properties/${id}/rent`),
    sell: (id: string) => post<{ sold: boolean; refund: number }>(`/properties/${id}/sell`),
    storage: (id: string) => get<InventoryEntry[]>(`/properties/${id}/storage`),
  },
  inventory: {
    items: () => get<ItemCatalogEntry[]>('/inventory/items'),
    list: () => get<InventoryEntry[]>('/inventory'),
    buy: (itemKey: string, quantity: number) => post<{ paid: number; name: string }>('/inventory/buy', { itemKey, quantity }),
    sell: (itemKey: string, quantity: number) => post<{ payout: number }>('/inventory/sell', { itemKey, quantity }),
    trades: () => get<Array<{ id: string; from: string; to: string; itemKey: string; quantity: number; price: number; status: string; incoming: boolean }>>('/inventory/trades'),
    offer: (toName: string, itemKey: string, quantity: number, price: number) => post<{ id: string }>('/inventory/trade', { toName, itemKey, quantity, price }),
    accept: (id: string) => post<{ accepted: boolean }>(`/inventory/trade/${id}/accept`),
    decline: (id: string) => post<{ ok: boolean }>(`/inventory/trade/${id}/decline`),
  },
  jobs: {
    list: () => get<JobDto[]>('/jobs'),
    apply: (key: string) => post<{ job: string; rank: string }>(`/jobs/${key}/apply`),
    quit: () => post<{ ok: boolean }>('/jobs/quit'),
    missions: () => get<MissionDto[]>('/jobs/missions'),
    start: () => post<{ mission: MissionDto; pickupName: string; dropoffName: string }>('/jobs/missions/start'),
    advance: (missionId: string, x: number, z: number) =>
      post<{ stage: number; completed: boolean; reward: number; cash?: number; label?: string }>('/jobs/missions/advance', { missionId, x, z }),
    abandon: () => post<{ ok: boolean }>('/jobs/missions/abandon'),
  },
  social: {
    friends: () => get<Array<{ id: string; characterId: string; name: string; online: boolean; status: string; incoming: boolean }>>('/social/friends'),
    addFriend: (name: string) => post<{ id: string }>('/social/friends/request', { name }),
    acceptFriend: (id: string) => post<{ id: string }>(`/social/friends/${id}/accept`),
    removeFriend: (id: string) => del<{ ok: boolean }>(`/social/friends/${id}`),
    party: () => get<{ id: string; name: string; leaderId: string; members: Array<{ characterId: string; name: string; online: boolean }> } | null>('/social/party'),
    createParty: (name: string) => post<{ id: string }>('/social/party', { name }),
    joinParty: (id: string) => post<{ ok: boolean }>(`/social/party/join/${id}`),
    leaveParty: () => post<{ ok: boolean }>('/social/party/leave'),
    messages: () => get<Array<{ id: string; senderName: string; recipientName: string; body: string; createdAt: string; read: boolean; incoming: boolean }>>('/social/messages'),
    sendMessage: (toName: string, body: string) => post<{ id: string }>('/social/messages', { toName, body }),
    markRead: () => post<{ ok: boolean }>('/social/messages/read'),
    report: (input: { targetCharacterId?: string; targetName: string; category: string; reason: string }) => post<{ id: string }>('/social/reports', input),
    announcements: () => get<AnnouncementDto[]>('/social/announcements'),
    publicSettings: () => get<{ registrationOpen: boolean; maintenanceMode: boolean; economyEnabled: boolean; eventBanner: string | null }>('/social/settings/public'),
    online: () => get<Array<{ characterId: string; name: string; serverId: string; serverName: string }>>('/social/players/online'),
  },
  admin: {
    overview: () => get<AdminOverview>('/admin/stats/overview'),
    timeseries: (metric: 'registrations' | 'logins' | 'transactions', days = 14) => get<TimeSeriesPoint[]>(`/admin/stats/timeseries?metric=${metric}&days=${days}`),
    players: (query: string, page = 1, status = '') => get<Paginated<Record<string, never>>>(`/admin/players?query=${encodeURIComponent(query)}&page=${page}&status=${status}`),
    player: (id: string) => get<Record<string, any>>(`/admin/players/${id}`),
    ban: (id: string, data: { type: 'TEMPORARY' | 'PERMANENT'; reason: string; hours?: number }) => post<{ ok: boolean }>(`/admin/players/${id}/ban`, data),
    unban: (id: string, reason: string) => post<{ ok: boolean }>(`/admin/players/${id}/unban`, { reason }),
    kick: (id: string, reason: string) => post<{ ok: boolean }>(`/admin/players/${id}/kick`, { reason }),
    forceLogout: (id: string) => post<{ ok: boolean }>(`/admin/players/${id}/force-logout`),
    updatePlayer: (id: string, data: Record<string, unknown>) => patch<{ ok: boolean }>(`/admin/players/${id}`, data),
    transactions: (query = '', page = 1) => get<Paginated<Record<string, any>>>(`/admin/economy/transactions?query=${encodeURIComponent(query)}&page=${page}`),
    adjust: (data: { accountId: string; target: 'cash' | 'bank'; amount: number; reason: string }) => post<{ before: number; after: number }>('/admin/economy/adjust', data),
    suspicious: () => get<Array<Record<string, any>>>('/admin/economy/suspicious'),
    servers: () => get<Array<Record<string, any>>>('/admin/servers'),
    updateServer: (id: string, data: Record<string, unknown>) => patch<{ ok: boolean }>(`/admin/servers/${id}`, data),
    restartServer: (id: string, reason: string) => post<{ ok: boolean; affected: number }>(`/admin/servers/${id}/restart`, { reason }),
    broadcast: (id: string, message: string, reason: string) => post<{ ok: boolean; delivered: number }>(`/admin/servers/${id}/broadcast`, { message, reason }),
    vehicles: (query = '', page = 1) => get<Paginated<Record<string, any>>>(`/admin/vehicles?query=${encodeURIComponent(query)}&page=${page}`),
    vehicleModels: () => get<Array<Record<string, any>>>('/admin/vehicle-models'),
    updateVehicleModel: (key: string, data: Record<string, unknown>) => patch<Record<string, any>>(`/admin/vehicle-models/${key}`, data),
    removeVehicle: (id: string, reason: string) => post<{ ok: boolean }>(`/admin/vehicles/${id}/remove`, { reason }),
    jobs: () => get<Array<Record<string, any>>>('/admin/jobs'),
    createJob: (data: Record<string, unknown>) => post<Record<string, any>>('/admin/jobs', data),
    updateJob: (id: string, data: Record<string, unknown>) => patch<Record<string, any>>(`/admin/jobs/${id}`, data),
    deleteJob: (id: string, reason: string) => del<{ ok: boolean }>(`/admin/jobs/${id}?reason=${encodeURIComponent(reason)}`),
    properties: () => get<Array<Record<string, any>>>('/admin/properties'),
    updateProperty: (id: string, data: Record<string, unknown>) => patch<Record<string, any>>(`/admin/properties/${id}`, data),
    items: () => get<Array<Record<string, any>>>('/admin/items'),
    createItem: (data: Record<string, unknown>) => post<Record<string, any>>('/admin/items', data),
    updateItem: (id: string, data: Record<string, unknown>) => patch<Record<string, any>>(`/admin/items/${id}`, data),
    deleteItem: (id: string, reason: string) => del<{ ok: boolean }>(`/admin/items/${id}?reason=${encodeURIComponent(reason)}`),
    reports: (status = '', page = 1) => get<Paginated<Record<string, any>>>(`/admin/reports?status=${status}&page=${page}`),
    resolveReport: (id: string, status: 'REVIEWING' | 'RESOLVED' | 'REJECTED', resolution: string) =>
      post<{ ok: boolean }>(`/admin/reports/${id}/resolve`, { status, resolution }),
    announcements: () => get<Array<Record<string, any>>>('/admin/announcements'),
    createAnnouncement: (data: { title: string; body: string; level: string }) => post<Record<string, any>>('/admin/announcements', data),
    updateAnnouncement: (id: string, data: Record<string, unknown>) => patch<Record<string, any>>(`/admin/announcements/${id}`, data),
    deleteAnnouncement: (id: string) => del<{ ok: boolean }>(`/admin/announcements/${id}`),
    audit: (query = '', page = 1, action = '') =>
      get<Paginated<Record<string, any>>>(`/admin/audit?query=${encodeURIComponent(query)}&page=${page}&action=${action}`),
    settings: () => get<Record<string, any>>('/admin/settings'),
    updateSettings: (data: Record<string, unknown>) => patch<Record<string, any>>('/admin/settings', data),
  },
};

export type Api = typeof api;
