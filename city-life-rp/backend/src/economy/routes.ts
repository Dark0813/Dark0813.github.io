import { Router } from 'express';
import { amountSchema, transferSchema } from '@city/shared';
import { asyncHandler } from '../security/errors';
import { authenticate } from '../auth/middleware';
import { sensitiveLimiter } from '../security/rateLimit';
import { deposit, listTransactions, repayLoan, takeLoan, transfer, withdraw, Ledger } from './service';

export const economyRouter = Router();
economyRouter.use(authenticate);

economyRouter.get(
  '/summary',
  asyncHandler(async (req, res) => {
    res.json(await Ledger.snapshot(req.auth!.userId));
  }),
);

economyRouter.post(
  '/deposit',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { amount } = amountSchema.parse(req.body);
    res.json(await deposit(req.auth!.userId, amount));
  }),
);

economyRouter.post(
  '/withdraw',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { amount } = amountSchema.parse(req.body);
    res.json(await withdraw(req.auth!.userId, amount));
  }),
);

economyRouter.post(
  '/transfer',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { toName, amount, memo } = transferSchema.parse(req.body);
    res.json(await transfer(req.auth!.userId, toName, amount, memo));
  }),
);

economyRouter.post(
  '/loan',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { amount } = amountSchema.parse(req.body);
    res.json(await takeLoan(req.auth!.userId, amount));
  }),
);

economyRouter.post(
  '/loan/repay',
  sensitiveLimiter,
  asyncHandler(async (req, res) => {
    const { amount } = amountSchema.parse(req.body);
    res.json(await repayLoan(req.auth!.userId, amount));
  }),
);

economyRouter.get(
  '/transactions',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize ?? 25)));
    res.json(await listTransactions(req.auth!.userId, page, pageSize));
  }),
);
