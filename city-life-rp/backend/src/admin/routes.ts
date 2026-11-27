import { Router } from 'express';
import { z } from 'zod';
import type { AdminOverview, AdminSettings, UserRole } from '@city/shared';
import { adminAdjustSchema, adminBanSchema } from '@city/shared';
import { prisma, getSettings, invalidateSettingsCache, logServerEvent } from '../database/client';
import { asyncHandler, badRequest, conflict, notFound } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { audit, requirePermission, requireRole, roleAtLeast } from '../security/permissions';
import { adminLimiter } from '../security/rateLimit';
import { clientIp } from '../security/tokens';
import {
  broadcastAll,
  broadcastSystem,
  disconnectRoom,
  getOnlineCount,
  isOnline,
  listRoomCounts,
  loadRooms,
  updateRoomSettings,
} from '../multiplayer/roomManager';
import { kickCharacter, forceLogoutUser } from '../multiplayer/socketRegistry';
import { Ledger } from '../economy/service';
import { getIo } from '../http/runtime';
import { publicProfile } from '../players/service';
import { vehicleDto, propertyDto } from '../serializers';

export const adminRouter = Router();

adminRouter.use(authenticate, adminLimiter, requireRole('SUPPORT'));

const ip = (req: { headers: Record<string, unknown>; ip?: string }) => String(req.headers['x-forwarded-for'] ?? req.ip ?? 'unknown');

function pagination(req: { query: Record<string, unknown> }) {
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize ?? 20) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// ---------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------

adminRouter.get(
  '/stats/overview',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    await loadRooms();
    const today = startOfToday();
    const [
      totalUsers,
      registeredToday,
      activeToday,
      activeServers,
      totalVehicles,
      totalProperties,
      bannedAccounts,
      openReports,
      cashSum,
      bankSum,
      volume,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: today } } }),
      prisma.user.count({ where: { lastLoginAt: { gte: today } } }),
      prisma.gameServer.count({ where: { status: 'ONLINE' } }),
      prisma.vehicle.count(),
      prisma.property.count(),
      prisma.user.count({ where: { status: { in: ['BANNED', 'SUSPENDED'] } } }),
      prisma.report.count({ where: { status: { in: ['OPEN', 'REVIEWING'] } } }),
      prisma.account.aggregate({ _sum: { cash: true } }),
      prisma.bankAccount.aggregate({ _sum: { balance: true } }),
      prisma.transaction.aggregate({ _sum: { amount: true }, where: { createdAt: { gte: today } } }),
    ]);

    const rooms = listRoomCounts();
    const payload: AdminOverview = {
      totalUsers,
      registeredToday,
      activeToday,
      onlineNow: getOnlineCount(),
      activeServers,
      totalMoney: (cashSum._sum.cash ?? 0) + (bankSum._sum.balance ?? 0),
      transactionVolumeToday: volume._sum.amount ?? 0,
      totalVehicles,
      totalProperties,
      bannedAccounts,
      openReports,
      playersPerServer: rooms.map((r) => ({
        serverId: r.id,
        name: r.name,
        players: r.players,
        maxPlayers: r.maxPlayers,
        status: r.status,
      })),
    };
    res.json(payload);
  }),
);

adminRouter.get(
  '/stats/timeseries',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (req, res) => {
    const metric = String(req.query.metric ?? 'registrations');
    const days = Math.min(90, Math.max(2, Number(req.query.days ?? 14)));
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (days - 1));

    const buckets: Array<{ label: string; value: number }> = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      buckets.push({ label: d.toISOString().slice(5, 10), value: 0 });
    }
    const indexFor = (date: Date) => Math.floor((date.getTime() - since.getTime()) / 86_400_000);

    if (metric === 'transactions') {
      const rows = await prisma.transaction.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, amount: true } });
      for (const row of rows) {
        const idx = indexFor(row.createdAt);
        if (idx >= 0 && idx < buckets.length) buckets[idx].value += row.amount;
      }
    } else if (metric === 'logins') {
      const rows = await prisma.user.findMany({ where: { lastLoginAt: { gte: since } }, select: { lastLoginAt: true } });
      for (const row of rows) {
        if (!row.lastLoginAt) continue;
        const idx = indexFor(row.lastLoginAt);
        if (idx >= 0 && idx < buckets.length) buckets[idx].value += 1;
      }
    } else {
      const rows = await prisma.user.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } });
      for (const row of rows) {
        const idx = indexFor(row.createdAt);
        if (idx >= 0 && idx < buckets.length) buckets[idx].value += 1;
      }
    }
    res.json(buckets);
  }),
);

// ---------------------------------------------------------------
// Players
// ---------------------------------------------------------------

adminRouter.get(
  '/players',
  requirePermission('PLAYER_VIEW'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = pagination(req);
    const query = String(req.query.query ?? '').trim();
    const status = String(req.query.status ?? '');
    const where = {
      ...(query
        ? {
            OR: [
              { email: { contains: query, mode: 'insensitive' as const } },
              { nickname: { contains: query, mode: 'insensitive' as const } },
              { id: query.length === 36 ? query : undefined },
              { account: { character: { name: { contains: query, mode: 'insensitive' as const } } } },
            ].filter(Boolean) as object[],
          }
        : {}),
      ...(status && ['ACTIVE', 'SUSPENDED', 'BANNED'].includes(status) ? { status: status as 'ACTIVE' } : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: {
          account: { include: { bankAccount: true, character: { include: { jobAssignment: { include: { job: true } } } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      prisma.user.count({ where }),
    ]);

    res.json({
      rows: rows.map((u) => ({
        id: u.id,
        email: u.email,
        nickname: u.nickname,
        role: u.role,
        status: u.status,
        createdAt: u.createdAt.toISOString(),
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        cash: u.account?.cash ?? 0,
        bank: u.account?.bankAccount?.balance ?? 0,
        characterName: u.account?.character?.name ?? null,
        jobName: u.account?.character?.jobAssignment?.job.name ?? null,
        online: u.account?.character ? isOnline(u.account.character.id) : false,
      })),
      total,
      page,
      pageSize,
    });
  }),
);

adminRouter.get(
  '/players/:id',
  requirePermission('PLAYER_VIEW'),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      include: {
        account: {
          include: {
            bankAccount: true,
            character: { include: { jobAssignment: { include: { job: true } }, stats: true } },
          },
        },
        sessions: { orderBy: { createdAt: 'desc' }, take: 10 },
      },
    });
    if (!user) throw notFound('Player not found');
    const character = user.account?.character ?? null;

    const [vehicles, properties, inventory, transactions, bans, reports] = await Promise.all([
      character
        ? prisma.vehicle.findMany({ where: { ownerId: character.id }, include: { model: true } })
        : Promise.resolve([]),
      character ? prisma.property.findMany({ where: { ownerId: character.id }, include: { owner: true } }) : Promise.resolve([]),
      character ? prisma.inventoryItem.findMany({ where: { characterId: character.id } }) : Promise.resolve([]),
      user.account
        ? prisma.transaction.findMany({ where: { accountId: user.account.id }, orderBy: { createdAt: 'desc' }, take: 40 })
        : Promise.resolve([]),
      prisma.ban.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      character
        ? prisma.report.findMany({ where: { targetCharacterId: character.id }, orderBy: { createdAt: 'desc' }, take: 20 })
        : Promise.resolve([]),
    ]);

    res.json({
      player: {
        id: user.id,
        accountId: user.account?.id ?? null,
        email: user.email,
        nickname: user.nickname,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        cash: user.account?.cash ?? 0,
        bank: user.account?.bankAccount?.balance ?? 0,
        characterName: character?.name ?? null,
        jobName: character?.jobAssignment?.job.name ?? null,
        online: character ? isOnline(character.id) : false,
      },
      character: character
        ? {
            id: character.id,
            name: character.name,
            appearance: character.appearance,
            cash: user.account?.cash ?? 0,
            bank: user.account?.bankAccount?.balance ?? 0,
            level: user.account?.level ?? 1,
            xp: user.account?.xp ?? 0,
            health: character.health,
            position: { x: character.positionX, y: character.positionY, z: character.positionZ, rotationY: character.rotationY },
            job: character.jobAssignment ? { key: character.jobAssignment.job.key, name: character.jobAssignment.job.name, rank: character.jobAssignment.rank } : null,
            stats: character.stats
              ? {
                  distanceWalked: character.stats.distanceWalked,
                  distanceDriven: character.stats.distanceDriven,
                  missionsCompleted: character.stats.missionsCompleted,
                  moneyEarned: character.stats.moneyEarned,
                  moneySpent: character.stats.moneySpent,
                }
              : null,
          }
        : null,
      publicProfile: character ? await publicProfile(character.id) : null,
      vehicles: vehicles.map(vehicleDto),
      properties: properties.map((p) => propertyDto(p, character?.id ?? null)),
      inventory: inventory.map((i) => ({
        id: i.id,
        itemKey: i.itemKey,
        name: i.itemKey,
        category: 'ITEM',
        quantity: i.quantity,
        container: i.container,
        price: 0,
        description: '',
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        balanceBefore: t.balanceBefore,
        balanceAfter: t.balanceAfter,
        memo: t.memo,
        createdAt: t.createdAt.toISOString(),
      })),
      bans: bans.map((b) => ({
        id: b.id,
        type: b.type,
        reason: b.reason,
        createdAt: b.createdAt.toISOString(),
        expiresAt: b.expiresAt?.toISOString() ?? null,
        liftedAt: b.liftedAt?.toISOString() ?? null,
      })),
      reports: reports.map((r) => ({ id: r.id, category: r.category, status: r.status, reason: r.reason, createdAt: r.createdAt.toISOString() })),
      sessions: user.sessions.map((s) => ({
        id: s.id,
        ip: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        revokedAt: s.revokedAt?.toISOString() ?? null,
      })),
      adminNote: user.adminNote,
    });
  }),
);

adminRouter.post(
  '/players/:id/ban',
  requirePermission('PLAYER_BAN'),
  asyncHandler(async (req, res) => {
    const input = adminBanSchema.parse(req.body);
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, include: { account: { include: { character: true } } } });
    if (!target) throw notFound('Player not found');
    if (roleAtLeast(target.role as UserRole, 'ADMIN')) throw badRequest('Administrators cannot be banned from this panel');

    const expiresAt = input.type === 'TEMPORARY' ? new Date(Date.now() + (input.hours ?? 24) * 3600_000) : null;
    await prisma.$transaction([
      prisma.user.update({
        where: { id: target.id },
        data: {
          status: input.type === 'PERMANENT' ? 'BANNED' : 'SUSPENDED',
          banReason: input.reason,
          banExpiresAt: expiresAt,
        },
      }),
      prisma.ban.create({
        data: {
          userId: target.id,
          adminUserId: req.auth!.userId,
          type: input.type,
          reason: input.reason,
          expiresAt,
        },
      }),
      prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    if (target.account?.character) {
      kickCharacter(target.account.character.id, `Account ${input.type === 'PERMANENT' ? 'banned' : 'suspended'}: ${input.reason}`);
      forceLogoutUser(target.id, input.reason);
    }

    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'PLAYER_BAN',
      targetType: 'USER',
      targetId: target.id,
      reason: input.reason,
      payload: { type: input.type, hours: input.hours ?? null, expiresAt },
      ip: ip(req),
    });
    res.json({ ok: true, status: input.type === 'PERMANENT' ? 'BANNED' : 'SUSPENDED', expiresAt });
  }),
);

adminRouter.post(
  '/players/:id/unban',
  requirePermission('PLAYER_UNBAN'),
  asyncHandler(async (req, res) => {
    const reason = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body).reason;
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw notFound('Player not found');
    await prisma.$transaction([
      prisma.user.update({ where: { id: target.id }, data: { status: 'ACTIVE', banReason: null, banExpiresAt: null } }),
      prisma.ban.updateMany({ where: { userId: target.id, liftedAt: null }, data: { liftedAt: new Date(), liftedByUserId: req.auth!.userId } }),
    ]);
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'PLAYER_UNBAN',
      targetType: 'USER',
      targetId: target.id,
      reason,
      ip: ip(req),
    });
    res.json({ ok: true, status: 'ACTIVE' });
  }),
);

adminRouter.post(
  '/players/:id/kick',
  requirePermission('PLAYER_KICK'),
  asyncHandler(async (req, res) => {
    const reason = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body).reason;
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, include: { account: { include: { character: true } } } });
    if (!target) throw notFound('Player not found');
    if (!target.account?.character) throw badRequest('That player has no character');
    kickCharacter(target.account.character.id, reason);
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'PLAYER_KICK',
      targetType: 'CHARACTER',
      targetId: target.account.character.id,
      reason,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/players/:id/force-logout',
  requirePermission('PLAYER_FORCE_LOGOUT'),
  asyncHandler(async (req, res) => {
    const target = await prisma.user.findUnique({ where: { id: req.params.id }, include: { account: { include: { character: true } } } });
    if (!target) throw notFound('Player not found');
    await prisma.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    forceLogoutUser(target.id, 'Signed out by an administrator');
    if (target.account?.character) kickCharacter(target.account.character.id, 'Signed out by an administrator');
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'PLAYER_FORCE_LOGOUT',
      targetType: 'USER',
      targetId: target.id,
      reason: 'Administrative sign-out',
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

adminRouter.patch(
  '/players/:id',
  requirePermission('PLAYER_RENAME'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        nickname: z
          .string()
          .trim()
          .min(3)
          .max(20)
          .regex(/^[A-Za-z0-9_]+$/)
          .optional(),
        characterName: z
          .string()
          .trim()
          .min(3)
          .max(20)
          .regex(/^[A-Za-z0-9_]+$/)
          .optional(),
        adminNote: z.string().max(2000).optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);

    const target = await prisma.user.findUnique({ where: { id: req.params.id }, include: { account: { include: { character: true } } } });
    if (!target) throw notFound('Player not found');

    if (input.nickname) {
      const taken = await prisma.user.findFirst({ where: { nickname: { equals: input.nickname, mode: 'insensitive' }, id: { not: target.id } } });
      if (taken) throw conflict('Nickname already taken');
    }
    if (input.characterName && target.account?.character) {
      const taken = await prisma.character.findFirst({ where: { name: { equals: input.characterName, mode: 'insensitive' }, id: { not: target.account.character.id } } });
      if (taken) throw conflict('Character name already taken');
    }

    await prisma.user.update({
      where: { id: target.id },
      data: {
        nickname: input.nickname ?? undefined,
        adminNote: input.adminNote ?? undefined,
      },
    });
    if (input.characterName && target.account?.character) {
      await prisma.character.update({ where: { id: target.account.character.id }, data: { name: input.characterName } });
    }

    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: input.nickname || input.characterName ? 'PLAYER_RENAME' : 'PLAYER_NOTE',
      targetType: 'USER',
      targetId: target.id,
      payload: { nickname: input.nickname ?? null, characterName: input.characterName ?? null, adminNote: input.adminNote ?? null },
      reason: input.reason,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Economy
// ---------------------------------------------------------------

adminRouter.get(
  '/economy/transactions',
  requirePermission('ECONOMY_VIEW'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = pagination(req);
    const query = String(req.query.query ?? '').trim();
    const type = String(req.query.type ?? '');
    const where = {
      ...(type ? { type: type as never } : {}),
      ...(query
        ? {
            OR: [
              { accountId: query.length === 36 ? query : undefined },
              { memo: { contains: query, mode: 'insensitive' as const } },
            ].filter(Boolean) as object[],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.transaction.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.transaction.count({ where }),
    ]);
    res.json({
      rows: rows.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        type: t.type,
        amount: t.amount,
        balanceBefore: t.balanceBefore,
        balanceAfter: t.balanceAfter,
        currency: t.currency,
        memo: t.memo,
        adminUserId: t.adminUserId,
        createdAt: t.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    });
  }),
);

adminRouter.post(
  '/economy/adjust',
  requirePermission('ECONOMY_ADJUST'),
  asyncHandler(async (req, res) => {
    const input = adminAdjustSchema.parse(req.body);
    const result = await adminAdjust({ userId: req.auth!.userId, role: req.auth!.role, ip: ip(req) }, input);
    res.json(result);
  }),
);

adminRouter.get(
  '/economy/suspicious',
  requirePermission('ECONOMY_VIEW'),
  asyncHandler(async (_req, res) => {
    // Heuristic: transfers above 50k or repeats of the same amount within 10 minutes.
    const rows = await prisma.transaction.findMany({
      where: {
        OR: [{ amount: { gte: 50_000 } }, { type: 'ADMIN_ADJUST' }],
        createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(
      rows.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        accountId: t.accountId,
        memo: t.memo,
        reason: t.amount >= 50_000 ? 'Large amount' : 'Manual adjustment',
        createdAt: t.createdAt.toISOString(),
      })),
    );
  }),
);

// ---------------------------------------------------------------
// Servers
// ---------------------------------------------------------------

adminRouter.get(
  '/servers',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    await loadRooms();
    const servers = await prisma.gameServer.findMany({ orderBy: { createdAt: 'asc' } });
    const live = new Map(listRoomCounts().map((r) => [r.id, r]));
    res.json(
      servers.map((s) => ({
        id: s.id,
        name: s.name,
        region: s.region,
        description: s.description,
        maxPlayers: live.get(s.id)?.maxPlayers ?? s.maxPlayers,
        status: live.get(s.id)?.status ?? s.status,
        players: live.get(s.id)?.players ?? 0,
        motd: s.motd,
        isPublic: s.isPublic,
        createdAt: s.createdAt.toISOString(),
      })),
    );
  }),
);

adminRouter.patch(
  '/servers/:id',
  requirePermission('SERVER_UPDATE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        maxPlayers: z.number().int().min(2).max(200).optional(),
        status: z.enum(['ONLINE', 'MAINTENANCE', 'OFFLINE']).optional(),
        motd: z.string().max(200).nullable().optional(),
        description: z.string().max(200).optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);

    const server = await prisma.gameServer.findUnique({ where: { id: req.params.id } });
    if (!server) throw notFound('Server not found');
    const room = await updateRoomSettings(server.id, { maxPlayers: input.maxPlayers, status: input.status, motd: input.motd });
    if (input.description !== undefined) {
      await prisma.gameServer.update({ where: { id: server.id }, data: { description: input.description } });
    }
    if (input.motd) broadcastSystem(server.id, getIo(), `Server notice: ${input.motd}`);

    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'SERVER_UPDATE',
      targetType: 'SERVER',
      targetId: server.id,
      payload: { ...input, livePlayers: room.players.size },
      reason: input.reason,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

adminRouter.post(
  '/servers/:id/restart',
  requirePermission('SERVER_RESTART'),
  asyncHandler(async (req, res) => {
    const reason = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body).reason;
    const affected = disconnectRoom(req.params.id, getIo(), `Server restarting: ${reason}`);
    await logServerEvent(req.params.id, 'WARN', `Restart requested by ${req.auth!.userId}`, { reason });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'SERVER_RESTART',
      targetType: 'SERVER',
      targetId: req.params.id,
      payload: { affected },
      reason,
      ip: ip(req),
    });
    res.json({ ok: true, affected });
  }),
);

adminRouter.post(
  '/servers/:id/broadcast',
  requirePermission('SERVER_BROADCAST'),
  asyncHandler(async (req, res) => {
    const { message, reason } = z
      .object({ message: z.string().trim().min(3).max(240), reason: z.string().trim().min(3).max(300) })
      .parse(req.body);
    const delivered = broadcastSystem(req.params.id, getIo(), message);
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'SERVER_BROADCAST',
      targetType: 'SERVER',
      targetId: req.params.id,
      payload: { message, delivered },
      reason,
      ip: ip(req),
    });
    res.json({ ok: true, delivered });
  }),
);

adminRouter.post(
  '/announcements/broadcast',
  requirePermission('ANNOUNCEMENT_MANAGE'),
  asyncHandler(async (req, res) => {
    const { message } = z.object({ message: z.string().trim().min(3).max(240) }).parse(req.body);
    broadcastAll(getIo(), message);
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------

adminRouter.get(
  '/vehicles',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = pagination(req);
    const query = String(req.query.query ?? '').trim();
    const where = query
      ? { OR: [{ plate: { contains: query, mode: 'insensitive' as const } }, { modelKey: { contains: query, mode: 'insensitive' as const } }] }
      : {};
    const [rows, total] = await Promise.all([
      prisma.vehicle.findMany({ where, include: { model: true, owner: true }, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.vehicle.count({ where }),
    ]);
    res.json({ rows: rows.map((v) => ({ ...vehicleDto(v), ownerName: v.owner?.name ?? null })), total, page, pageSize });
  }),
);

adminRouter.get(
  '/vehicle-models',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    res.json(await prisma.vehicleModel.findMany({ orderBy: { price: 'asc' } }));
  }),
);

adminRouter.patch(
  '/vehicle-models/:key',
  requirePermission('VEHICLE_UPDATE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        price: z.number().int().min(0).max(10_000_000).optional(),
        enabled: z.boolean().optional(),
        name: z.string().trim().min(2).max(40).optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const updated = await prisma.vehicleModel.update({
      where: { key: req.params.key },
      data: { price: input.price, enabled: input.enabled, name: input.name },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'VEHICLE_UPDATE',
      targetType: 'VEHICLE_MODEL',
      targetId: updated.key,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.json(updated);
  }),
);

adminRouter.post(
  '/vehicles/:id/remove',
  requirePermission('VEHICLE_UPDATE'),
  asyncHandler(async (req, res) => {
    const reason = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body).reason;
    const vehicle = await prisma.vehicle.findUnique({ where: { id: req.params.id } });
    if (!vehicle) throw notFound('Vehicle not found');
    await prisma.$transaction([
      prisma.vehicleOwnership.updateMany({ where: { vehicleId: vehicle.id, releasedAt: null }, data: { releasedAt: new Date() } }),
      prisma.vehicle.delete({ where: { id: vehicle.id } }),
    ]);
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'VEHICLE_UPDATE',
      targetType: 'VEHICLE',
      targetId: vehicle.id,
      payload: { plate: vehicle.plate, modelKey: vehicle.modelKey },
      reason,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------

adminRouter.get(
  '/jobs',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    const jobs = await prisma.job.findMany({ include: { assignments: true }, orderBy: { category: 'asc' } });
    res.json(
      jobs.map((j) => ({
        id: j.id,
        key: j.key,
        name: j.name,
        category: j.category,
        description: j.description,
        basePay: j.basePay,
        maxSlots: j.maxSlots,
        missionType: j.missionType,
        enabled: j.enabled,
        employees: j.assignments.length,
      })),
    );
  }),
);

adminRouter.post(
  '/jobs',
  requirePermission('JOB_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        key: z.string().trim().min(2).max(32).regex(/^[A-Z_]+$/),
        name: z.string().trim().min(2).max(60),
        category: z.enum(['GENERAL', 'PUBLIC']).default('GENERAL'),
        description: z.string().trim().max(300).default(''),
        basePay: z.number().int().min(0).max(100_000),
        maxSlots: z.number().int().min(1).max(200),
        missionType: z.string().trim().min(2).max(32),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const job = await prisma.job.create({
      data: {
        key: input.key,
        name: input.name,
        category: input.category,
        description: input.description,
        basePay: input.basePay,
        maxSlots: input.maxSlots,
        missionType: input.missionType,
      },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'JOB_MANAGE',
      targetType: 'JOB',
      targetId: job.id,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.status(201).json(job);
  }),
);

adminRouter.patch(
  '/jobs/:id',
  requirePermission('JOB_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(2).max(60).optional(),
        description: z.string().trim().max(300).optional(),
        basePay: z.number().int().min(0).max(100_000).optional(),
        maxSlots: z.number().int().min(1).max(200).optional(),
        enabled: z.boolean().optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const job = await prisma.job.update({
      where: { id: req.params.id },
      data: { name: input.name, description: input.description, basePay: input.basePay, maxSlots: input.maxSlots, enabled: input.enabled },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'JOB_MANAGE',
      targetType: 'JOB',
      targetId: job.id,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.json(job);
  }),
);

adminRouter.delete(
  '/jobs/:id',
  requirePermission('JOB_MANAGE'),
  asyncHandler(async (req, res) => {
    const reason = String(req.query.reason ?? 'Administrative removal');
    await prisma.job.delete({ where: { id: req.params.id } });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'JOB_MANAGE',
      targetType: 'JOB',
      targetId: req.params.id,
      reason,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Properties
// ---------------------------------------------------------------

adminRouter.get(
  '/properties',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    const rows = await prisma.property.findMany({ include: { owner: true }, orderBy: { price: 'asc' } });
    res.json(rows.map((p) => ({ ...propertyDto(p, null), ownerName: p.owner?.name ?? null })));
  }),
);

adminRouter.patch(
  '/properties/:id',
  requirePermission('PROPERTY_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        price: z.number().int().min(0).max(50_000_000).optional(),
        rentPrice: z.number().int().min(0).max(1_000_000).optional(),
        forSale: z.boolean().optional(),
        forRent: z.boolean().optional(),
        ownerId: z.string().uuid().nullable().optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const updated = await prisma.property.update({
      where: { id: req.params.id },
      data: { price: input.price, rentPrice: input.rentPrice, forSale: input.forSale, forRent: input.forRent, ownerId: input.ownerId },
      include: { owner: true },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'PROPERTY_MANAGE',
      targetType: 'PROPERTY',
      targetId: updated.id,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.json(propertyDto(updated, null));
  }),
);

// ---------------------------------------------------------------
// Items
// ---------------------------------------------------------------

adminRouter.get(
  '/items',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    res.json(await prisma.item.findMany({ orderBy: { category: 'asc' } }));
  }),
);

adminRouter.post(
  '/items',
  requirePermission('ITEM_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        key: z.string().trim().min(2).max(40),
        name: z.string().trim().min(2).max(60),
        category: z.string().trim().min(2).max(30),
        price: z.number().int().min(0).max(1_000_000),
        description: z.string().trim().max(300).default(''),
        stackable: z.boolean().default(true),
        enabled: z.boolean().default(true),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const item = await prisma.item.create({ data: input });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ITEM_MANAGE',
      targetType: 'ITEM',
      targetId: item.id,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.status(201).json(item);
  }),
);

adminRouter.patch(
  '/items/:id',
  requirePermission('ITEM_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z.string().trim().min(2).max(60).optional(),
        price: z.number().int().min(0).max(1_000_000).optional(),
        description: z.string().trim().max(300).optional(),
        enabled: z.boolean().optional(),
        category: z.string().trim().min(2).max(30).optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);
    const item = await prisma.item.update({
      where: { id: req.params.id },
      data: { name: input.name, price: input.price, description: input.description, enabled: input.enabled, category: input.category },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ITEM_MANAGE',
      targetType: 'ITEM',
      targetId: item.id,
      payload: input,
      reason: input.reason,
      ip: ip(req),
    });
    res.json(item);
  }),
);

adminRouter.delete(
  '/items/:id',
  requirePermission('ITEM_MANAGE'),
  asyncHandler(async (req, res) => {
    await prisma.item.delete({ where: { id: req.params.id } });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ITEM_MANAGE',
      targetType: 'ITEM',
      targetId: req.params.id,
      reason: String(req.query.reason ?? 'Administrative removal'),
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Reports
// ---------------------------------------------------------------

adminRouter.get(
  '/reports',
  requirePermission('REPORT_RESOLVE'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = pagination(req);
    const status = String(req.query.status ?? '');
    const where = status && ['OPEN', 'REVIEWING', 'RESOLVED', 'REJECTED'].includes(status) ? { status: status as 'OPEN' } : {};
    const [rows, total] = await Promise.all([
      prisma.report.findMany({ where, include: { reporterChar: true, targetChar: true }, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.report.count({ where }),
    ]);
    res.json({
      rows: rows.map((r) => ({
        id: r.id,
        targetName: r.targetName,
        targetCharacterId: r.targetCharacterId,
        reporterName: r.reporterChar?.name ?? 'unknown',
        category: r.category,
        reason: r.reason,
        chatLog: r.chatLog,
        status: r.status,
        resolution: r.resolution,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    });
  }),
);

adminRouter.post(
  '/reports/:id/resolve',
  requirePermission('REPORT_RESOLVE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        status: z.enum(['REVIEWING', 'RESOLVED', 'REJECTED']),
        resolution: z.string().trim().min(3).max(1000),
      })
      .parse(req.body);
    const report = await prisma.report.update({
      where: { id: req.params.id },
      data: {
        status: input.status,
        resolution: input.resolution,
        handledByUserId: req.auth!.userId,
        resolvedAt: input.status === 'RESOLVED' || input.status === 'REJECTED' ? new Date() : null,
      },
    });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'REPORT_RESOLVE',
      targetType: 'REPORT',
      targetId: report.id,
      payload: { status: input.status, target: report.targetName },
      reason: input.resolution,
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------

adminRouter.get(
  '/announcements',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    res.json(await prisma.announcement.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }));
  }),
);

adminRouter.post(
  '/announcements',
  requirePermission('ANNOUNCEMENT_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(3).max(5000),
        level: z.enum(['INFO', 'URGENT', 'MAINTENANCE']).default('INFO'),
      })
      .parse(req.body);
    const announcement = await prisma.announcement.create({
      data: { title: input.title, body: input.body, level: input.level, createdByUserId: req.auth!.userId },
    });
    broadcastAll(getIo(), `${input.level === 'URGENT' ? '[URGENT] ' : ''}${input.title}`);
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ANNOUNCEMENT_MANAGE',
      targetType: 'ANNOUNCEMENT',
      targetId: announcement.id,
      payload: input,
      reason: 'Announcement published',
      ip: ip(req),
    });
    res.status(201).json(announcement);
  }),
);

adminRouter.patch(
  '/announcements/:id',
  requirePermission('ANNOUNCEMENT_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        title: z.string().trim().min(3).max(120).optional(),
        body: z.string().trim().min(3).max(5000).optional(),
        level: z.enum(['INFO', 'URGENT', 'MAINTENANCE']).optional(),
        active: z.boolean().optional(),
      })
      .parse(req.body);
    const announcement = await prisma.announcement.update({ where: { id: req.params.id }, data: input });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ANNOUNCEMENT_MANAGE',
      targetType: 'ANNOUNCEMENT',
      targetId: announcement.id,
      payload: input,
      reason: 'Announcement updated',
      ip: ip(req),
    });
    res.json(announcement);
  }),
);

adminRouter.delete(
  '/announcements/:id',
  requirePermission('ANNOUNCEMENT_MANAGE'),
  asyncHandler(async (req, res) => {
    await prisma.announcement.delete({ where: { id: req.params.id } });
    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'ANNOUNCEMENT_MANAGE',
      targetType: 'ANNOUNCEMENT',
      targetId: req.params.id,
      reason: 'Announcement deleted',
      ip: ip(req),
    });
    res.json({ ok: true });
  }),
);

// ---------------------------------------------------------------
// Audit log (read-only by design)
// ---------------------------------------------------------------

adminRouter.get(
  '/audit',
  requirePermission('AUDIT_VIEW'),
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = pagination(req);
    const query = String(req.query.query ?? '').trim();
    const action = String(req.query.action ?? '').trim();
    const where = {
      ...(action ? { action } : {}),
      ...(query
        ? {
            OR: [
              { adminUser: { nickname: { contains: query, mode: 'insensitive' as const } } },
              { targetId: { contains: query, mode: 'insensitive' as const } },
              { reason: { contains: query, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.adminAuditLog.findMany({ where, include: { adminUser: true }, orderBy: { createdAt: 'desc' }, skip, take }),
      prisma.adminAuditLog.count({ where }),
    ]);
    res.json({
      rows: rows.map((r) => ({
        id: r.id,
        adminNickname: r.adminUser.nickname,
        adminRole: r.adminRole,
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason,
        success: r.success,
        ip: r.ip,
        createdAt: r.createdAt.toISOString(),
        payload: r.payload,
      })),
      total,
      page,
      pageSize,
    });
  }),
);

// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------

adminRouter.get(
  '/settings',
  requirePermission('ADMIN_DASHBOARD_VIEW'),
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const payload: AdminSettings = {
      maxPlayersDefault: settings.maxPlayersDefault,
      startingCash: settings.startingCash,
      startingBank: settings.startingBank,
      baseSalaryMultiplier: settings.baseSalaryMultiplier,
      registrationOpen: settings.registrationOpen,
      maintenanceMode: settings.maintenanceMode,
      economyEnabled: settings.economyEnabled,
      pvpEnabled: settings.pvpEnabled,
      taxRate: settings.taxRate,
      eventBanner: settings.eventBanner,
    };
    res.json(payload);
  }),
);

adminRouter.patch(
  '/settings',
  requirePermission('SETTINGS_MANAGE'),
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        maxPlayersDefault: z.number().int().min(2).max(200).optional(),
        startingCash: z.number().int().min(0).max(1_000_000).optional(),
        startingBank: z.number().int().min(0).max(1_000_000).optional(),
        baseSalaryMultiplier: z.number().min(0.1).max(10).optional(),
        registrationOpen: z.boolean().optional(),
        maintenanceMode: z.boolean().optional(),
        economyEnabled: z.boolean().optional(),
        pvpEnabled: z.boolean().optional(),
        taxRate: z.number().min(0).max(0.5).optional(),
        eventBanner: z.string().max(200).nullable().optional(),
        reason: z.string().trim().min(3).max(300),
      })
      .parse(req.body);

    const { reason, ...data } = input;
    await getSettings();
    const updated = await prisma.gameSettings.update({ where: { id: 1 }, data });
    invalidateSettingsCache();

    if (data.maintenanceMode !== undefined) {
      broadcastAll(getIo(), data.maintenanceMode ? 'The city is entering maintenance mode.' : 'Maintenance complete. Welcome back!');
    }

    await audit({
      adminUserId: req.auth!.userId,
      adminRole: req.auth!.role,
      action: 'SETTINGS_MANAGE',
      targetType: 'SETTINGS',
      targetId: '1',
      payload: data,
      reason,
      ip: ip(req),
    });
    res.json({
      maxPlayersDefault: updated.maxPlayersDefault,
      startingCash: updated.startingCash,
      startingBank: updated.startingBank,
      baseSalaryMultiplier: updated.baseSalaryMultiplier,
      registrationOpen: updated.registrationOpen,
      maintenanceMode: updated.maintenanceMode,
      economyEnabled: updated.economyEnabled,
      pvpEnabled: updated.pvpEnabled,
      taxRate: updated.taxRate,
      eventBanner: updated.eventBanner,
    });
  }),
);

// expose the ledger helper for the admin economy adjust endpoint
async function adminAdjust(
  admin: { userId: string; role: UserRole; ip: string },
  input: { accountId: string; target: 'cash' | 'bank'; amount: number; reason: string },
) {
  const { adminAdjust: adjust } = await import('../economy/service');
  return adjust(admin, input);
}

export { Ledger as AdminLedger };
