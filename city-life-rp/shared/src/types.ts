/** Network + API contract types shared by backend and frontend. */

import type { ChatChannel, GraphicsPreset } from './constants';

export type UserRole = 'PLAYER' | 'SUPPORT' | 'MODERATOR' | 'ADMIN' | 'SUPER_ADMIN';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'BANNED';
export type ServerStatus = 'ONLINE' | 'MAINTENANCE' | 'OFFLINE';

export interface Appearance {
  skin: string;
  shirt: string;
  pants: string;
  shoes: string;
  hair: string;
  hat: 'none' | 'cap' | 'beanie';
  build: 'slim' | 'average' | 'broad';
}

export interface AuthUser {
  id: string;
  email: string;
  nickname: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  createdAt: string;
}

export interface CharacterSummary {
  id: string;
  name: string;
  appearance: Appearance;
  cash: number;
  bank: number;
  level: number;
  xp: number;
  health: number;
  position: { x: number; y: number; z: number; rotationY: number };
  job: { key: string; name: string; rank: string } | null;
  stats: {
    distanceWalked: number;
    distanceDriven: number;
    missionsCompleted: number;
    moneyEarned: number;
    moneySpent: number;
  } | null;
}

export interface AuthResponse {
  user: AuthUser;
  character: CharacterSummary | null;
  accessToken: string;
  expiresIn: number;
  devVerificationToken?: string | null;
}

export interface ServerSummary {
  id: string;
  name: string;
  region: string;
  description: string;
  maxPlayers: number;
  players: number;
  status: ServerStatus;
  motd: string | null;
  ping?: number;
}

export interface ServerJoinResponse {
  server: ServerSummary;
  spawn: { x: number; z: number; rotationY: number };
  playerId: string;
}

export interface VehicleDto {
  id: string;
  modelKey: string;
  modelName: string;
  category: string;
  plate: string;
  color: string;
  condition: number;
  fuel: number;
  locked: boolean;
  forSale: boolean;
  price: number;
  position: { x: number; z: number; rotationY: number };
  topSpeed: number;
  acceleration: number;
  handling: number;
  seats: number;
}

export interface VehicleCatalogEntry {
  key: string;
  name: string;
  category: string;
  price: number;
  topSpeed: number;
  acceleration: number;
  handling: number;
  seats: number;
  description: string;
  enabled: boolean;
}

export interface PropertyDto {
  id: string;
  key: string;
  name: string;
  type: string;
  district: string;
  description: string;
  price: number;
  rentPrice: number;
  interiorKey: string;
  position: { x: number; z: number; rotationY: number };
  forSale: boolean;
  forRent: boolean;
  owned: boolean;
  storageSlots: number;
}

export interface InventoryEntry {
  id: string;
  itemKey: string;
  name: string;
  category: string;
  quantity: number;
  container: string;
  price: number;
  description: string;
}

export interface ItemCatalogEntry {
  key: string;
  name: string;
  category: string;
  price: number;
  description: string;
  stackable: boolean;
  enabled: boolean;
}

export interface JobDto {
  id: string;
  key: string;
  name: string;
  category: string;
  description: string;
  basePay: number;
  maxSlots: number;
  employees: number;
  missionType: string;
  assigned: boolean;
}

export interface MissionDto {
  id: string;
  jobKey: string;
  type: string;
  stage: number;
  label: string;
  origin: { x: number; z: number };
  destination: { x: number; z: number };
  reward: number;
  status: 'ACTIVE' | 'COMPLETED' | 'FAILED' | 'ABANDONED';
  expiresAt: string;
}

export interface TransactionDto {
  id: string;
  type: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  memo: string | null;
  createdAt: string;
}

export interface FriendDto {
  id: string;
  characterId: string;
  name: string;
  online: boolean;
  status: 'PENDING' | 'ACCEPTED' | 'BLOCKED';
  incoming: boolean;
}

export interface PartyDto {
  id: string;
  name: string;
  leaderId: string;
  members: Array<{ characterId: string; name: string; online: boolean }>;
}

export interface PhoneMessageDto {
  id: string;
  senderName: string;
  recipientName: string;
  body: string;
  createdAt: string;
  read: boolean;
  incoming: boolean;
}

export interface AnnouncementDto {
  id: string;
  title: string;
  body: string;
  level: 'INFO' | 'URGENT' | 'MAINTENANCE';
  createdAt: string;
}

export interface ReportDto {
  id: string;
  targetName: string;
  category: string;
  reason: string;
  status: 'OPEN' | 'REVIEWING' | 'RESOLVED' | 'REJECTED';
  createdAt: string;
  resolution: string | null;
  reporterName: string;
}

// ---------------- realtime protocol ----------------

export interface PlayerNetState {
  id: string;
  characterId: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animation: 'idle' | 'walk' | 'run' | 'jump' | 'sit';
  vehicleId: string | null;
  appearance: Appearance;
  role?: UserRole;
}

export interface VehicleNetState {
  id: string;
  modelKey: string;
  color: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  speed: number;
  driverId: string | null;
  lights: boolean;
  brake: boolean;
  indicator: 'none' | 'left' | 'right' | 'hazard';
}

export interface ChatEntry {
  id: string;
  channel: ChatChannel | 'SYSTEM';
  name: string;
  characterId?: string;
  body: string;
  at: number;
}

export interface ServerStats {
  players: Measurement[];
  startedAt: number;
}

export interface Measurement {
  count: number;
  at: number;
}

export interface Snapshot {
  t: number;
  tick: number;
  players: PlayerNetState[];
  vehicles: VehicleNetState[];
}

export interface ClientMovePayload {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animation: PlayerNetState['animation'];
  vehicleId: string | null;
}

export interface RoomInfo {
  id: string;
  name: string;
  players: number;
  maxPlayers: number;
  status: ServerStatus;
}

export interface GraphicsSettings {
  preset: GraphicsPreset;
  bloom: boolean;
  shadows: boolean;
  resolutionScale: number;
  drawDistance: number;
  trafficDensity: number;
  pedestrianDensity: number;
  dynamicLights: boolean;
  weather: 'clear' | 'rain' | 'fog';
  timeOfDay: number;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

// ---------------- admin ----------------

export interface AdminOverview {
  totalUsers: number;
  registeredToday: number;
  activeToday: number;
  onlineNow: number;
  activeServers: number;
  totalMoney: number;
  transactionVolumeToday: number;
  totalVehicles: number;
  totalProperties: number;
  bannedAccounts: number;
  openReports: number;
  playersPerServer: Array<{ serverId: string; name: string; players: number; maxPlayers: number; status: ServerStatus }>;
}

export interface TimeSeriesPoint {
  label: string;
  value: number;
}

export interface AdminPlayerRow {
  id: string;
  accountId?: string | null;
  email: string;
  nickname: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  cash: number;
  bank: number;
  characterName: string | null;
  jobName: string | null;
  online: boolean;
}

export interface AdminPlayerDetail {
  player: AdminPlayerRow;
  character: CharacterSummary | null;
  vehicles: VehicleDto[];
  properties: PropertyDto[];
  inventory: InventoryEntry[];
  transactions: TransactionDto[];
  bans: Array<{ id: string; type: string; reason: string; createdAt: string; expiresAt: string | null; liftedAt: string | null }>;
  reports: Array<{ id: string; category: string; status: string; reason: string; createdAt: string }>;
  sessions: Array<{ id: string; ip: string | null; userAgent: string | null; createdAt: string; expiresAt: string; revokedAt: string | null }>;
  adminNote: string | null;
}

export interface AdminAuditRow {
  id: string;
  adminNickname: string;
  adminRole: UserRole;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
  success: boolean;
  ip: string | null;
  createdAt: string;
  payload: unknown;
}

export interface Paginated<T> {
  rows: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminServerRow {
  id: string;
  name: string;
  region: string;
  description: string;
  maxPlayers: number;
  status: ServerStatus;
  players: number;
  motd: string | null;
  isPublic: boolean;
  createdAt: string;
}

export interface AdminSettings {
  maxPlayersDefault: number;
  startingCash: number;
  startingBank: number;
  baseSalaryMultiplier: number;
  registrationOpen: boolean;
  maintenanceMode: boolean;
  economyEnabled: boolean;
  pvpEnabled: boolean;
  taxRate: number;
  eventBanner: string | null;
}

export interface ApiErrorPayload {
  error: string;
  code?: string;
  details?: unknown;
}
