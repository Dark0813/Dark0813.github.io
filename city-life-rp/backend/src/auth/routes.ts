import { Router } from 'express';
import { z } from 'zod';
import { loginSchema, passwordSchema, registerSchema } from '@city/shared';
import { asyncHandler, badRequest } from '../security/errors';
import { authenticate } from './middleware';
import {
  buildSessionPayload,
  login,
  logout,
  logoutAllSessions,
  refreshSession,
  register,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from './service';
import { REFRESH_COOKIE, clearRefreshCookie, setRefreshCookie } from '../security/tokens';
import { authLimiter } from '../security/rateLimit';
import { prisma } from '../database/client';
import { audit } from '../security/permissions';

export const authRouter = Router();

authRouter.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const { payload, refreshToken } = await register(input, req);
    setRefreshCookie(res, refreshToken);
    res.status(201).json(payload);
  }),
);

authRouter.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const { payload, refreshToken } = await login(input.email, input.password, req);
    setRefreshCookie(res, refreshToken);
    res.json(payload);
  }),
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const token = (req.cookies?.[REFRESH_COOKIE] ?? req.body?.refreshToken) as string | undefined;
    const { payload, refreshToken } = await refreshSession(token, req);
    setRefreshCookie(res, refreshToken);
    res.json(payload);
  }),
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const token = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    await logout(token);
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const payload = await buildSessionPayload(req.auth!.userId, req.auth!.sessionId);
    res.json(payload);
  }),
);

authRouter.post(
  '/logout-all',
  authenticate,
  asyncHandler(async (req, res) => {
    await logoutAllSessions(req.auth!.userId);
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { token } = z.object({ token: z.string().min(10).max(200) }).parse(req.body);
    await verifyEmail(token);
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/password-reset/request',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const result = await requestPasswordReset(email.toLowerCase());
    res.json({
      ok: true,
      message: 'If that email exists, a reset link has been sent.',
      // Exposed only for local development without SMTP; null in production.
      devResetToken: result.token,
    });
  }),
);

authRouter.post(
  '/password-reset/confirm',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { token, password } = z.object({ token: z.string().min(10), password: passwordSchema }).parse(req.body);
    await resetPassword(token, password);
    res.json({ ok: true });
  }),
);

/** Used by the admin console to force a sign-out of every device. */
authRouter.post(
  '/sessions/revoke-all',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.auth!.role === 'PLAYER') throw badRequest('Not available');
    await logoutAllSessions(req.auth!.userId);
    await audit({ adminUserId: req.auth!.userId, adminRole: req.auth!.role, action: 'PLAYER_FORCE_LOGOUT', targetType: 'SELF', targetId: req.auth!.userId });
    await prisma.session.updateMany({ where: { userId: req.auth!.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    clearRefreshCookie(res);
    res.json({ ok: true });
  }),
);
