/**
 * Creates or promotes an administrator from environment variables.
 *
 *   ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create
 *
 * The password is never hardcoded: this script refuses to run with an empty or
 * placeholder password, and always stores an Argon2/bcrypt hash.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

function fail(message: string): never {
  console.error(`[admin:create] ${message}`);
  process.exit(1);
}

const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? '';
const nickname = (process.env.ADMIN_NICKNAME ?? 'CityAdmin').trim();
const roleArg = (process.env.ADMIN_ROLE ?? 'SUPER_ADMIN').toUpperCase();

if (!email.includes('@')) fail('ADMIN_EMAIL must be set to a valid email address');
// Matches the account policy in shared/src/schemas.ts (8+ chars, letter + number).
if (password.length < 8) fail('ADMIN_PASSWORD must be set and at least 8 characters long');
if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) fail('ADMIN_PASSWORD must contain a letter and a number');
if (/^(admin|password|changeme|123456)/i.test(password)) fail('ADMIN_PASSWORD is too weak');
if (roleArg !== 'SUPER_ADMIN' && roleArg !== 'ADMIN') fail('ADMIN_ROLE must be SUPER_ADMIN or ADMIN');

const passwordHash = await bcrypt.hash(password, 12);
const existing = await prisma.user.findUnique({ where: { email } });

if (existing) {
  await prisma.user.update({
    where: { id: existing.id },
    data: { passwordHash, role: roleArg as 'SUPER_ADMIN' | 'ADMIN', status: 'ACTIVE', emailVerified: true, updatedAt: new Date() },
  });
  console.log(`[admin:create] promoted existing account ${email} to ${roleArg}`);
} else {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      nickname,
      role: roleArg as 'SUPER_ADMIN' | 'ADMIN',
      emailVerified: true,
      status: 'ACTIVE',
    },
  });
  await prisma.account.create({ data: { userId: user.id, cash: 0, level: 1 } });
  console.log(`[admin:create] created ${roleArg} account ${email}`);
}

const verify = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true, email: true } });
console.log('[admin:create] ok', { id: verify?.id, role: verify?.role, email: verify?.email });
console.log(`[admin:create] nonce ${randomBytes(4).toString('hex')}`);
await prisma.$disconnect();
