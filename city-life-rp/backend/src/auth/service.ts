import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import type { AuthResponse, AuthUser, UserRole } from '@city/shared';
import { prisma, getSettings } from '../database/client';
import { config } from '../config';
import { hashPassword, verifyPassword, burnPasswordCheck } from '../security/password';
import { createRefreshToken, hashRefreshToken, signAccessToken, clientIp } from '../security/tokens';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../security/errors';
import { createCharacterForAccount, getFullProfile, normaliseAppearance, toCharacterSummary } from '../players/service';

function toAuthUser(user: {
  id: string;
  email: string;
  nickname: string;
  role: UserRole;
  status: string;
  emailVerified: boolean;
  createdAt: Date;
}): AuthUser {
  return {
    id: user.id,
    email: user.email,
    nickname: user.nickname,
    role: user.role,
    status: user.status as AuthUser['status'],
    emailVerified: user.emailVerified,
    createdAt: user.createdAt.toISOString(),
  };
}

async function issueSession(userId: string, req: Request) {
  const { token, hash } = createRefreshToken();
  const session = await prisma.session.create({
    data: {
      userId,
      tokenHash: hash,
      userAgent: (req.headers['user-agent'] ?? '').slice(0, 250) || null,
      ip: clientIp(req),
      expiresAt: new Date(Date.now() + config.refreshTtlSeconds * 1000),
    },
  });
  return { session, refreshToken: token };
}

async function buildAuthPayload(userId: string, sessionId: string, refreshToken: string): Promise<AuthResponse> {
  const profile = await getFullProfile(userId);
  if (!profile) throw unauthorized('Account not found');
  const { token, expiresIn } = signAccessToken(userId, profile.role, sessionId);
  return {
    user: toAuthUser(profile),
    character: toCharacterSummary(profile),
    accessToken: token,
    expiresIn,
    devVerificationToken: null,
  };
}

export async function register(input: { email: string; password: string; nickname: string; appearance?: Record<string, string> }, req: Request) {
  const settings = await getSettings();
  if (!settings.registrationOpen) throw forbidden('Registration is currently closed');
  if (settings.maintenanceMode) throw forbidden('The city is under maintenance. Please try again later.');

  const existingEmail = await prisma.user.findUnique({ where: { email: input.email } });
  if (existingEmail) throw conflict('An account with that email already exists');
  const existingName = await prisma.user.findFirst({ where: { nickname: { equals: input.nickname, mode: 'insensitive' } } });
  if (existingName) throw conflict('That nickname is already taken');

  const passwordHash = await hashPassword(input.password);
  const verifyToken = randomBytes(24).toString('hex');

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        nickname: input.nickname,
        emailVerifyToken: verifyToken,
        lastLoginAt: new Date(),
        lastIp: clientIp(req),
      },
    });
    const account = await tx.account.create({
      data: { userId: created.id, cash: settings.startingCash, level: 1, xp: 0 },
    });
    await tx.bankAccount.create({
      data: { accountId: account.id, balance: settings.startingBank },
    });
    await tx.character.create({
      data: {
        accountId: account.id,
        name: input.nickname,
        appearance: normaliseAppearance(input.appearance as never) as never,
        stats: { create: {} },
      },
    });
    return created;
  });

  const { session, refreshToken } = await issueSession(user.id, req);
  const payload = await buildAuthPayload(user.id, session.id, refreshToken);
  if (!config.smtpConfigured && config.isDevelopment) {
    payload.devVerificationToken = verifyToken;
  }
  return { payload, refreshToken, verifyToken: config.smtpConfigured ? null : verifyToken };
}

export async function login(email: string, password: string, req: Request) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    await burnPasswordCheck(password);
    throw unauthorized('Invalid email or password');
  }
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) throw unauthorized('Invalid email or password');

  if (user.status === 'BANNED') throw forbidden(`Account banned: ${user.banReason ?? 'violation of rules'}`);
  if (user.status === 'SUSPENDED') {
    if (user.banExpiresAt && user.banExpiresAt.getTime() < Date.now()) {
      await prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE', banExpiresAt: null, banReason: null } });
    } else {
      throw forbidden(`Account suspended until ${user.banExpiresAt?.toISOString() ?? 'further notice'}`);
    }
  }

  const settings = await getSettings();
  if (settings.maintenanceMode && user.role === 'PLAYER') {
    throw forbidden('The city is under maintenance. Administrators can still sign in.');
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), lastIp: clientIp(req) },
  });

  const { session, refreshToken } = await issueSession(user.id, req);
  const payload = await buildAuthPayload(updated.id, session.id, refreshToken);
  return { payload, refreshToken };
}

export async function refreshSession(rawToken: string | undefined, req: Request) {
  if (!rawToken) throw unauthorized('Missing refresh token');
  const hash = hashRefreshToken(rawToken);
  const session = await prisma.session.findUnique({ where: { tokenHash: hash }, include: { user: true } });
  if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
    throw unauthorized('Session expired, please sign in again');
  }
  if (session.user.status === 'BANNED') throw forbidden('Account banned');

  const { token, hash: newHash } = createRefreshToken();
  const replacement = await prisma.$transaction(async (tx) => {
    const created = await tx.session.create({
      data: {
        userId: session.userId,
        tokenHash: newHash,
        userAgent: (req.headers['user-agent'] ?? '').slice(0, 250) || null,
        ip: clientIp(req),
        expiresAt: new Date(Date.now() + config.refreshTtlSeconds * 1000),
      },
    });
    await tx.session.update({ where: { id: session.id }, data: { revokedAt: new Date(), replacedById: created.id } });
    return created;
  });

  const payload = await buildAuthPayload(session.userId, replacement.id, token);
  return { payload, refreshToken: token };
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  const hash = hashRefreshToken(rawToken);
  await prisma.session.updateMany({ where: { tokenHash: hash }, data: { revokedAt: new Date() } });
}

export async function logoutAllSessions(userId: string) {
  await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function verifyEmail(token: string) {
  const user = await prisma.user.findFirst({ where: { emailVerifyToken: token } });
  if (!user) throw badRequest('Invalid or expired verification token');
  await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true, emailVerifyToken: null } });
  return true;
}

export async function requestPasswordReset(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  // Always behave identically to avoid account enumeration.
  if (!user) return { token: null as string | null };
  const token = randomBytes(24).toString('hex');
  await prisma.user.update({
    where: { id: user.id },
    data: { resetToken: createHash('sha256').update(token).digest('hex'), resetTokenExpiry: new Date(Date.now() + 30 * 60_000) },
  });
  // Never hand the reset token back outside local development: with no SMTP
  // configured that token would let any caller reset any account, including
  // the bootstrap administrator.
  return { token: config.isDevelopment && !config.smtpConfigured ? token : null };
}

export async function resetPassword(token: string, newPassword: string) {
  const hashed = createHash('sha256').update(token).digest('hex');
  const user = await prisma.user.findFirst({ where: { resetToken: hashed } });
  if (!user || !user.resetTokenExpiry || user.resetTokenExpiry.getTime() < Date.now()) {
    throw badRequest('Invalid or expired reset token');
  }
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword), resetToken: null, resetTokenExpiry: null },
    }),
    prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return true;
}

export async function buildSessionPayload(userId: string, sessionId: string) {
  const profile = await getFullProfile(userId);
  if (!profile) throw notFound('Account not found');
  const { token, expiresIn } = signAccessToken(userId, profile.role, sessionId);
  return {
    user: toAuthUser(profile),
    character: toCharacterSummary(profile),
    accessToken: token,
    expiresIn,
    devVerificationToken: null,
  } satisfies AuthResponse;
}
