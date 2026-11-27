import { getCityLayout } from '@city/shared';

export interface Box {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
}

let cachedBoxes: Box[] | null = null;

export function buildingBoxes(): Box[] {
  if (cachedBoxes) return cachedBoxes;
  cachedBoxes = getCityLayout().buildings.map((b) => ({
    x: b.x,
    z: b.z,
    halfW: b.width / 2,
    halfD: b.depth / 2,
    height: b.height,
  }));
  return cachedBoxes;
}

export function worldLimit(): number {
  return getCityLayout().halfExtent - 6;
}

/** Circle-vs-AABB overlap on the XZ plane. */
function overlaps(box: Box, x: number, z: number, radius: number): boolean {
  const closestX = Math.max(box.x - box.halfW, Math.min(x, box.x + box.halfW));
  const closestZ = Math.max(box.z - box.halfD, Math.min(z, box.z + box.halfD));
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Resolve a horizontal move against the city's building footprints using
 * axis-separated slide collision. This mirrors the server's authority on
 * walkable space closely enough for a client-side predictor.
 */
export function resolveMove(x: number, z: number, fromX: number, fromZ: number, radius = 0.55): { x: number; z: number } {
  const limit = worldLimit();
  let nextX = Math.max(-limit, Math.min(limit, x));
  let nextZ = Math.max(-limit, Math.min(limit, z));

  for (const box of buildingBoxes()) {
    if (overlaps(box, nextX, fromZ, radius)) nextX = fromX;
    if (overlaps(box, nextX, nextZ, radius)) nextZ = fromZ;
  }
  return { x: nextX, z: nextZ };
}

export function isInsideBuilding(x: number, z: number, radius = 0.4): boolean {
  return buildingBoxes().some((box) => overlaps(box, x, z, radius));
}

/** Vehicle collision probe: larger radius, pushes the car out of geometry. */
export function vehicleBlocked(x: number, z: number, radius = 1.1): boolean {
  return buildingBoxes().some((box) => overlaps(box, x, z, radius));
}

/** Clamp helper used by interior movement. */
export function clampToRoom(x: number, z: number, halfW: number, halfD: number, radius = 0.4) {
  return {
    x: Math.max(-halfW + radius, Math.min(halfW - radius, x)),
    z: Math.max(-halfD + radius, Math.min(halfD - radius, z)),
  };
}
