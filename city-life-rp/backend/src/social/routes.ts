import { Router } from 'express';
import { z } from 'zod';
import { messageSchema, reportSchema } from '@city/shared';
import { asyncHandler, badRequest, conflict, forbidden, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { prisma } from '../database/client';
import { sensitiveLimiter } from '../security/rateLimit';
import { isOnline } from '../multiplayer/roomManager';
import { deliverMessage } from '../multiplayer/socketRegistry';

export const socialRouter = Router();

async function ctx(userId: string) {
  const account = await prisma.account.findUnique({
    where: { userId },
    select: { id: true, character: { select: { id: true, name: true } } },
  });
  if (!account?.character) throw notFound('Create a character first');
  return { accountId: account.id, characterId: account.character.id, name: account.character.name };
}

socialRouter.get(
  '/announcements',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.announcement.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' }, take: 10 });
    res.json(rows.map((a) => ({ id: a.id, title: a.title, body: a.body, level: a.level, createdAt: a.createdAt.toISOString() })));
  }),
);

socialRouter.get(
  '/settings/public',
  asyncHandler(async (_req, res) => {
    const settings = await prisma.gameSettings.findUnique({ where: { id: 1 } });
    res.json({
      registrationOpen: settings?.registrationOpen ?? true,
      maintenanceMode: settings?.maintenanceMode ?? false,
      economyEnabled: settings?.economyEnabled ?? true,
      defaultMaxPlayers: settings?.maxPlayersDefault ?? 30,
      eventBanner: settings?.eventBanner ?? null,
    });
  }),
);

socialRouter.use(authenticate);

// ---------------- friends ----------------

socialRouter.get(
  '/friends',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const rows = await prisma.friend.findMany({
      where: { OR: [{ requesterId: me.characterId }, { addresseeId: me.characterId }] },
      include: { requester: true, addressee: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(
      rows.map((f) => {
        const other = f.requesterId === me.characterId ? f.addressee : f.requester;
        return {
          id: f.id,
          characterId: other.id,
          name: other.name,
          online: isOnline(other.id),
          status: f.status,
          incoming: f.addresseeId === me.characterId,
        };
      }),
    );
  }),
);

socialRouter.post(
  '/friends/request',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(2).max(20) }).parse(req.body);
    const me = await ctx(req.auth!.userId);
    if (name.toLowerCase() === me.name.toLowerCase()) throw badRequest('You cannot add yourself');
    const target = await prisma.character.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (!target) throw notFound('Player not found');
    const existing = await prisma.friend.findFirst({
      where: {
        OR: [
          { requesterId: me.characterId, addresseeId: target.id },
          { requesterId: target.id, addresseeId: me.characterId },
        ],
      },
    });
    if (existing) throw conflict('A friend request already exists');

    const friend = await prisma.friend.create({ data: { requesterId: me.characterId, addresseeId: target.id } });
    res.status(201).json({ id: friend.id, status: friend.status });
  }),
);

socialRouter.post(
  '/friends/:id/accept',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const friend = await prisma.friend.findUnique({ where: { id: req.params.id } });
    if (!friend) throw notFound('Request not found');
    if (friend.addresseeId !== me.characterId) throw forbidden('That request is not addressed to you');
    if (friend.status !== 'PENDING') throw conflict('Request already handled');
    const updated = await prisma.friend.update({ where: { id: friend.id }, data: { status: 'ACCEPTED', respondedAt: new Date() } });
    res.json({ id: updated.id, status: updated.status });
  }),
);

socialRouter.delete(
  '/friends/:id',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const friend = await prisma.friend.findUnique({ where: { id: req.params.id } });
    if (!friend) throw notFound('Friend not found');
    if (friend.requesterId !== me.characterId && friend.addresseeId !== me.characterId) throw forbidden('Not your friend');
    await prisma.friend.delete({ where: { id: friend.id } });
    res.json({ ok: true });
  }),
);

// ---------------- party ----------------

socialRouter.get(
  '/party',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const membership = await prisma.partyMember.findUnique({ where: { characterId: me.characterId }, include: { party: { include: { members: { include: { character: true } } } } } });
    if (!membership) return res.json(null);
    const party = membership.party;
    res.json({
      id: party.id,
      name: party.name,
      leaderId: party.leaderId,
      members: party.members.map((m) => ({ characterId: m.characterId, name: m.character.name, online: isOnline(m.characterId) })),
    });
  }),
);

socialRouter.post(
  '/party',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(30) }).parse(req.body);
    const me = await ctx(req.auth!.userId);
    const existing = await prisma.partyMember.findUnique({ where: { characterId: me.characterId } });
    if (existing) throw conflict('Leave your current party first');
    const party = await prisma.party.create({
      data: { name, leaderId: me.characterId, members: { create: { characterId: me.characterId } } },
      include: { members: { include: { character: true } } },
    });
    res.status(201).json({
      id: party.id,
      name: party.name,
      leaderId: party.leaderId,
      members: party.members.map((m) => ({ characterId: m.characterId, name: m.character.name, online: true })),
    });
  }),
);

socialRouter.post(
  '/party/join/:id',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const party = await prisma.party.findUnique({ where: { id: req.params.id }, include: { members: true } });
    if (!party) throw notFound('Party not found');
    if (party.members.length >= party.maxMembers) throw conflict('Party is full');
    const existing = await prisma.partyMember.findUnique({ where: { characterId: me.characterId } });
    if (existing) throw conflict('Leave your current party first');
    await prisma.partyMember.create({ data: { partyId: party.id, characterId: me.characterId } });
    res.json({ ok: true });
  }),
);

socialRouter.post(
  '/party/leave',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const membership = await prisma.partyMember.findUnique({ where: { characterId: me.characterId } });
    if (!membership) throw badRequest('You are not in a party');
    const party = await prisma.party.findUnique({ where: { id: membership.partyId }, include: { members: true } });
    await prisma.partyMember.delete({ where: { characterId: me.characterId } });
    if (party && party.leaderId === me.characterId) {
      await prisma.party.delete({ where: { id: party.id } }).catch(() => undefined);
    }
    res.json({ ok: true });
  }),
);

// ---------------- phone messages ----------------

socialRouter.get(
  '/messages',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    const rows = await prisma.message.findMany({
      where: { OR: [{ senderCharacterId: me.characterId }, { recipientCharacterId: me.characterId }] },
      include: { sender: true, recipient: true },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
    res.json(
      rows.map((m) => ({
        id: m.id,
        senderName: m.sender.name,
        recipientName: m.recipient.name,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        read: Boolean(m.readAt),
        incoming: m.recipientCharacterId === me.characterId,
      })),
    );
  }),
);

socialRouter.post(
  '/messages',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const input = messageSchema.parse(req.body);
    const me = await ctx(req.auth!.userId);
    if (input.toName.toLowerCase() === me.name.toLowerCase()) throw badRequest('You cannot message yourself');
    const target = await prisma.character.findFirst({ where: { name: { equals: input.toName, mode: 'insensitive' } } });
    if (!target) throw notFound('Player not found');

    const message = await prisma.message.create({
      data: { senderCharacterId: me.characterId, recipientCharacterId: target.id, body: input.body },
    });
    deliverMessage(target.id, {
      id: message.id,
      fromName: me.name,
      body: message.body,
      at: message.createdAt.getTime(),
    });
    res.status(201).json({ id: message.id, sentAt: message.createdAt.toISOString() });
  }),
);

socialRouter.post(
  '/messages/read',
  asyncHandler(async (req, res) => {
    const me = await ctx(req.auth!.userId);
    await prisma.message.updateMany({ where: { recipientCharacterId: me.characterId, readAt: null }, data: { readAt: new Date() } });
    res.json({ ok: true });
  }),
);

// ---------------- reports ----------------

socialRouter.post(
  '/reports',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const input = reportSchema.parse(req.body);
    const me = await ctx(req.auth!.userId);
    const target = input.targetCharacterId
      ? await prisma.character.findUnique({ where: { id: input.targetCharacterId } })
      : await prisma.character.findFirst({ where: { name: { equals: input.targetName, mode: 'insensitive' } } });

    const report = await prisma.report.create({
      data: {
        reporterUserId: req.auth!.userId,
        reporterCharacterId: me.characterId,
        targetCharacterId: target?.id ?? null,
        targetName: target?.name ?? input.targetName,
        category: input.category,
        reason: input.reason,
        chatLog: input.chatLog ?? null,
      },
    });
    res.status(201).json({ id: report.id, status: report.status });
  }),
);

socialRouter.get(
  '/players/online',
  asyncHandler(async (_req, res) => {
    const { onlinePlayers } = await import('../multiplayer/roomManager');
    res.json(onlinePlayers());
  }),
);
