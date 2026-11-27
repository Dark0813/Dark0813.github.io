import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import type { UserRole } from '@city/shared';
import { config } from '../config';

export const REFRESH_COOKIE = 'clr_refresh';

export interface AccessPayload {
  sub: string;
  role: UserRole;
  sid: string;
  typ: 'access';
}

export function signAccessToken(userId: string, role: UserRole, sessionId: string): { token: string; expiresIn: number } {
  const token = jwt.sign({ sub: userId, role, sid: sessionId, typ: 'access' } satisfies AccessPayload, config.JWT_ACCESS_SECRET, {
    expiresIn: config.accessTtlSeconds,
    issuer: 'city-life-rp',
    audience: 'city-life-client',
  });
  return { token, expiresIn: config.accessTtlSeconds };
}

export function verifyAccessToken(token: string): AccessPayload {
  const payload = jwt.verify(token, config.JWT_ACCESS_SECRET, {
    issuer: 'city-life-rp',
    audience: 'city-life-client',
  }) as AccessPayload;
  if (payload.typ !== 'access' || !payload.sub || !payload.sid) throw new Error('invalid token payload');
  return payload;
}

export function createRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(48).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(`${token}${config.JWT_REFRESH_SECRET}`).digest('hex');
}

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.isProduction,
    path: '/api/auth',
    domain: config.COOKIE_DOMAIN || undefined,
    maxAge: config.refreshTtlSeconds * 1000,
  };
}

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions());
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions(), maxAge: undefined });
}

export function readBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) return forwarded.split(',')[0].trim();
  return req.ip ?? 'unknown';
}
