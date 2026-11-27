import { Router } from 'express';
import { z } from 'zod';
import { tradeSchema } from '@city/shared';
import { asyncHandler, badRequest, conflict, forbidden, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import { Ledger } from '../economy/service';
import { sensitiveLimiter } from '../security/rateLimit';

export const inventoryRouter = Router();

async function ctxFor(userId: string) {
  const account = await prisma.account.findUnique({
    where: { userId },
    select: { id: true, character: { select: { id: true, name: true } } },
  });
  if (!account?.character) throw notFound('Create a character first');
  return { accountId: account.id, characterId: account.character.id, name: account.character.name };
}

inventoryRouter.get(
  '/items',
  asyncHandler(async (_req, res) => {
    const items = await prisma.item.findMany({ where: { enabled: true }, orderBy: { price: 'asc' } });
    res.json(items.map((i) => ({ key: i.key, name: i.name, category: i.category, price: i.price, description: i.description, stackable: i.stackable, enabled: i.enabled })));
  }),
);

inventoryRouter.use(authenticate);

inventoryRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const ctx = await ctxFor(req.auth!.userId);
    const rows = await prisma.inventoryItem.findMany({ where: { characterId: ctx.characterId }, include: { item: true } });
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

inventoryRouter.post(
  '/buy',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { itemKey, quantity } = z.object({ itemKey: z.string().min(1).max(40), quantity: z.number().int().positive().max(50) }).parse(req.body);
    const ctx = await ctxFor(req.auth!.userId);
    const item = await prisma.item.findUnique({ where: { key: itemKey } });
    if (!item || !item.enabled) throw notFound('Item not available');
    if (!item.stackable && quantity > 1) throw badRequest('This item cannot be stacked');
    const total = item.price * quantity;

    return prisma
      .$transaction(async (tx) => {
        await Ledger.addCash(tx, ctx.accountId, -total, 'PURCHASE', `Bought ${quantity}x ${item.name}`);
        const row = await tx.inventoryItem.upsert({
          where: { characterId_container_itemKey: { characterId: ctx.characterId, container: 'PERSON', itemKey } },
          create: { characterId: ctx.characterId, container: 'PERSON', itemKey, quantity },
          update: { quantity: { increment: quantity } },
        });
        return { ...row, paid: total, name: item.name };
      })
      .then((r) => res.status(201).json(r));
  }),
);

inventoryRouter.post(
  '/sell',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { itemKey, quantity } = z.object({ itemKey: z.string().min(1).max(40), quantity: z.number().int().positive().max(50) }).parse(req.body);
    const ctx = await ctxFor(req.auth!.userId);
    const item = await prisma.item.findUnique({ where: { key: itemKey } });
    if (!item) throw notFound('Item not found');
    const payout = Math.round(item.price * 0.5) * quantity;

    return prisma
      .$transaction(async (tx) => {
        const row = await tx.inventoryItem.findFirst({ where: { characterId: ctx.characterId, container: 'PERSON', itemKey } });
        if (!row || row.quantity < quantity) throw badRequest('You do not have that many');
        await tx.inventoryItem.update({ where: { id: row.id }, data: { quantity: { decrement: quantity } } });
        await tx.inventoryItem.deleteMany({ where: { id: row.id, quantity: { lte: 0 } } });
        await Ledger.addCash(tx, ctx.accountId, payout, 'SALE', `Sold ${quantity}x ${item.name}`);
        return { sold: quantity, payout };
      })
      .then((r) => res.json(r));
  }),
);

inventoryRouter.get(
  '/trades',
  asyncHandler(async (req, res) => {
    const ctx = await ctxFor(req.auth!.userId);
    const offers = await prisma.tradeOffer.findMany({
      where: { OR: [{ fromCharacterId: ctx.characterId }, { toCharacterId: ctx.characterId }] },
      include: { fromCharacter: true, toCharacter: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(
      offers.map((o) => ({
        id: o.id,
        from: o.fromCharacter.name,
        to: o.toCharacter.name,
        itemKey: o.itemKey,
        quantity: o.quantity,
        price: o.price,
        status: o.status,
        createdAt: o.createdAt.toISOString(),
        incoming: o.toCharacterId === ctx.characterId,
      })),
    );
  }),
);

inventoryRouter.post(
  '/trade',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const input = tradeSchema.parse(req.body);
    const ctx = await ctxFor(req.auth!.userId);
    if (input.toName.toLowerCase() === ctx.name.toLowerCase()) throw badRequest('You cannot trade with yourself');
    const target = await prisma.character.findFirst({ where: { name: { equals: input.toName, mode: 'insensitive' } } });
    if (!target) throw notFound('Player not found');
    const owned = await prisma.inventoryItem.findFirst({ where: { characterId: ctx.characterId, container: 'PERSON', itemKey: input.itemKey } });
    if (!owned || owned.quantity < input.quantity) throw badRequest('You do not have that many');

    const offer = await prisma.tradeOffer.create({
      data: {
        fromCharacterId: ctx.characterId,
        toCharacterId: target.id,
        itemKey: input.itemKey,
        quantity: input.quantity,
        price: input.price,
      },
    });
    res.status(201).json({ id: offer.id, status: offer.status });
  }),
);

inventoryRouter.post(
  '/trade/:id/accept',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const ctx = await ctxFor(req.auth!.userId);
    const offer = await prisma.tradeOffer.findUnique({ where: { id: req.params.id } });
    if (!offer) throw notFound('Trade offer not found');
    if (offer.toCharacterId !== ctx.characterId) throw forbidden('This offer is not addressed to you');
    if (offer.status !== 'PENDING') throw conflict('This offer is no longer pending');
    const sellerAccount = await prisma.account.findFirst({ where: { character: { id: offer.fromCharacterId } } });
    if (!sellerAccount) throw notFound('Seller account missing');
    if (offer.price > 0) {
      const bank = await prisma.bankAccount.findUnique({ where: { accountId: ctx.accountId } });
      if (!bank || bank.balance < offer.price) throw badRequest('Not enough money in your bank account');
    }

    return prisma
      .$transaction(async (tx) => {
        const source = await tx.inventoryItem.findFirst({ where: { characterId: offer.fromCharacterId, container: 'PERSON', itemKey: offer.itemKey } });
        if (!source || source.quantity < offer.quantity) throw badRequest('Seller no longer has that item');
        await tx.inventoryItem.update({ where: { id: source.id }, data: { quantity: { decrement: offer.quantity } } });
        await tx.inventoryItem.deleteMany({ where: { id: source.id, quantity: { lte: 0 } } });
        await tx.inventoryItem.upsert({
          where: { characterId_container_itemKey: { characterId: ctx.characterId, container: 'PERSON', itemKey: offer.itemKey } },
          create: { characterId: ctx.characterId, container: 'PERSON', itemKey: offer.itemKey, quantity: offer.quantity },
          update: { quantity: { increment: offer.quantity } },
        });
        if (offer.price > 0) {
          await Ledger.addBank(tx, ctx.accountId, -offer.price, 'PURCHASE', `Trade with ${offer.fromCharacterId.slice(0, 8)}`);
          await Ledger.addBank(tx, sellerAccount.id, offer.price, 'SALE', `Trade: ${offer.itemKey}`);
        }
        await tx.tradeOffer.update({ where: { id: offer.id }, data: { status: 'ACCEPTED', resolvedAt: new Date() } });
        return { accepted: true };
      })
      .then((r) => res.json(r));
  }),
);

inventoryRouter.post(
  '/trade/:id/decline',
  asyncHandler(async (req, res) => {
    const ctx = await ctxFor(req.auth!.userId);
    const offer = await prisma.tradeOffer.findUnique({ where: { id: req.params.id } });
    if (!offer) throw notFound('Trade offer not found');
    if (offer.toCharacterId !== ctx.characterId && offer.fromCharacterId !== ctx.characterId) throw forbidden('Not your offer');
    await prisma.tradeOffer.update({ where: { id: offer.id }, data: { status: 'DECLINED', resolvedAt: new Date() } });
    res.json({ ok: true });
  }),
);
