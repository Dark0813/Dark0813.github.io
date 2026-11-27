import type { Prisma } from '@prisma/client';
import type { PropertyDto, VehicleDto } from '@city/shared';

type VehicleWithModel = Prisma.VehicleGetPayload<{ include: { model: true } }>;
type PropertyWithOwner = Prisma.PropertyGetPayload<{ include: { owner: true } }>;

export function vehicleDto(v: VehicleWithModel): VehicleDto {
  return {
    id: v.id,
    modelKey: v.modelKey,
    modelName: v.model.name,
    category: v.model.category,
    plate: v.plate,
    color: v.color,
    condition: v.condition,
    fuel: v.fuel,
    locked: v.locked,
    forSale: v.forSale,
    price: v.price,
    position: { x: v.positionX, z: v.positionZ, rotationY: v.rotationY },
    topSpeed: v.model.topSpeed,
    acceleration: v.model.acceleration,
    handling: v.model.handling,
    seats: v.model.seats,
  };
}

export function propertyDto(p: PropertyWithOwner & { ownerId?: string | null }, viewerCharacterId: string | null): PropertyDto {
  return {
    id: p.id,
    key: p.key,
    name: p.name,
    type: p.type,
    district: p.district,
    description: p.description,
    price: p.price,
    rentPrice: p.rentPrice,
    interiorKey: p.interiorKey,
    position: { x: p.positionX, z: p.positionZ, rotationY: p.rotationY },
    forSale: p.forSale,
    forRent: p.forRent,
    owned: Boolean(viewerCharacterId && p.ownerId === viewerCharacterId),
    storageSlots: p.storageSlots,
  };
}

export function generatePlate(): string {
  const letters = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const l = () => letters[Math.floor(Math.random() * letters.length)];
  const d = () => Math.floor(Math.random() * 10);
  return `${l()}${l()}${d()}${d()}${l()}${l()}`;
}

export function assertFiniteNumber(value: unknown, name: string): number {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Invalid ${name}`);
  return n;
}
