import type { CharacterSummary, Appearance } from '@city/shared';
import { DEFAULT_APPEARANCE } from '@city/shared';
import { prisma } from '../database/client';
import { getCityLayout } from '@city/shared';

export async function getFullProfile(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: {
      account: {
        include: {
          bankAccount: true,
          character: {
            include: {
              jobAssignment: { include: { job: true } },
              stats: true,
            },
          },
        },
      },
    },
  });
}

export type FullProfile = NonNullable<Awaited<ReturnType<typeof getFullProfile>>>;

export function toCharacterSummary(profile: FullProfile): CharacterSummary | null {
  const character = profile.account?.character;
  if (!character) return null;
  const appearance = (character.appearance as Appearance | null) ?? { ...DEFAULT_APPEARANCE };
  return {
    id: character.id,
    name: character.name,
    appearance,
    cash: profile.account?.cash ?? 0,
    bank: profile.account?.bankAccount?.balance ?? 0,
    level: profile.account?.level ?? 1,
    xp: profile.account?.xp ?? 0,
    health: character.health,
    position: {
      x: character.positionX,
      y: character.positionY,
      z: character.positionZ,
      rotationY: character.rotationY,
    },
    job: character.jobAssignment
      ? { key: character.jobAssignment.job.key, name: character.jobAssignment.job.name, rank: character.jobAssignment.rank }
      : null,
    stats: character.stats
      ? {
          distanceWalked: character.stats.distanceWalked,
          distanceDriven: character.stats.distanceDriven,
          missionsCompleted: character.stats.missionsCompleted,
          moneyEarned: character.stats.moneyEarned,
          moneySpent: character.stats.moneySpent,
        }
      : null,
  };
}

export function normaliseAppearance(input: Partial<Appearance> | undefined | null): Appearance {
  return {
    skin: input?.skin ?? DEFAULT_APPEARANCE.skin,
    shirt: input?.shirt ?? DEFAULT_APPEARANCE.shirt,
    pants: input?.pants ?? DEFAULT_APPEARANCE.pants,
    shoes: input?.shoes ?? DEFAULT_APPEARANCE.shoes,
    hair: input?.hair ?? DEFAULT_APPEARANCE.hair,
    hat: input?.hat ?? DEFAULT_APPEARANCE.hat,
    build: input?.build ?? DEFAULT_APPEARANCE.build,
  };
}

export async function createCharacterForAccount(accountId: string, name: string, appearance?: Partial<Appearance>) {
  const spawn = getCityLayout().spawnPoints[0] ?? { x: 0, z: 0, rotationY: 0 };
  return prisma.character.create({
    data: {
      accountId,
      name,
      appearance: normaliseAppearance(appearance) as never,
      positionX: spawn.x,
      positionY: 0,
      positionZ: spawn.z,
      rotationY: spawn.rotationY,
      stats: { create: {} },
    },
  });
}

export async function savePosition(characterId: string, x: number, y: number, z: number, rotationY: number) {
  await prisma.character
    .update({
      where: { id: characterId },
      data: { positionX: x, positionY: y, positionZ: z, rotationY },
    })
    .catch(() => undefined);
}

export async function addPlaytime(characterId: string, accountId: string, seconds: number, distance: number, driven: number) {
  if (seconds <= 0) return;
  await prisma.$transaction([
    prisma.character.update({
      where: { id: characterId },
      data: {
        playtimeTotal: { increment: Math.round(seconds) },
        stats: {
          upsert: {
            create: { distanceWalked: distance, distanceDriven: driven },
            update: { distanceWalked: { increment: distance }, distanceDriven: { increment: driven } },
          },
        },
      },
    }),
    prisma.account.update({ where: { id: accountId }, data: { playtimeSeconds: { increment: Math.round(seconds) } } }),
  ]);
}

export async function publicProfile(characterId: string) {
  const character = await prisma.character.findUnique({
    where: { id: characterId },
    include: {
      account: { include: { bankAccount: true } },
      jobAssignment: { include: { job: true } },
      stats: true,
    },
  });
  if (!character) return null;
  return {
    id: character.id,
    name: character.name,
    appearance: normaliseAppearance(character.appearance as Partial<Appearance>),
    level: character.account?.level ?? 1,
    job: character.jobAssignment ? { name: character.jobAssignment.job.name, rank: character.jobAssignment.rank } : null,
    playtimeSeconds: character.playtimeTotal,
    missionsCompleted: character.stats?.missionsCompleted ?? 0,
    joinedAt: character.createdAt.toISOString(),
  };
}

export async function findAccountByCharacterName(name: string) {
  const character = await prisma.character.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    include: { account: true },
  });
  return character;
}
