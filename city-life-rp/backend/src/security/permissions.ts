import type { NextFunction, Request, Response } from 'express';
import type { AdminAction, UserRole } from '@city/shared';
import { ROLE_LEVEL } from '@city/shared';
import { prisma } from '../database/client';
import { forbidden, unauthorized } from './errors';

export interface AuthContext {
  userId: string;
  role: UserRole;
  sessionId: string;
  email: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function roleAtLeast(role: UserRole, minimum: UserRole): boolean {
  return (ROLE_LEVEL[role] ?? 0) >= (ROLE_LEVEL[minimum] ?? 0);
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) return next(unauthorized());
  return next();
}

export function requireRole(minimum: UserRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!roleAtLeast(req.auth.role, minimum)) return next(forbidden('Administrator role required'));
    return next();
  };
}

// ---------------------------------------------------------------
// Permission matrix. DB rows in AdminPermission override these defaults,
// which lets a SUPER_ADMIN revoke a capability without a redeploy.
// ---------------------------------------------------------------
const SUPPORT: AdminAction[] = ['ADMIN_DASHBOARD_VIEW', 'PLAYER_VIEW', 'REPORT_RESOLVE', 'AUDIT_VIEW'];
const MODERATOR: AdminAction[] = [...SUPPORT, 'PLAYER_KICK', 'PLAYER_NOTE', 'ANNOUNCEMENT_MANAGE'];

const DEFAULT_PERMISSIONS: Record<string, AdminAction[]> = {
  SUPPORT,
  MODERATOR,
  ADMIN: [
    ...MODERATOR,
    'PLAYER_BAN',
    'PLAYER_UNBAN',
    'PLAYER_FORCE_LOGOUT',
    'PLAYER_RENAME',
    'ECONOMY_ADJUST',
    'ECONOMY_VIEW',
    'SERVER_UPDATE',
    'SERVER_RESTART',
    'SERVER_BROADCAST',
    'VEHICLE_UPDATE',
    'JOB_MANAGE',
    'PROPERTY_MANAGE',
    'ITEM_MANAGE',
    'SETTINGS_MANAGE',
  ],
  SUPER_ADMIN: [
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
  ],
};

let overrideCache: Array<{ role: UserRole; action: string; allowed: boolean }> = [];
let overrideCacheAt = 0;
const CACHE_MS = 15_000;

async function loadOverrides() {
  if (Date.now() - overrideCacheAt < CACHE_MS) return overrideCache;
  overrideCache = await prisma.adminPermission.findMany({ select: { role: true, action: true, allowed: true } });
  overrideCacheAt = Date.now();
  return overrideCache;
}

export async function hasPermission(role: UserRole, action: AdminAction): Promise<boolean> {
  if (role === 'PLAYER') return false;
  const overrides = await loadOverrides();
  const override = overrides.find((o) => o.role === role && o.action === action);
  if (override) return override.allowed;
  return (DEFAULT_PERMISSIONS[role] ?? []).includes(action);
}

export function requirePermission(action: AdminAction) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) return next(unauthorized());
    if (!(await hasPermission(req.auth.role, action))) return next(forbidden(`Missing permission: ${action}`));
    return next();
  };
}

/** Every admin mutation is written to the immutable audit trail. */
export async function audit(input: {
  adminUserId: string;
  adminRole: UserRole;
  action: string;
  targetType?: string;
  targetId?: string;
  payload?: unknown;
  reason?: string;
  success?: boolean;
  ip?: string;
}) {
  await prisma.adminAuditLog.create({
    data: {
      adminUserId: input.adminUserId,
      adminRole: input.adminRole,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      payload: (input.payload ?? undefined) as never,
      reason: input.reason ?? null,
      success: input.success ?? true,
      ip: input.ip ?? null,
    },
  });
}

export { DEFAULT_PERMISSIONS };
