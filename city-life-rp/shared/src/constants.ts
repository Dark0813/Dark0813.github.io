/** Game-wide tuning constants shared by server and client. */

export const GAME_TITLE = 'CITY LIFE RP ONLINE';
export const GAME_VERSION = '1.0.0';

/** Server simulation */
export const SERVER_TICK_HZ = 20;
export const SNAPSHOT_INTERVAL_MS = 1000 / SERVER_TICK_HZ;
export const CLIENT_INPUT_INTERVAL_MS = 66;

/** Movement validation (server authority) */
export const WALK_SPEED = 4.4;
export const RUN_SPEED = 8.2;
export const MAX_GROUND_SPEED = RUN_SPEED * 1.25;
export const MAX_VEHICLE_SPEED = 78; // m/s hard ceiling used for validation only
export const POSITION_TOLERANCE = 4.5; // extra meters allowed per report (latency / step)

/** Vehicles */
export const FUEL_DRAIN_PER_METER = 0.0016;
export const MAX_PARK_DISTANCE = 400;

/** Chat */
export const CHAT_MAX_LENGTH = 240;
export const CHAT_LOCAL_RANGE = 32;
export const CHAT_MIN_INTERVAL_MS = 550;
export const CHAT_HISTORY_LIMIT = 80;

/** Economy */
export const MAX_TRANSFER = 2_000_000;
export const MAX_CASH = 2_000_000_000;
export const MISSION_COOLDOWN_MS = 4_000;
export const MISSION_DURATION_SECONDS = 900;

/** Character appearance defaults */
export const DEFAULT_APPEARANCE = {
  skin: '#c68642',
  shirt: '#2d6cdf',
  pants: '#26303f',
  shoes: '#191c22',
  hair: '#241a12',
  hat: 'none',
  build: 'average',
} as const;

export const CHAT_CHANNELS = ['GLOBAL', 'LOCAL', 'WHISPER', 'JOB'] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export const GRAPHICS_PRESETS = ['low', 'medium', 'high', 'ultra'] as const;
export type GraphicsPreset = (typeof GRAPHICS_PRESETS)[number];

export const ADMIN_ACTIONS = [
  'ADMIN_DASHBOARD_VIEW',
  'PLAYER_VIEW',
  'PLAYER_BAN',
  'PLAYER_UNBAN',
  'PLAYER_KICK',
  'PLAYER_FORCE_LOGOUT',
  'PLAYER_RENAME',
  'PLAYER_NOTE',
  'ECONOMY_ADJUST',
  'ECONOMY_VIEW',
  'SERVER_UPDATE',
  'SERVER_RESTART',
  'SERVER_BROADCAST',
  'VEHICLE_UPDATE',
  'JOB_MANAGE',
  'PROPERTY_MANAGE',
  'ITEM_MANAGE',
  'REPORT_RESOLVE',
  'ANNOUNCEMENT_MANAGE',
  'AUDIT_VIEW',
  'SETTINGS_MANAGE',
] as const;
export type AdminAction = (typeof ADMIN_ACTIONS)[number];

export const ROLE_LEVEL: Record<string, number> = {
  PLAYER: 0,
  SUPPORT: 1,
  MODERATOR: 2,
  ADMIN: 3,
  SUPER_ADMIN: 4,
};
