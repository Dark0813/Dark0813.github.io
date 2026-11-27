import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, badRequest, conflict, forbidden, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import { Ledger } from '../economy/service';
import { propertyDto } from '../serializers';

export const housingRouter = Router();

async function viewerContext(userId: string) {
  const account = await prisma.account.findUnique({
    where: { userId },
    select: { id: true, character: { select: { id: true, name: true } } },
  });
  if (!account?.character) throw notFound('Create a character first');
  return { accountId: account.id, characterId: account.character.id, characterName: account.character.name };
}

housingRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const auth = (req as { auth?: { userId: string } }).auth;
    let characterId: string | null = null;
    if (auth) {
      const account = await prisma.account.findUnique({ where: { userId: auth.userId }, select: { character: { select: { id: true } } } });
      characterId = account?.character?.id ?? null;
    }
    const properties = await prisma.property.findMany({ include: { owner: true }, orderBy: { price: 'asc' } });
    res.json(properties.map((p) => propertyDto(p, characterId)));
  }),
);

housingRouter.use(authenticate);

housingRouter.get(
  '/owned',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const properties = await prisma.property.findMany({ where: { ownerId: ctx.characterId }, include: { owner: true } });
    res.json(properties.map((p) => propertyDto(p, ctx.characterId)));
  }),
);

housingRouter.post(
  '/:id/buy',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const property = await prisma.property.findUnique({ where: { id: req.params.id } });
    if (!property) throw notFound('Property not found');
    if (!property.forSale) throw badRequest('This property is not for sale');
    if (property.ownerId) throw conflict('This property already has an owner');

    return prisma
      .$transaction(async (tx) => {
        await Ledger.addBank(tx, ctx.accountId, -property.price, 'PURCHASE', `Purchased ${property.name}`);
        const updated = await tx.property.update({ where: { id: property.id }, data: { ownerId: ctx.characterId }, include: { owner: true } });
        await tx.propertyOwnership.create({ data: { propertyId: property.id, characterId: ctx.characterId, price: property.price } });
        await tx.playerStats.upsert({
          where: { characterId: ctx.characterId },
          create: { characterId: ctx.characterId, propertiesOwned: 1 },
          update: { propertiesOwned: { increment: 1 }, moneySpent: { increment: property.price } },
        });
        return propertyDto(updated, ctx.characterId);
      })
      .then((dto) => res.status(201).json(dto));
  }),
);

housingRouter.post(
  '/:id/rent',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const property = await prisma.property.findUnique({ where: { id: req.params.id } });
    if (!property) throw notFound('Property not found');
    if (!property.forRent) throw badRequest('This property is not available for rent');
    if (property.ownerId && property.ownerId !== ctx.characterId) throw conflict('This property is currently occupied');

    return prisma
      .$transaction(async (tx) => {
        await Ledger.addBank(tx, ctx.accountId, -property.rentPrice, 'PURCHASE', `Rent: ${property.name}`);
        const updated = await tx.property.update({
          where: { id: property.id },
          data: { ownerId: ctx.characterId, rentedUntil: new Date(Date.now() + 7 * 24 * 3600_000) },
          include: { owner: true },
        });
        return propertyDto(updated, ctx.characterId);
      })
      .then((dto) => res.json(dto));
  }),
);

housingRouter.post(
  '/:id/sell',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const property = await prisma.property.findUnique({ where: { id: req.params.id } });
    if (!property) throw notFound('Property not found');
    if (property.ownerId !== ctx.characterId) throw forbidden('You do not own this property');

    const refund = Math.round(property.price * 0.8);
    await prisma.$transaction(async (tx) => {
      await Ledger.addBank(tx, ctx.accountId, refund, 'SALE', `Sold ${property.name}`);
      await tx.property.update({ where: { id: property.id }, data: { ownerId: null, forSale: true, rentedUntil: null } });
      await tx.propertyOwnership.updateMany({
        where: { propertyId: property.id, characterId: ctx.characterId, releasedAt: null },
        data: { releasedAt: new Date() },
      });
      await tx.playerStats.upsert({
        where: { characterId: ctx.characterId },
        create: { characterId: ctx.characterId },
        update: { propertiesOwned: { decrement: 1 }, moneyEarned: { increment: refund } },
      });
    });
    res.json({ sold: true, refund });
  }),
);

/** House storage: items move between the player's pockets and a property container. */
housingRouter.get(
  '/:id/storage',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const property = await prisma.property.findUnique({ where: { id: req.params.id } });
    if (!property) throw notFound('Property not found');
    if (property.ownerId !== ctx.characterId) throw forbidden('You need to own this property to use its storage');
    const rows = await prisma.inventoryItem.findMany({
      where: { characterId: ctx.characterId, container: `HOME:${property.id}` },
      include: { item: true },
    });
    res.json(
      rows.map((r) => ({
        id: r.id,
        itemKey: r.itemKey,
        name: r.item.name,
        category: r.item.category,
        quantity: r.quantity,
        container: r.container,
        price: r.item.price,
        description: r.item.description,
      })),
    );
  }),
);

housingRouter.post(
  '/:id/storage/move',
  asyncHandler(async (req, res) => {
    const ctx = await viewerContext(req.auth!.userId);
    const { itemKey, quantity, direction } = z
      .object({
        itemKey: z.string().min(1).max(40),
        quantity: z.number().int().positive().max(99),
        direction: z.enum(['IN', 'OUT']),
      })
      .parse(req.body);

    const property = await prisma.property.findUnique({ where: { id: req.params.id } });
    if (!property) throw notFound('Property not found');
    if (property.ownerId !== ctx.characterId) throw forbidden('You need to own this property to use its storage');
    const houseContainer = `HOME:${property.id}`;
    const from = direction === 'IN' ? 'PERSON' : houseContainer;
    const to = direction === 'IN' ? houseContainer : 'PERSON';

    return prisma
      .$transaction(async (tx) => {
        const source = await tx.inventoryItem.findFirst({ where: { characterId: ctx.characterId, container: from, itemKey } });
        if (!source || source.quantity < quantity) throw badRequest('Not enough of that item');
        const usedSlots = await tx.inventoryItem.count({ where: { characterId: ctx.characterId, container: to } });
        if (usedSlots >= property.storageSlots) throw badRequest('Storage is full');
        await tx.inventoryItem.update({ where: { id: source.id }, data: { quantity: { decrement: quantity } } });
        await tx.inventoryItem.upsert({
          where: { characterId_container_itemKey: { characterId: ctx.characterId, container: to, itemKey } },
          create: { characterId: ctx.characterId, container: to, itemKey, quantity },
          update: { quantity: { increment: quantity } },
        });
        await tx.inventoryItem.deleteMany({ where: { characterId: ctx.characterId, container: from, itemKey, quantity: { lte: 0 } } });
        return tx.inventoryItem.findMany({ where: { characterId: ctx.characterId, container: to }, include: { item: true } });
      })
      .then((rows) =>
        res.json(
          rows.map((r) => ({
            id: r.id,
            itemKey: r.itemKey,
            name: r.item.name,
            category: r.item.category,
            quantity: r.quantity,
            container: r.container,
            price: r.item.price,
            description: r.item.description,
          })),
        ),
      );
  }),
);
