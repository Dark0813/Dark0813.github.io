import bcrypt from 'bcryptjs';

const ROUNDS = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
}

/** Constant-time-ish dummy compare, used to flatten login timing for unknown emails. */
export async function burnPasswordCheck(plain: string): Promise<void> {
  await bcrypt.compare(plain, '$2a$12$C6UzMDM.H6dfI/f/IKcEe.8Q0n7PvhY6udW8jSm7n4xHk3YtVn3eq').catch(() => undefined);
}
