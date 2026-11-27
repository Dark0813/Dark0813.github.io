import { getCityLayout, MISSION_DURATION_SECONDS } from '@city/shared';
import type { MissionDto } from '@city/shared';
import { prisma, getSettings } from '../database/client';
import { badRequest, conflict, forbidden, invalidState, notFound } from '../security/errors';
import { Ledger } from '../economy/service';

type Poi = { id: string; kind: string; name: string; x: number; z: number };

function randomPoi(filter?: (poi: Poi) => boolean): Poi {
  const pois = getCityLayout().pois.filter((p) => (filter ? filter(p as Poi) : true));
  if (pois.length === 0) return { id: 'fallback', kind: 'PLAZA', name: 'Central Plaza', x: 0, z: 0 };
  return pois[Math.floor(Math.random() * pois.length)] as Poi;
}

export async function listJobs(characterId: string | null) {
  const jobs = await prisma.job.findMany({ where: { enabled: true }, include: { assignments: true }, orderBy: { category: 'asc' } });
  const assignment = characterId
    ? await prisma.jobAssignment.findUnique({ where: { characterId }, include: { job: true } })
    : null;
  return jobs.map((j) => ({
    id: j.id,
    key: j.key,
    name: j.name,
    category: j.category,
    description: j.description,
    basePay: j.basePay,
    maxSlots: j.maxSlots,
    employees: j.assignments.length,
    missionType: j.missionType,
    assigned: assignment?.jobId === j.id,
  }));
}

export async function applyForJob(userId: string, characterId: string, jobKey: string) {
  const job = await prisma.job.findUnique({ where: { key: jobKey }, include: { assignments: true } });
  if (!job || !job.enabled) throw notFound('That job is not available');
  if (job.assignments.length >= job.maxSlots) throw conflict('All positions for this job are filled');
  const current = await prisma.jobAssignment.findUnique({ where: { characterId } });
  if (current) throw conflict('You already have a job. Quit it first.');

  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');

  const assignment = await prisma.jobAssignment.create({
    data: { characterId, jobId: job.id },
    include: { job: true },
  });
  return { job: assignment.job.name, key: assignment.job.key, rank: assignment.rank, hiredAt: assignment.hiredAt.toISOString() };
}

export async function quitJob(characterId: string) {
  const assignment = await prisma.jobAssignment.findUnique({ where: { characterId } });
  if (!assignment) throw badRequest('You do not have a job');
  await prisma.$transaction([
    prisma.mission.updateMany({ where: { characterId, status: 'ACTIVE' }, data: { status: 'ABANDONED' } }),
    prisma.jobAssignment.delete({ where: { characterId } }),
  ]);
  return { ok: true };
}

export async function activeMissions(characterId: string): Promise<MissionDto[]> {
  const missions = await prisma.mission.findMany({
    where: { characterId, status: 'ACTIVE' },
    orderBy: { startedAt: 'desc' },
  });
  await prisma.mission.updateMany({
    where: { characterId, status: 'ACTIVE', expiresAt: { lt: new Date() } },
    data: { status: 'FAILED' },
  });
  return missions.map((m) => ({
    id: m.id,
    jobKey: m.jobKey,
    type: m.type,
    stage: m.stage,
    label: m.label,
    origin: { x: m.originX, z: m.originZ },
    destination: { x: m.destX, z: m.destZ },
    reward: m.reward,
    status: m.status,
    expiresAt: m.expiresAt.toISOString(),
  }));
}

export async function startMission(characterId: string) {
  const assignment = await prisma.jobAssignment.findUnique({ where: { characterId }, include: { job: true } });
  if (!assignment) throw badRequest('You need a job first - visit City Hall');
  const job = assignment.job;
  if (!job.enabled) throw badRequest('Your job is currently disabled');

  const existing = await prisma.mission.findFirst({ where: { characterId, status: 'ACTIVE' } });
  if (existing) throw conflict('Finish your current job first');

  const settings = await getSettings();
  const type = job.missionType;
  let origin: Poi;
  let destination: Poi;
  let label: string;

  switch (type) {
    case 'TAXI':
      origin = randomPoi((p) => p.kind === 'PLAZA' || p.kind === 'PARKING' || p.kind === 'BANK');
      destination = randomPoi((p) => p.kind !== origin.kind);
      label = `Pick up the fare at ${origin.name}`;
      break;
    case 'DELIVERY':
      origin = randomPoi((p) => p.kind === 'DEALERSHIP' || p.kind === 'CITY_HALL');
      destination = randomPoi((p) => p.kind === 'REAL_ESTATE' || p.kind === 'HOSPITAL' || p.kind === 'PLAZA');
      label = `Collect the parcel at ${origin.name}`;
      break;
    case 'TRUCK':
    case 'COURIER':
      origin = randomPoi((p) => p.kind === 'PARKING' || p.kind === 'GAS_STATION');
      destination = randomPoi((p) => p.kind === 'CITY_HALL' || p.kind === 'POLICE');
      label = `Load cargo at ${origin.name}`;
      break;
    case 'MECHANIC':
      origin = randomPoi((p) => p.kind === 'PARKING' || p.kind === 'GAS_STATION');
      destination = randomPoi((p) => p.kind === 'DEALERSHIP');
      label = `Breakdown reported near ${origin.name}`;
      break;
    case 'POLICE':
    case 'FIRE':
    case 'PARAMEDIC':
      origin = randomPoi((p) => p.kind === 'POLICE' || p.kind === 'CITY_HALL');
      destination = randomPoi((p) => p.kind === 'HOSPITAL' || p.kind === 'PLAZA');
      label = `Emergency dispatch - respond at ${origin.name}`;
      break;
    case 'CONSTRUCTION':
      origin = randomPoi((p) => p.kind === 'PARKING');
      destination = randomPoi((p) => p.kind === 'REAL_ESTATE');
      label = `Deliver materials to ${origin.name}`;
      break;
    case 'SHOP':
      origin = randomPoi((p) => p.kind === 'DEALERSHIP' || p.kind === 'BANK');
      destination = randomPoi((p) => p.kind === 'PLAZA');
      label = `Restock run from ${origin.name}`;
      break;
    default:
      origin = randomPoi();
      destination = randomPoi();
      label = `Job assignment at ${origin.name}`;
  }

  const reward = Math.max(60, Math.round(job.basePay * settings.baseSalaryMultiplier * (0.9 + Math.random() * 0.25)));
  const mission = await prisma.mission.create({
    data: {
      characterId,
      jobKey: job.key,
      type,
      stage: 0,
      label,
      originX: origin.x,
      originZ: origin.z,
      destX: destination.x,
      destZ: destination.z,
      reward,
      expiresAt: new Date(Date.now() + MISSION_DURATION_SECONDS * 1000),
    },
  });

  return {
    mission: {
      id: mission.id,
      jobKey: mission.jobKey,
      type: mission.type,
      stage: 0,
      label: mission.label,
      origin: { x: mission.originX, z: mission.originZ },
      destination: { x: mission.destX, z: mission.destZ },
      reward: mission.reward,
      status: mission.status,
      expiresAt: mission.expiresAt.toISOString(),
    } satisfies MissionDto,
    pickupName: origin.name,
    dropoffName: destination.name,
  };
}

const ARRIVE_RADIUS = 20;

export async function advanceMission(userId: string, characterId: string, missionId: string, x: number, z: number) {
  const mission = await prisma.mission.findUnique({ where: { id: missionId } });
  if (!mission) throw notFound('Mission not found');
  if (mission.characterId !== characterId) throw forbidden('That mission belongs to another player');
  if (mission.status !== 'ACTIVE') throw invalidState('Mission is no longer active');
  if (mission.expiresAt.getTime() < Date.now()) {
    await prisma.mission.update({ where: { id: mission.id }, data: { status: 'FAILED' } });
    throw invalidState('Mission expired');
  }

  if (mission.stage === 0) {
    const distance = Math.hypot(x - mission.originX, z - mission.originZ);
    if (distance > ARRIVE_RADIUS) throw badRequest(`You are ${Math.round(distance)}m away from the pickup point`);
    const updated = await prisma.mission.update({ where: { id: mission.id }, data: { stage: 1 } });
    return {
      stage: 1,
      completed: false,
      label: 'Head to the destination',
      destination: { x: updated.destX, z: updated.destZ },
      reward: updated.reward,
    };
  }

  const distance = Math.hypot(x - mission.destX, z - mission.destZ);
  if (distance > ARRIVE_RADIUS) throw badRequest(`You are ${Math.round(distance)}m away from the destination`);

  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');
  const settings = await getSettings();
  if (!settings.economyEnabled) throw badRequest('Economy is currently disabled');
  const assignment = await prisma.jobAssignment.findUnique({ where: { characterId } });

  await prisma.$transaction(async (tx) => {
    await Ledger.addCash(tx, account.id, mission.reward, 'MISSION_REWARD', `Job payout: ${mission.jobKey}`);
    await tx.mission.update({ where: { id: mission.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await tx.playerStats.upsert({
      where: { characterId },
      create: { characterId, missionsCompleted: 1, moneyEarned: mission.reward },
      update: { missionsCompleted: { increment: 1 }, moneyEarned: { increment: mission.reward } },
    });
    await tx.account.update({ where: { id: account.id }, data: { xp: { increment: Math.round(mission.reward / 10) } } });
    if (assignment) {
      await tx.jobAssignment.update({ where: { id: assignment.id }, data: { shiftsDone: { increment: 1 } } });
    }
  });

  return { stage: 2, completed: true, reward: mission.reward, cash: account.cash + mission.reward };
}

export async function abandonMission(characterId: string) {
  await prisma.mission.updateMany({ where: { characterId, status: 'ACTIVE' }, data: { status: 'ABANDONED' } });
  return { ok: true };
}
