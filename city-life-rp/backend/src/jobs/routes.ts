import { Router } from 'express';
import { z } from 'zod';
import { missionCompleteSchema } from '@city/shared';
import { asyncHandler, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import { abandonMission, activeMissions, advanceMission, applyForJob, listJobs, quitJob, startMission } from './service';
import { sensitiveLimiter } from '../security/rateLimit';

export const jobsRouter = Router();

async function ctx(userId: string) {
  const account = await prisma.account.findUnique({ where: { userId }, select: { character: { select: { id: true } } } });
  if (!account?.character) throw notFound('Create a character first');
  return account.character.id;
}

jobsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    let characterId: string | null = null;
    const auth = (req as { auth?: { userId: string } }).auth;
    if (auth) {
      const account = await prisma.account.findUnique({ where: { userId: auth.userId }, select: { character: { select: { id: true } } } });
      characterId = account?.character?.id ?? null;
    }
    res.json(await listJobs(characterId));
  }),
);

jobsRouter.use(authenticate);

jobsRouter.post(
  '/:key/apply',
  asyncHandler(async (req, res) => {
    const characterId = await ctx(req.auth!.userId);
    res.status(201).json(await applyForJob(req.auth!.userId, characterId, req.params.key));
  }),
);

jobsRouter.post(
  '/quit',
  asyncHandler(async (req, res) => {
    res.json(await quitJob(await ctx(req.auth!.userId)));
  }),
);

jobsRouter.get(
  '/missions',
  asyncHandler(async (req, res) => {
    res.json(await activeMissions(await ctx(req.auth!.userId)));
  }),
);

jobsRouter.post(
  '/missions/start',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const characterId = await ctx(req.auth!.userId);
    res.status(201).json(await startMission(characterId));
  }),
);

jobsRouter.post(
  '/missions/advance',
  asyncHandler(async (req, res) => {
    const parsed = z
      .object({ missionId: z.string().uuid(), x: z.number().finite(), z: z.number().finite() })
      .parse(req.body);
    const characterId = await ctx(req.auth!.userId);
    res.json(await advanceMission(req.auth!.userId, characterId, parsed.missionId, parsed.x, parsed.z));
  }),
);

jobsRouter.post(
  '/missions/complete',
  asyncHandler(async (req, res) => {
    const { missionId, x, z } = missionCompleteSchema.parse(req.body);
    const characterId = await ctx(req.auth!.userId);
    res.json(await advanceMission(req.auth!.userId, characterId, missionId, x, z));
  }),
);

jobsRouter.post(
  '/missions/abandon',
  asyncHandler(async (req, res) => {
    res.json(await abandonMission(await ctx(req.auth!.userId)));
  }),
);
