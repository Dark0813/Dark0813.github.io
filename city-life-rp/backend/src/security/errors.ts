import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { config } from '../config';

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', message, details);
export const unauthorized = (message = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'You do not have permission to do that') => new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Not found') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);
export const tooMany = (message = 'Too many requests') => new AppError(429, 'RATE_LIMITED', message);
export const invalidState = (message: string) => new AppError(422, 'INVALID_STATE', message);

type Handler = (req: Request, res: Response, next: NextFunction) => unknown | Promise<unknown>;

export function asyncHandler(fn: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: err.flatten().fieldErrors,
    });
    return;
  }
  const anyErr = err as { code?: string; message?: string; stack?: string };
  if (anyErr?.code === 'P2002') {
    res.status(409).json({ error: 'That value is already taken', code: 'DUPLICATE' });
    return;
  }
  if (anyErr?.code === 'P2025') {
    res.status(404).json({ error: 'Record not found', code: 'NOT_FOUND' });
    return;
  }
  console.error('[error]', anyErr?.message ?? err);
  if (!config.isProduction && anyErr?.stack) console.error(anyErr.stack);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL' });
}
