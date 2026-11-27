import { getCityLayout, MAX_PARK_DISTANCE } from '@city/shared';
import { prisma } from '../database/client';
import { badRequest, conflict, forbidden, notFound } from '../security/errors';
import { Ledger } from '../economy/service';
import { generatePlate, vehicleDto } from '../serializers';

export async function catalog() {
  const models = await prisma.vehicleModel.findMany({ where: { enabled: true }, orderBy: { price: 'asc' } });
  return models.map((m) => ({
    key: m.key,
    name: m.name,
    category: m.category,
    price: m.price,
    topSpeed: m.topSpeed,
    acceleration: m.acceleration,
    handling: m.handling,
    seats: m.seats,
    description: m.description,
    enabled: m.enabled,
  }));
}

export async function ownedVehicles(characterId: string) {
  const vehicles = await prisma.vehicle.findMany({ where: { ownerId: characterId }, include: { model: true }, orderBy: { createdAt: 'asc' } });
  return vehicles.map(vehicleDto);
}

export async function vehicleById(id: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id }, include: { model: true } });
  if (!vehicle) throw notFound('Vehicle not found');
  return vehicle;
}

function spawnForModel(modelKey: string) {
  const layout = getCityLayout();
  const spot = layout.vehicleSpawns.find((s) => s.modelKey === modelKey) ?? layout.vehicleSpawns[0];
  return spot ?? { x: 0, z: 0, rotationY: 0, color: '#c0392b' };
}

export async function buyVehicle(userId: string, characterId: string, modelKey: string, color?: string) {
  const model = await prisma.vehicleModel.findUnique({ where: { key: modelKey } });
  if (!model || !model.enabled) throw notFound('That vehicle model is not available');

  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');

  const spot = spawnForModel(modelKey);
  const ownedCount = await prisma.vehicle.count({ where: { ownerId: characterId } });
  if (ownedCount >= 12) throw badRequest('Garage limit reached (12 vehicles)');

  return prisma.$transaction(async (tx) => {
    await Ledger.addCash(tx, account.id, -model.price, 'PURCHASE', `Bought ${model.name}`);
    const vehicle = await tx.vehicle.create({
      data: {
        modelKey,
        plate: generatePlate(),
        color: color ?? spot.color,
        ownerId: characterId,
        price: model.price,
        positionX: spot.x,
        positionZ: spot.z,
        rotationY: spot.rotationY,
        locked: true,
      },
      include: { model: true },
    });
    await tx.vehicleOwnership.create({ data: { vehicleId: vehicle.id, characterId, price: model.price } });
    await tx.playerStats.upsert({
      where: { characterId },
      create: { characterId, vehiclesOwned: 1 },
      update: { vehiclesOwned: { increment: 1 }, moneySpent: { increment: model.price } },
    });
    return { vehicle: vehicleDto(vehicle), cash: account.cash - model.price };
  });
}

export async function sellVehicle(userId: string, characterId: string, vehicleId: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { model: true } });
  if (!vehicle) throw notFound('Vehicle not found');
  if (vehicle.ownerId !== characterId) throw forbidden('You do not own this vehicle');

  const resale = Math.max(500, Math.round(vehicle.model.price * 0.55 * (vehicle.condition / 100)));
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');

  await prisma.$transaction(async (tx) => {
    await Ledger.addCash(tx, account.id, resale, 'SALE', `Sold ${vehicle.model.name} (${vehicle.plate})`);
    await tx.vehicle.update({ where: { id: vehicle.id }, data: { ownerId: null, forSale: true, price: resale, locked: false } });
    await tx.vehicleOwnership.updateMany({ where: { vehicleId: vehicle.id, characterId, releasedAt: null }, data: { releasedAt: new Date() } });
    await tx.playerStats.upsert({
      where: { characterId },
      create: { characterId, vehiclesOwned: 0 },
      update: { vehiclesOwned: { decrement: 1 }, moneyEarned: { increment: resale } },
    });
  });

  return { sold: true, resale, cash: account.cash + resale };
}

export async function toggleLock(characterId: string, vehicleId: string) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) throw notFound('Vehicle not found');
  if (vehicle.ownerId !== characterId) throw forbidden('You do not own this vehicle');
  const updated = await prisma.vehicle.update({ where: { id: vehicleId }, data: { locked: !vehicle.locked }, include: { model: true } });
  return vehicleDto(updated);
}

export async function parkVehicle(characterId: string, vehicleId: string, pos: { x: number; z: number; rotationY: number }) {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) throw notFound('Vehicle not found');
  if (vehicle.ownerId !== characterId) throw forbidden('You do not own this vehicle');
  const character = await prisma.character.findUnique({ where: { id: characterId } });
  if (!character) throw notFound('Character not found');
  const distance = Math.hypot(character.positionX - pos.x, character.positionZ - pos.z);
  if (distance > MAX_PARK_DISTANCE) throw badRequest('You are too far from that location to park the vehicle');

  const updated = await prisma.vehicle.update({
    where: { id: vehicleId },
    data: { positionX: pos.x, positionZ: pos.z, rotationY: pos.rotationY },
    include: { model: true },
  });
  return vehicleDto(updated);
}

export async function serviceVehicle(userId: string, characterId: string, vehicleId: string, kind: 'REPAIR' | 'REFUEL') {
  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId }, include: { model: true } });
  if (!vehicle) throw notFound('Vehicle not found');
  if (vehicle.ownerId !== characterId) throw forbidden('You do not own this vehicle');
  const account = await prisma.account.findUnique({ where: { userId } });
  if (!account) throw notFound('Game account not found');

  const cost = kind === 'REPAIR' ? (100 - vehicle.condition) * 18 : (100 - vehicle.fuel) * 4;
  if (cost <= 0) throw conflict(kind === 'REPAIR' ? 'Vehicle is already in perfect condition' : 'Tank is already full');
  if (account.cash < cost) throw badRequest(`Not enough cash (need $${cost.toLocaleString()})`);

  return prisma.$transaction(async (tx) => {
    await Ledger.addCash(tx, account.id, -cost, 'PURCHASE', `${kind === 'REPAIR' ? 'Repair' : 'Refuel'} ${vehicle.plate}`);
    const updated = await tx.vehicle.update({
      where: { id: vehicleId },
      data: kind === 'REPAIR' ? { condition: 100 } : { fuel: 100 },
      include: { model: true },
    });
    return { vehicle: vehicleDto(updated), paid: cost, cash: account.cash - cost };
  });
}

export async function vehiclesInWorld(serverId: string) {
  const vehicles = await prisma.vehicle.findMany({
    where: { OR: [{ lastServerId: serverId }, { ownerId: { not: null } }] },
    include: { model: true },
    take: 200,
  });
  return vehicles.map(vehicleDto);
}
