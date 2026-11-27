import type { Prisma } from '@prisma/client';
import type { TransactionType } from '@prisma/client';
import { prisma, getSettings } from '../database/client';
import { badRequest, conflict, notFound } from '../security/errors';
import { MAX_TRANSFER } from '@city/shared';

type Tx = Prisma.TransactionClient;

export class Ledger {
  /** Cash lives on Account.cash; bank balance lives on BankAccount.balance. */
  static async accountIdForUser(userId: string) {
    const account = await prisma.account.findUnique({ where: { userId }, select: { id: true } });
    if (!account) throw notFound('Game account not found');
    return account.id;
  }

  static async snapshot(userId: string) {
    const account = await prisma.account.findUnique({
      where: { userId },
      include: { bankAccount: true, character: true },
    });
    if (!account) throw notFound('Game account not found');
    return {
      accountId: account.id,
      characterId: account.character?.id ?? null,
      cash: account.cash,
      bank: account.bankAccount?.balance ?? 0,
      loanRemaining: account.bankAccount?.loanRemaining ?? 0,
    };
  }

  static async record(
    tx: Tx,
    input: {
      accountId: string;
      characterId?: string | null;
      type: TransactionType;
      amount: number;
      balanceBefore: number;
      balanceAfter: number;
      currency?: 'CASH' | 'BANK';
      memo?: string;
      relatedAccountId?: string | null;
      adminUserId?: string | null;
    },
  ) {
    await tx.transaction.create({
      data: {
        accountId: input.accountId,
        characterId: input.characterId ?? null,
        type: input.type,
        amount: input.amount,
        balanceBefore: input.balanceBefore,
        balanceAfter: input.balanceAfter,
        currency: input.currency ?? 'BANK',
        memo: input.memo ?? null,
        relatedAccountId: input.relatedAccountId ?? null,
        adminUserId: input.adminUserId ?? null,
      },
    });
  }

  static async addCash(tx: Tx, accountId: string, delta: number, type: TransactionType, memo: string) {
    if (!Number.isInteger(delta) || delta === 0) throw badRequest('Invalid amount');
    if (delta < 0) {
      const updated = await tx.account.updateMany({ where: { id: accountId, cash: { gte: -delta } }, data: { cash: { increment: delta } } });
      if (updated.count === 0) throw conflict('Not enough cash');
    } else {
      await tx.account.update({ where: { id: accountId }, data: { cash: { increment: delta } } });
    }
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId }, include: { character: true } });
    await this.record(tx, {
      accountId,
      characterId: account.character?.id,
      type,
      amount: Math.abs(delta),
      balanceBefore: account.cash - delta,
      balanceAfter: account.cash,
      currency: 'CASH',
      memo,
    });
    return account.cash;
  }

  static async addBank(tx: Tx, accountId: string, delta: number, type: TransactionType, memo: string) {
    if (!Number.isInteger(delta) || delta === 0) throw badRequest('Invalid amount');
    const bank = await tx.bankAccount.findUnique({ where: { accountId } });
    if (!bank) throw notFound('Bank account not found');
    if (delta < 0) {
      const updated = await tx.bankAccount.updateMany({
        where: { accountId, balance: { gte: -delta } },
        data: { balance: { increment: delta } },
      });
      if (updated.count === 0) throw conflict('Insufficient bank balance');
    } else {
      await tx.bankAccount.update({ where: { accountId }, data: { balance: { increment: delta } } });
    }
    const updated = await tx.bankAccount.findUniqueOrThrow({ where: { accountId } });
    const account = await tx.account.findUniqueOrThrow({ where: { id: accountId }, include: { character: true } });
    await this.record(tx, {
      accountId,
      characterId: account.character?.id,
      type,
      amount: Math.abs(delta),
      balanceBefore: updated.balance - delta,
      balanceAfter: updated.balance,
      currency: 'BANK',
      memo,
    });
    return updated.balance;
  }
}

export async function deposit(userId: string, amount: number) {
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  return prisma.$transaction(async (tx) => {
    await Ledger.addCash(tx, account.id, -amount, 'DEPOSIT', 'Cash deposit');
    await Ledger.addBank(tx, account.id, amount, 'DEPOSIT', 'Cash deposit');
    return Ledger.snapshot(userId);
  });
}

export async function withdraw(userId: string, amount: number) {
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  return prisma.$transaction(async (tx) => {
    await Ledger.addBank(tx, account.id, -amount, 'WITHDRAW', 'ATM withdrawal');
    await Ledger.addCash(tx, account.id, amount, 'WITHDRAW', 'ATM withdrawal');
    return Ledger.snapshot(userId);
  });
}

export async function transfer(userId: string, toName: string, amount: number, memo?: string) {
  if (amount > MAX_TRANSFER) throw badRequest('Transfer amount too large');
  const settings = await getSettings();
  if (!settings.economyEnabled) throw badRequest('Economy is currently disabled');
  const from = await prisma.account.findUnique({ where: { userId }, include: { character: true } });
  if (!from) throw notFound('Game account not found');
  if (from.character && from.character.name.toLowerCase() === toName.toLowerCase()) throw badRequest('You cannot transfer to yourself');

  const target = await prisma.character.findFirst({
    where: { name: { equals: toName, mode: 'insensitive' } },
    include: { account: true },
  });
  if (!target || !target.account) throw notFound('Recipient not found');

  return prisma.$transaction(async (tx) => {
    await Ledger.addBank(tx, from.id, -amount, 'TRANSFER_OUT', memo ?? `Transfer to ${target.name}`);
    await Ledger.addBank(tx, target.account!.id, amount, 'TRANSFER_IN', memo ?? `Transfer from ${from.character?.name ?? 'player'}`);
    await tx.transaction.updateMany({
      where: { accountId: from.id, type: 'TRANSFER_OUT' },
      data: { relatedAccountId: target.account!.id },
    });
    return { ...(await Ledger.snapshot(userId)), recipient: target.name };
  });
}

export async function takeLoan(userId: string, amount: number) {
  const settings = await getSettings();
  if (!settings.economyEnabled) throw badRequest('Economy is currently disabled');
  if (amount < 500) throw badRequest('Minimum loan is 500');
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  const bank = await prisma.bankAccount.findUnique({ where: { accountId: account.id } });
  if (!bank) throw notFound('Bank account not found');
  if (bank.loanRemaining + amount > 50_000) throw badRequest('Loan limit is 50,000 per account');
  if (bank.loanRemaining > 0) throw badRequest('Repay your current loan before taking another');

  return prisma.$transaction(async (tx) => {
    await tx.bankAccount.update({
      where: { accountId: account.id },
      data: {
        balance: { increment: amount },
        loanPrincipal: amount,
        loanRemaining: amount,
        loanDueAt: new Date(Date.now() + 7 * 24 * 3600_000),
      },
    });
    await Ledger.record(tx, {
      accountId: account.id,
      type: 'LOAN_DISBURSE',
      amount,
      balanceBefore: bank.balance,
      balanceAfter: bank.balance + amount,
      memo: 'Bank loan disbursement (5% interest, 7 day term)',
    });
    return Ledger.snapshot(userId);
  });
}

export async function repayLoan(userId: string, amount: number) {
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  const bank = await prisma.bankAccount.findUnique({ where: { accountId: account.id } });
  if (!bank) throw notFound('Bank account not found');
  if (bank.loanRemaining <= 0) throw badRequest('You have no outstanding loan');
  const payment = Math.min(amount, bank.loanRemaining);
  return prisma.$transaction(async (tx) => {
    await Ledger.addBank(tx, account.id, -payment, 'LOAN_REPAY', 'Loan repayment');
    const updated = await tx.bankAccount.update({
      where: { accountId: account.id },
      data: {
        loanRemaining: { decrement: payment },
        loanPrincipal: bank.loanRemaining - payment <= 0 ? 0 : undefined,
        loanDueAt: bank.loanRemaining - payment <= 0 ? null : undefined,
      },
    });
    return { ...(await Ledger.snapshot(userId)), loanRemaining: updated.loanRemaining };
  });
}

export async function listTransactions(userId: string, page = 1, pageSize = 25) {
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.transaction.count({ where: { accountId: account.id } }),
  ]);
  return {
    rows: rows.map((t) => ({
      id: t.id,
      type: t.type,
      amount: t.amount,
      balanceBefore: t.balanceBefore,
      balanceAfter: t.balanceAfter,
      memo: t.memo,
      currency: t.currency,
      createdAt: t.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  };
}

/** Admin-only adjustment with a mandatory reason and immutable audit trail. */
export async function adminAdjust(
  admin: { userId: string; role: 'SUPER_ADMIN' | 'ADMIN' | 'MODERATOR' | 'SUPPORT' | 'PLAYER'; ip: string },
  input: { accountId: string; target: 'cash' | 'bank'; amount: number; reason: string },
) {
  const account = await prisma.account.findUnique({ where: { id: input.accountId }, include: { bankAccount: true, character: true } });
  if (!account) throw notFound('Account not found');
  if (input.target === 'cash' && account.cash + input.amount < 0) throw badRequest('Adjustment would make cash negative');
  if (input.target === 'bank' && (account.bankAccount?.balance ?? 0) + input.amount < 0) {
    throw badRequest('Adjustment would make bank balance negative');
  }

  const result = await prisma.$transaction(async (tx) => {
    if (input.target === 'cash') {
      const before = account.cash;
      const after = before + input.amount;
      await tx.account.update({ where: { id: account.id }, data: { cash: after } });
      await Ledger.record(tx, {
        accountId: account.id,
        characterId: account.character?.id,
        type: 'ADMIN_ADJUST',
        amount: Math.abs(input.amount),
        balanceBefore: before,
        balanceAfter: after,
        currency: 'CASH',
        memo: `Admin adjustment: ${input.reason}`,
        adminUserId: admin.userId,
      });
      return { before, after, target: 'cash' as const };
    }
    const before = account.bankAccount?.balance ?? 0;
    const after = before + input.amount;
    await tx.bankAccount.update({ where: { accountId: account.id }, data: { balance: after } });
    await Ledger.record(tx, {
      accountId: account.id,
      characterId: account.character?.id,
      type: 'ADMIN_ADJUST',
      amount: Math.abs(input.amount),
      balanceBefore: before,
      balanceAfter: after,
      currency: 'BANK',
      memo: `Admin adjustment: ${input.reason}`,
      adminUserId: admin.userId,
    });
    return { before, after, target: 'bank' as const };
  });

  await prisma.adminAuditLog.create({
    data: {
      adminUserId: admin.userId,
      adminRole: admin.role,
      action: 'ECONOMY_ADJUST',
      targetType: 'ACCOUNT',
      targetId: account.id,
      payload: { ...result, delta: input.amount, characterName: account.character?.name ?? null } as never,
      reason: input.reason,
      ip: admin.ip,
    },
  });
  return result;
}
