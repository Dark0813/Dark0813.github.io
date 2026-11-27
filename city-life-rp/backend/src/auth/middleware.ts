import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../database/client';
import { verifyAccessToken, readBearer } from '../security/tokens';
import { forbidden, unauthorized } from '../security/errors';

/**
 * Verifies the access token, then re-reads the account so a ban, a role change
 * or a force-logout takes effect before the token's natural expiry.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const bearer = readBearer(req);
    if (!bearer) throw unauthorized();
    let payload;
    try {
      payload = verifyAccessToken(bearer);
    } catch {
      throw unauthorized('Your session has expired');
    }

    const [user, session] = await Promise.all([
      prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, email: true, role: true, status: true, banExpiresAt: true } }),
      prisma.session.findUnique({ where: { id: payload.sid }, select: { revokedAt: true, expiresAt: true } }),
    ]);

    if (!user) throw unauthorized('Account not found');
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) throw unauthorized('Session ended, please sign in again');
    if (user.status === 'BANNED') throw forbidden('Account banned');
    if (user.status === 'SUSPENDED' && (!user.banExpiresAt || user.banExpiresAt.getTime() > Date.now())) {
      throw forbidden('Account suspended');
    }

    req.auth = { userId: user.id, role: user.role, sessionId: payload.sid, email: user.email };
    next();
  } catch (err) {
    next(err);
  }
}
