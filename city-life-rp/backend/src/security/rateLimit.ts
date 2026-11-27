import rateLimit from 'express-rate-limit';

const base = {
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down', code: 'RATE_LIMITED' },
};

export const globalLimiter = rateLimit({
  ...base,
  windowMs: 60_000,
  limit: 600,
  skip: (req) => req.path.startsWith('/socket.io'),
});

export const authLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60_000,
  limit: 30,
});

export const sensitiveLimiter = rateLimit({
  ...base,
  windowMs: 60_000,
  limit: 40,
});

export const adminLimiter = rateLimit({
  ...base,
  windowMs: 60_000,
  limit: 240,
});
