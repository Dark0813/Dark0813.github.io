import { Router } from 'express';
import { parkSchema, vehicleBuySchema } from '@city/shared';
import { asyncHandler, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import {
  buyVehicle,
  catalog,
  ownedVehicles,
  parkVehicle,
  sellVehicle,
  serviceVehicle,
  toggleLock,
  vehicleById,
} from './service';

export const vehiclesRouter = Router();

async function characterIdFor(userId: string) {
  const account = await prisma.account.findUnique({ where: { userId }, select: { character: { select: { id: true } } } });
  const characterId = account?.character?.id;
  if (!characterId) throw notFound('Create a character first');
  return characterId;
}

vehiclesRouter.get(
  '/catalog',
  asyncHandler(async (_req, res) => {
    res.json(await catalog());
  }),
);

vehiclesRouter.use(authenticate);

vehiclesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await ownedVehicles(await characterIdFor(req.auth!.userId)));
  }),
);

vehiclesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const vehicle = await vehicleById(req.params.id);
    res.json(vehicle);
  }),
);

vehiclesRouter.post(
  '/buy',
  asyncHandler(async (req, res) => {
    const { modelKey, color } = vehicleBuySchema.parse(req.body);
    const characterId = await characterIdFor(req.auth!.userId);
    res.status(201).json(await buyVehicle(req.auth!.userId, characterId, modelKey, color));
  }),
);

vehiclesRouter.post(
  '/:id/sell',
  asyncHandler(async (req, res) => {
    const characterId = await characterIdFor(req.auth!.userId);
    res.json(await sellVehicle(req.auth!.userId, characterId, req.params.id));
  }),
);

vehiclesRouter.post(
  '/:id/lock',
  asyncHandler(async (req, res) => {
    const characterId = await characterIdFor(req.auth!.userId);
    res.json(await toggleLock(characterId, req.params.id));
  }),
);

vehiclesRouter.post(
  '/:id/park',
  asyncHandler(async (req, res) => {
    const pos = parkSchema.parse(req.body);
    const characterId = await characterIdFor(req.auth!.userId);
    res.json(await parkVehicle(characterId, req.params.id, pos));
  }),
);

vehiclesRouter.post(
  '/:id/service',
  asyncHandler(async (req, res) => {
    const kind = req.body?.kind === 'REFUEL' ? 'REFUEL' : 'REPAIR';
    const characterId = await characterIdFor(req.auth!.userId);
    res.json(await serviceVehicle(req.auth!.userId, characterId, req.params.id, kind));
  }),
);
