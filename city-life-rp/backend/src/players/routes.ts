import { Router } from 'express';
import { z } from 'zod';
import { appearanceSchema, characterSchema } from '@city/shared';
import { asyncHandler, badRequest, conflict, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import { createCharacterForAccount, getFullProfile, publicProfile, toCharacterSummary } from './service';

export const playersRouter = Router();

playersRouter.get(
  '/players/:id',
  asyncHandler(async (req, res) => {
    const profile = await prisma.character.findUnique({ where: { id: req.params.id } });
    if (!profile) throw notFound('Player not found');
    res.json(await publicProfile(req.params.id));
  }),
);

playersRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const profile = await getFullProfile(req.auth!.userId);
    if (!profile) throw notFound('Account not found');
    res.json({
      user: {
        id: profile.id,
        email: profile.email,
        nickname: profile.nickname,
        role: profile.role,
        status: profile.status,
        emailVerified: profile.emailVerified,
        createdAt: profile.createdAt.toISOString(),
      },
      character: toCharacterSummary(profile),
    });
  }),
);

playersRouter.post(
  '/character',
  authenticate,
  asyncHandler(async (req, res) => {
    const input = characterSchema.parse(req.body);
    const account = await prisma.account.findUnique({ where: { userId: req.auth!.userId }, include: { character: true } });
    if (!account) throw notFound('Account not found');
    if (account.character) throw conflict('You already have a character');
    const taken = await prisma.character.findFirst({ where: { name: { equals: input.name, mode: 'insensitive' } } });
    if (taken) throw conflict('That name is already in use');
    const character = await createCharacterForAccount(account.id, input.name, input.appearance);
    res.status(201).json({ character: { id: character.id, name: character.name, appearance: character.appearance } });
  }),
);

playersRouter.patch(
  '/character',
  authenticate,
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z
          .string()
          .trim()
          .min(3)
          .max(20)
          .regex(/^[A-Za-z0-9_]+$/)
          .optional(),
        appearance: appearanceSchema.optional(),
      })
      .parse(req.body);

    const account = await prisma.account.findUnique({ where: { userId: req.auth!.userId }, include: { character: true } });
    if (!account?.character) throw badRequest('Create a character first');

    if (input.name && input.name.toLowerCase() !== account.character.name.toLowerCase()) {
      const taken = await prisma.character.findFirst({ where: { name: { equals: input.name, mode: 'insensitive' } } });
      if (taken) throw conflict('That name is already in use');
    }

    await prisma.character.update({
      where: { id: account.character.id },
      data: {
        name: input.name ?? undefined,
        appearance: input.appearance ? (input.appearance as never) : undefined,
      },
    });
    if (input.appearance) {
      // keep the profile piped through the same normaliser used at login
      await prisma.character.update({ where: { id: account.character.id }, data: { updatedAt: new Date() } });
    }

    const profile = await getFullProfile(req.auth!.userId);
    res.json({ character: profile ? toCharacterSummary(profile) : null });
  }),
);

playersRouter.post(
  '/character/position',
  authenticate,
  asyncHandler(async (req, res) => {
    const input = z
      .object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite(), rotationY: z.number().finite() })
      .parse(req.body);
    const account = await prisma.account.findUnique({ where: { userId: req.auth!.userId }, select: { character: { select: { id: true } } } });
    if (!account?.character) throw badRequest('Create a character first');
    await prisma.character.update({
      where: { id: account.character.id },
      data: { positionX: input.x, positionY: input.y, positionZ: input.z, rotationY: input.rotationY },
    });
    res.json({ ok: true });
  }),
);
