/** Zod validation schemas shared by the API layer. */
import { z } from 'zod';
import { CHAT_CHANNELS } from './constants';

export const emailSchema = z.string().trim().toLowerCase().email('Invalid email address').max(190);
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[a-zA-Z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  nickname: z
    .string()
    .trim()
    .min(3, 'Nickname must be at least 3 characters')
    .max(20)
    .regex(/^[A-Za-z0-9_]+$/, 'Nickname may contain letters, numbers and underscore only'),
  appearance: z
    .object({
      skin: z.string(),
      shirt: z.string(),
      pants: z.string(),
      shoes: z.string(),
      hair: z.string(),
      hat: z.enum(['none', 'cap', 'beanie']),
      build: z.enum(['slim', 'average', 'broad']),
    })
    .optional(),
});

/**
 * Sign-in accepts either an email address or a bare handle. A handle without "@" is mapped to
 * the internal @citylife.local account namespace, so an administrator created as
 * ADMIN_EMAIL=JUNG@citylife.local can sign in as "JUNG".
 */
export const loginIdentifierSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(190)
  .transform((value) => (value.includes('@') ? value : `${value}@citylife.local`))
  .refine((value) => emailSchema.safeParse(value).success, 'Invalid email address');

export const loginSchema = z.object({
  email: loginIdentifierSchema,
  password: z.string().min(1).max(200),
});

export const appearanceSchema = z.object({
  skin: z.string().max(16),
  shirt: z.string().max(16),
  pants: z.string().max(16),
  shoes: z.string().max(16),
  hair: z.string().max(16),
  hat: z.enum(['none', 'cap', 'beanie']),
  build: z.enum(['slim', 'average', 'broad']),
});

export const characterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3)
    .max(20)
    .regex(/^[A-Za-z0-9_]+$/, 'Invalid character name'),
  appearance: appearanceSchema.optional(),
});

export const moveSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  rotationY: z.number().finite(),
  animation: z.enum(['idle', 'walk', 'run', 'jump', 'sit']),
  vehicleId: z.string().uuid().nullable(),
});

export const chatSchema = z.object({
  channel: z.enum(CHAT_CHANNELS),
  body: z.string().trim().min(1).max(240),
  targetCharacterId: z.string().uuid().optional(),
});

export const amountSchema = z.object({
  amount: z.number().int().positive().max(2_000_000),
});

export const transferSchema = z.object({
  toName: z.string().trim().min(1).max(20),
  amount: z.number().int().positive().max(2_000_000),
  memo: z.string().max(80).optional(),
});

export const vehicleBuySchema = z.object({
  modelKey: z.string().min(1).max(40),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export const parkSchema = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
  rotationY: z.number().finite(),
});

export const reportSchema = z.object({
  targetCharacterId: z.string().uuid().optional(),
  targetName: z.string().trim().min(1).max(20),
  category: z.enum(['CHAT', 'CHEATING', 'ABUSE', 'BUG_ABUSE', 'OTHER']),
  reason: z.string().trim().min(5).max(500),
  chatLog: z.string().max(2000).optional(),
});

export const messageSchema = z.object({
  toName: z.string().trim().min(1).max(20),
  body: z.string().trim().min(1).max(400),
});

export const missionCompleteSchema = z.object({
  missionId: z.string().uuid(),
  x: z.number().finite(),
  z: z.number().finite(),
});

export const tradeSchema = z.object({
  toName: z.string().trim().min(1).max(20),
  itemKey: z.string().min(1).max(40),
  quantity: z.number().int().positive().max(99),
  price: z.number().int().min(0).max(2_000_000),
});

export const adminAdjustSchema = z.object({
  accountId: z.string().uuid(),
  target: z.enum(['cash', 'bank']),
  amount: z.number().int().min(-2_000_000).max(2_000_000),
  reason: z.string().trim().min(3).max(300),
});

export const adminBanSchema = z.object({
  type: z.enum(['TEMPORARY', 'PERMANENT']),
  reason: z.string().trim().min(3).max(300),
  hours: z.number().int().min(1).max(24 * 365).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
