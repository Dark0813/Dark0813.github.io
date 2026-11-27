/**
 * Deterministic city generator.
 *
 * The server and the client both call `getCityLayout()`. Because the generator
 * is seeded and pure, both sides derive byte-identical streets, buildings, POIs,
 * property listings and vehicle spawns. Nothing about the world is hardcoded in
 * the renderer, so a layout change is immediately authoritative on the server.
 */

export type District = 'DOWNTOWN' | 'RESIDENTIAL' | 'INDUSTRIAL' | 'SUBURBAN' | 'AIRPORT' | 'HARBOR';
export type BlockKind = 'BUILDINGS' | 'PARK' | 'PLAZA' | 'RUNWAY' | 'PARKING' | 'DOCK';
export type InteriorKey = 'BANK' | 'DEALERSHIP' | 'REAL_ESTATE' | 'CITY_HALL' | 'HOSPITAL' | 'POLICE' | 'GARAGE' | 'APARTMENT';

export interface BuildingDef {
  id: string;
  bx: number;
  bz: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  district: District;
  style: 'GLASS' | 'BRICK' | 'CONCRETE' | 'METAL' | 'HOUSE' | 'WAREHOUSE';
  facade: string;
  accent: string;
  roof: 'FLAT' | 'STEPPED' | 'ANTENNA' | 'TANK' | 'PITCHED';
  sign?: string;
  enterable?: InteriorKey;
  /** door position on the street-facing side */
  door?: { x: number; z: number; rotationY: number };
}

export interface BlockDef {
  bx: number;
  bz: number;
  x: number;
  z: number;
  size: number;
  district: District;
  kind: BlockKind;
}

export interface PropDef {
  kind: 'TREE' | 'LIGHT' | 'BENCH' | 'HYDRANT' | 'BUS_STOP' | 'BIN' | 'CONE' | 'BILLBOARD' | 'FOUNTAIN' | 'CRANE' | 'CONTAINER' | 'PLANE' | 'SHIP' | 'SIGN';
  x: number;
  z: number;
  rotationY: number;
  scale: number;
  label?: string;
}

export interface PoiDef {
  id: string;
  kind: 'BANK' | 'DEALERSHIP' | 'REAL_ESTATE' | 'CITY_HALL' | 'HOSPITAL' | 'POLICE' | 'GAS_STATION' | 'GARAGE' | 'PARKING' | 'PLAZA';
  name: string;
  x: number;
  z: number;
  rotationY: number;
  interior?: InteriorKey;
}

export interface InteriorDef {
  key: InteriorKey;
  name: string;
  /** world-space placeholder origin: interiors sit far below the city grid */
  origin: { x: number; y: number; z: number };
  size: { width: number; depth: number };
  /** POI that teleports into this interior */
  entryPoiId: string;
  /** where the player appears inside */
  spawn: { x: number; y: number; z: number };
  exit: { x: number; y: number; z: number; rotationY: number };
}

export interface PropertyListingDef {
  key: string;
  name: string;
  type: 'STUDIO' | 'APARTMENT' | 'LUXURY_APARTMENT' | 'HOUSE' | 'PENTHOUSE';
  district: District;
  description: string;
  price: number;
  rentPrice: number;
  interiorKey: InteriorKey;
  x: number;
  z: number;
  rotationY: number;
}

export interface VehicleSpawnDef {
  modelKey: string;
  x: number;
  z: number;
  rotationY: number;
  color: string;
}

export interface RoadDef {
  axis: 'x' | 'z';
  at: number;
  index: number;
}

export interface CityLayout {
  seed: number;
  blocksPerSide: number;
  blockSize: number;
  roadWidth: number;
  cell: number;
  halfExtent: number;
  blocks: BlockDef[];
  buildings: BuildingDef[];
  props: PropDef[];
  pois: PoiDef[];
  interiors: InteriorDef[];
  propertyListings: PropertyListingDef[];
  vehicleSpawns: VehicleSpawnDef[];
  roads: RoadDef[];
  spawnPoints: { x: number; z: number; rotationY: number }[];
  districtOf: Record<string, District>;
}

export const CITY_SEED = 20261126;
export const BLOCKS_PER_SIDE = 6;
export const BLOCK_SIZE = 70;
export const ROAD_WIDTH = 22;
export const CELL = BLOCK_SIZE + ROAD_WIDTH; // 92
export const CITY_HALF = (BLOCKS_PER_SIDE * CELL) / 2; // 276 -> outermost road centre
export const SIDEWALK = 5;

/** Index of grid line (road centre) for j = 0..BLOCKS_PER_SIDE */
export function roadLineAt(index: number): number {
  return -CITY_HALF + index * CELL;
}

export function blockCenter(index: number): number {
  return -CITY_HALF + ROAD_WIDTH / 2 + BLOCK_SIZE / 2 + index * CELL;
}

/** mulberry32 - small, fast, deterministic PRNG */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

function range(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function districtOfBlock(bx: number, bz: number): District {
  if (bx >= 4 && bz <= 1) return 'AIRPORT';
  if (bz >= 4) return 'HARBOR';
  if (bx >= 4 && bz >= 2) return 'INDUSTRIAL';
  if (bx <= 1 && bz <= 1) return 'RESIDENTIAL';
  if (bx <= 1 && bz >= 2) return 'SUBURBAN';
  return 'DOWNTOWN';
}

const FACADES: Record<string, string[]> = {
  GLASS: ['#5f7f9c', '#4d6d86', '#6d8ba3', '#41586e'],
  BRICK: ['#8d5b45', '#9c6a51', '#7b4b38', '#a4745b'],
  CONCRETE: ['#9aa0a6', '#8b9196', '#adb3b8', '#7c8287'],
  METAL: ['#7d8a93', '#6b7880', '#8e9aa2'],
  HOUSE: ['#c8b39a', '#b7a48c', '#d3c0a6', '#a8967f'],
  WAREHOUSE: ['#7f8b86', '#6f7a76', '#8b968f'],
};
const ACCENTS: Record<string, string[]> = {
  GLASS: ['#9fd7ff', '#8ad0f5', '#b6e4ff'],
  BRICK: ['#e8d8c3', '#d8c4aa'],
  CONCRETE: ['#d7dde1', '#c2c9ce'],
  METAL: ['#b9c4cb', '#9fab b2'.replace(' ', '')],
  HOUSE: ['#6f5b45', '#7d6a52'],
  WAREHOUSE: ['#4f5b57', '#5c6863'],
};

const BLOCK_KIND: Record<string, BlockKind> = {
  '2:2': 'PLAZA',
  '0:1': 'PARK',
  '1:3': 'PARK',
  '5:1': 'RUNWAY',
  '4:1': 'PARKING',
  '4:4': 'DOCK',
  '5:4': 'DOCK',
};

const SHOPS = ['CITY BANK', 'MART 24', 'NOODLE HOUSE', 'PHARMACY', 'COFFEE LAB', 'AUTO PARTS', 'PAWN SHOP', 'ELECTRO', 'BARBER', 'PIZZA 77'];
const HOTELS = ['GRAND SEOUL', 'SKYLINE HOTEL', 'THE MERIDIAN', 'HARBOR INN'];

function buildBlock(bx: number, bz: number, rng: () => number, out: CityLayout) {
  const x = blockCenter(bx);
  const z = blockCenter(bz);
  const district = districtOfBlock(bx, bz);
  const kind = BLOCK_KIND[`${bx}:${bz}`] ?? 'BUILDINGS';
  out.blocks.push({ bx, bz, x, z, size: BLOCK_SIZE, district, kind });

  const buildable = BLOCK_SIZE - SIDEWALK * 2; // 60
  const addBuilding = (b: Omit<BuildingDef, 'id' | 'bx' | 'bz' | 'district'>) => {
    out.buildings.push({ ...b, id: `b-${bx}-${bz}-${out.buildings.length}`, bx, bz, district });
  };

  if (kind === 'PARK' || kind === 'PLAZA' || kind === 'PARKING' || kind === 'RUNWAY') {
    return;
  }

  if (kind === 'DOCK') {
    // harbor: container stacks along the block edge + cranes
    for (let i = 0; i < 10; i++) {
      const cx = x - buildable / 2 + 4 + (i % 5) * 12 + rng() * 2;
      const cz = z - buildable / 2 + 8 + Math.floor(i / 5) * 7 + rng() * 2;
      out.props.push({ kind: 'CONTAINER', x: cx, z: cz, rotationY: rng() * 0.12, scale: 1 });
      if (rng() > 0.55) out.props.push({ kind: 'CONTAINER', x: cx, z: cz, rotationY: rng() * 0.1, scale: 1.9 });
    }
    out.props.push({ kind: 'CRANE', x: x + 18, z: z - 16, rotationY: -0.4, scale: 1 });
    out.props.push({ kind: 'SHIP', x: x - 10, z: z + 34, rotationY: 0.2, scale: 1 });
    return;
  }

  if (district === 'DOWNTOWN') {
    const towers = rng() > 0.42 ? 2 : 1;
    if (towers === 2) {
      const w = range(rng, 20, 27);
      addBuilding({
        x: x - buildable / 4 + 2,
        z: z - 2,
        width: w,
        depth: range(rng, 20, 26),
        height: range(rng, 48, 118),
        style: rng() > 0.3 ? 'GLASS' : 'CONCRETE',
        facade: pick(rng, FACADES.GLASS),
        accent: pick(rng, ACCENTS.GLASS),
        roof: 'ANTENNA',
        sign: rng() > 0.6 ? pick(rng, HOTELS) : undefined,
      });
      addBuilding({
        x: x + buildable / 4 + 2,
        z: z + 1,
        width: range(rng, 18, 26),
        depth: range(rng, 18, 26),
        height: range(rng, 34, 96),
        style: 'CONCRETE',
        facade: pick(rng, FACADES.CONCRETE),
        accent: pick(rng, ACCENTS.CONCRETE),
        roof: 'STEPPED',
      });
    } else {
      addBuilding({
        x: x + 1,
        z: z + 1,
        width: range(rng, 32, 42),
        depth: range(rng, 30, 40),
        height: range(rng, 62, 136),
        style: 'GLASS',
        facade: pick(rng, FACADES.GLASS),
        accent: pick(rng, ACCENTS.GLASS),
        roof: 'ANTENNA',
        sign: pick(rng, HOTELS),
      });
    }
    // street-level shops facing the road
    const shopCount = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < shopCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      addBuilding({
        x: x + side * (buildable / 2 - 6),
        z: z + (i < 2 ? -1 : 1) * (buildable / 2 - 6),
        width: range(rng, 9, 13),
        depth: range(rng, 9, 13),
        height: range(rng, 5.5, 9),
        style: 'BRICK',
        facade: pick(rng, FACADES.BRICK),
        accent: pick(rng, ACCENTS.BRICK),
        roof: 'FLAT',
        sign: pick(rng, SHOPS),
      });
    }
    return;
  }

  if (district === 'RESIDENTIAL') {
    for (let i = 0; i < 4; i++) {
      const ox = i % 2 === 0 ? -1 : 1;
      const oz = i < 2 ? -1 : 1;
      addBuilding({
        x: x + ox * (buildable / 4 + 2),
        z: z + oz * (buildable / 4 + 2),
        width: range(rng, 17, 23),
        depth: range(rng, 16, 22),
        height: range(rng, 16, 34),
        style: rng() > 0.5 ? 'CONCRETE' : 'BRICK',
        facade: pick(rng, rng() > 0.5 ? FACADES.CONCRETE : FACADES.BRICK),
        accent: pick(rng, ACCENTS.CONCRETE),
        roof: rng() > 0.5 ? 'TANK' : 'FLAT',
      });
    }
    return;
  }

  if (district === 'SUBURBAN') {
    for (let i = 0; i < 4; i++) {
      const ox = i % 2 === 0 ? -1 : 1;
      const oz = i < 2 ? -1 : 1;
      addBuilding({
        x: x + ox * (buildable / 4 + 1),
        z: z + oz * (buildable / 4 + 1),
        width: range(rng, 9, 13),
        depth: range(rng, 9, 13),
        height: range(rng, 4.8, 7.6),
        style: 'HOUSE',
        facade: pick(rng, FACADES.HOUSE),
        accent: pick(rng, ACCENTS.HOUSE),
        roof: 'PITCHED',
      });
    }
    return;
  }

  if (district === 'INDUSTRIAL') {
    addBuilding({
      x: x - 6,
      z: z - 8,
      width: range(rng, 34, 44),
      depth: range(rng, 22, 28),
      height: range(rng, 8, 13),
      style: 'WAREHOUSE',
      facade: pick(rng, FACADES.WAREHOUSE),
      accent: pick(rng, ACCENTS.WAREHOUSE),
      roof: 'FLAT',
      sign: 'LOGISTICS',
    });
    addBuilding({
      x: x + 14,
      z: z + 16,
      width: range(rng, 16, 22),
      depth: range(rng, 14, 18),
      height: range(rng, 6, 9),
      style: 'CONCRETE',
      facade: pick(rng, FACADES.CONCRETE),
      accent: pick(rng, ACCENTS.CONCRETE),
      roof: 'FLAT',
      sign: 'FACTORY',
    });
    return;
  }

  // AIRPORT: terminal + hangars + tower
  if (bx === 4 && bz === 0) {
    addBuilding({
      x,
      z,
      width: 52,
      depth: 26,
      height: 14,
      style: 'GLASS',
      facade: pick(rng, FACADES.GLASS),
      accent: pick(rng, ACCENTS.GLASS),
      roof: 'FLAT',
      sign: 'CITY AIRPORT',
      enterable: 'CITY_HALL',
    });
  } else {
    addBuilding({
      x: x - 12,
      z: z - 10,
      width: 22,
      depth: 16,
      height: 10,
      style: 'METAL',
      facade: pick(rng, FACADES.METAL),
      accent: pick(rng, ACCENTS.METAL),
      roof: 'FLAT',
      sign: 'HANGAR',
    });
    addBuilding({
      x: x + 16,
      z: z + 12,
      width: 8,
      depth: 8,
      height: 34,
      style: 'CONCRETE',
      facade: pick(rng, FACADES.CONCRETE),
      accent: pick(rng, ACCENTS.CONCRETE),
      roof: 'ANTENNA',
      sign: 'TOWER',
    });
    out.props.push({ kind: 'PLANE', x: x + 4, z: z + 26, rotationY: 0.1, scale: 1 });
  }
}

/** Street furniture around one block: lamps, trees, benches, bins. */
function buildStreetFurniture(block: BlockDef, rng: () => number, out: CityLayout) {
  const half = block.size / 2 - 1.4;
  const corners = [
    { x: block.x - half, z: block.z - half },
    { x: block.x + half, z: block.z - half },
    { x: block.x - half, z: block.z + half },
    { x: block.x + half, z: block.z + half },
  ];
  // corner lamps
  for (let i = 0; i < corners.length; i++) {
    out.props.push({ kind: 'LIGHT', x: corners[i].x, z: corners[i].z, rotationY: (i * Math.PI) / 2, scale: 1 });
  }
  // mid-block lamps on two sides
  out.props.push({ kind: 'LIGHT', x: block.x - half, z: block.z, rotationY: Math.PI / 2, scale: 1 });
  out.props.push({ kind: 'LIGHT', x: block.x + half, z: block.z, rotationY: -Math.PI / 2, scale: 1 });

  if (block.kind === 'PARK' || block.kind === 'PLAZA') {
    const count = block.kind === 'PLAZA' ? 16 : 14;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = range(rng, 6, half - 2);
      out.props.push({
        kind: 'TREE',
        x: block.x + Math.cos(angle) * radius,
        z: block.z + Math.sin(angle) * radius,
        rotationY: rng() * Math.PI,
        scale: range(rng, 0.85, 1.35),
      });
    }
    const benches = block.kind === 'PLAZA' ? 8 : 6;
    for (let i = 0; i < benches; i++) {
      const angle = (i / benches) * Math.PI * 2 + 0.4;
      out.props.push({
        kind: 'BENCH',
        x: block.x + Math.cos(angle) * (half - 6),
        z: block.z + Math.sin(angle) * (half - 6),
        rotationY: -angle,
        scale: 1,
      });
    }
    out.props.push({ kind: 'FOUNTAIN', x: block.x, z: block.z, rotationY: 0, scale: block.kind === 'PLAZA' ? 1.35 : 1 });
    out.props.push({ kind: 'BIN', x: corners[0].x + 2, z: corners[0].z, rotationY: 0, scale: 1 });
    out.props.push({ kind: 'BIN', x: corners[2].x - 2, z: corners[2].z, rotationY: 0, scale: 1 });
    return;
  }

  if (block.kind === 'RUNWAY' || block.kind === 'PARKING' || block.kind === 'DOCK') return;

  // sidewalk trees on the two non-corner sides
  for (let i = 0; i < 3; i++) {
    const t = -half + 8 + i * ((half * 2 - 16) / 2);
    out.props.push({
      kind: 'TREE',
      x: block.x - half,
      z: block.z + t,
      rotationY: rng() * Math.PI,
      scale: range(rng, 0.75, 1.05),
    });
    if (rng() > 0.45) {
      out.props.push({
        kind: 'TREE',
        x: block.x + half,
        z: block.z + t,
        rotationY: rng() * Math.PI,
        scale: range(rng, 0.75, 1.05),
      });
    }
  }
  out.props.push({ kind: 'HYDRANT', x: corners[1].x - 1.4, z: corners[1].z + 1.4, rotationY: 0, scale: 1 });
  if (rng() > 0.6) out.props.push({ kind: 'BUS_STOP', x: block.x + half, z: block.z + half * 0.4, rotationY: Math.PI / 2, scale: 1 });
  if (rng() > 0.55) out.props.push({ kind: 'BILLBOARD', x: block.x - half - 2, z: block.z - half * 0.5, rotationY: Math.PI / 2, scale: 1 });
}

function addPoi(out: CityLayout, poi: PoiDef) {
  out.pois.push(poi);
}

function attachLandmark(out: CityLayout, buildingId: string, interior: InteriorKey, name: string, poiKind: PoiDef['kind']) {
  const b = out.buildings.find((x) => x.id === buildingId);
  if (!b) return;
  b.enterable = interior;
  b.sign = name;
  // door on the south face (towards -z), the classic main entrance
  const door = { x: b.x, z: b.z + b.depth / 2 + 0.6, rotationY: 0 };
  b.door = door;
  addPoi(out, { id: `poi-${interior}`, kind: poiKind, name, x: door.x, z: door.z, rotationY: 0, interior });
}

function buildLayout(): CityLayout {
  const rng = mulberry32(CITY_SEED);
  const out: CityLayout = {
    seed: CITY_SEED,
    blocksPerSide: BLOCKS_PER_SIDE,
    blockSize: BLOCK_SIZE,
    roadWidth: ROAD_WIDTH,
    cell: CELL,
    halfExtent: CITY_HALF + ROAD_WIDTH / 2,
    blocks: [],
    buildings: [],
    props: [],
    pois: [],
    interiors: [],
    propertyListings: [],
    vehicleSpawns: [],
    roads: [],
    spawnPoints: [],
    districtOf: {},
  };

  for (let j = 0; j <= BLOCKS_PER_SIDE; j++) {
    out.roads.push({ axis: 'z', at: roadLineAt(j), index: j });
    out.roads.push({ axis: 'x', at: roadLineAt(j), index: j });
  }

  for (let bz = 0; bz < BLOCKS_PER_SIDE; bz++) {
    for (let bx = 0; bx < BLOCKS_PER_SIDE; bx++) {
      out.districtOf[`${bx}:${bz}`] = districtOfBlock(bx, bz);
      buildBlock(bx, bz, rng, out);
    }
  }
  for (const block of out.blocks) buildStreetFurniture(block, rng, out);

  // ---------------- landmarks (enterable POIs) ----------------
  const downtown = out.buildings.filter((b) => b.district === 'DOWNTOWN' && b.height > 30);
  const byDistrict = (d: District, minHeight = 0) =>
    out.buildings.filter((b) => b.district === d && b.height >= minHeight);

  const tallest = [...downtown].sort((a, b) => b.height - a.height);
  attachLandmark(out, tallest[0]?.id ?? '', 'BANK', 'CITY BANK TOWER', 'BANK');
  attachLandmark(out, tallest[1]?.id ?? tallest[0]?.id ?? '', 'DEALERSHIP', 'MIDNIGHT MOTORS', 'DEALERSHIP');
  attachLandmark(out, tallest[2]?.id ?? tallest[0]?.id ?? '', 'REAL_ESTATE', 'SKYLINE REALTY', 'REAL_ESTATE');
  const civic = byDistrict('RESIDENTIAL')[0];
  if (civic) attachLandmark(out, civic.id, 'HOSPITAL', 'CITY HOSPITAL', 'HOSPITAL');
  const police = byDistrict('DOWNTOWN', 30)[3] ?? downtown[3];
  if (police) attachLandmark(out, police.id, 'POLICE', 'POLICE HQ', 'POLICE');

  // City hall in the central plaza: a purpose-built civic building is added to
  // the plaza block so the job centre is reachable on foot.
  const plaza = out.blocks.find((b) => b.kind === 'PLAZA');
  if (plaza) {
    const hall: BuildingDef = {
      id: 'civic-hall',
      bx: plaza.bx,
      bz: plaza.bz,
      x: plaza.x - 16,
      z: plaza.z + 18,
      width: 18,
      depth: 12,
      height: 16,
      district: 'DOWNTOWN',
      style: 'CONCRETE',
      facade: '#b9b2a4',
      accent: '#e6dfcd',
      roof: 'STEPPED',
      sign: 'CITY HALL',
      enterable: 'CITY_HALL',
      door: { x: plaza.x - 16, z: plaza.z + 18 + 6.6, rotationY: 0 },
    };
    out.buildings.push(hall);
    addPoi(out, { id: 'poi-CITY_HALL', kind: 'CITY_HALL', name: 'CITY HALL / JOB CENTRE', x: hall.door!.x, z: hall.door!.z, rotationY: 0, interior: 'CITY_HALL' });
  }

  // gas stations + public parking on the map
  const suburban = out.blocks.filter((b) => b.district === 'SUBURBAN');
  const gasBlock = suburban[2] ?? out.blocks[0];
  out.props.push({ kind: 'SIGN', x: gasBlock.x + 20, z: gasBlock.z - 28, rotationY: 0, scale: 1, label: 'FUEL' });
  addPoi(out, { id: 'poi-GAS', kind: 'GAS_STATION', name: 'CITY FUEL', x: gasBlock.x + 18, z: gasBlock.z - 24, rotationY: 0 });

  const parkingBlock = out.blocks.find((b) => b.kind === 'PARKING');
  if (parkingBlock) {
    addPoi(out, { id: 'poi-PARKING', kind: 'PARKING', name: 'AIRPORT PARKING', x: parkingBlock.x, z: parkingBlock.z, rotationY: 0 });
  }
  if (plaza) {
    addPoi(out, { id: 'poi-PLAZA', kind: 'PLAZA', name: 'CENTRAL PLAZA', x: plaza.x, z: plaza.z - 24, rotationY: 0 });
  }

  // ---------------- interiors ----------------
  const interiorDefs: Array<{ key: InteriorKey; name: string; size: { width: number; depth: number } }> = [
    { key: 'BANK', name: 'CITY BANK', size: { width: 26, depth: 20 } },
    { key: 'DEALERSHIP', name: 'MIDNIGHT MOTORS', size: { width: 30, depth: 24 } },
    { key: 'REAL_ESTATE', name: 'SKYLINE REALTY', size: { width: 24, depth: 18 } },
    { key: 'CITY_HALL', name: 'CITY HALL', size: { width: 26, depth: 20 } },
    { key: 'HOSPITAL', name: 'CITY HOSPITAL', size: { width: 24, depth: 20 } },
    { key: 'POLICE', name: 'POLICE HQ', size: { width: 24, depth: 20 } },
    { key: 'APARTMENT', name: 'RESIDENCE', size: { width: 18, depth: 14 } },
  ];
  interiorDefs.forEach((def, index) => {
    const origin = { x: 0, y: -120 - index * 40, z: 0 };
    const poiId = out.pois.find((p) => p.interior === def.key)?.id ?? '';
    out.interiors.push({
      key: def.key,
      name: def.name,
      origin,
      size: def.size,
      entryPoiId: poiId,
      spawn: { x: origin.x, y: origin.y, z: origin.z + def.size.depth / 2 - 3 },
      exit: { x: origin.x, y: origin.y, z: origin.z + def.size.depth / 2 + 1.2, rotationY: 0 },
    });
  });

  // ---------------- property listings ----------------
  const residentialBuildings = out.buildings.filter((b) => b.district === 'RESIDENTIAL');
  const suburbanHouses = out.buildings.filter((b) => b.district === 'SUBURBAN' && b.style === 'HOUSE');
  const downtownTowers = out.buildings.filter((b) => b.district === 'DOWNTOWN' && b.height > 40);
  const listingSource: Array<{ b: BuildingDef; type: PropertyListingDef['type']; price: number; rent: number; label: string }> = [];
  downtownTowers.slice(0, 3).forEach((b, i) =>
    listingSource.push({
      b,
      type: i === 0 ? 'PENTHOUSE' : 'LUXURY_APARTMENT',
      price: i === 0 ? 420000 : 185000,
      rent: i === 0 ? 9000 : 4200,
      label: i === 0 ? 'Penthouse' : 'Luxury Apartment',
    }),
  );
  residentialBuildings.slice(0, 4).forEach((b, i) =>
    listingSource.push({
      b,
      type: i < 2 ? 'APARTMENT' : 'STUDIO',
      price: i < 2 ? 78000 : 42000,
      rent: i < 2 ? 1600 : 950,
      label: i < 2 ? 'Apartment' : 'Studio',
    }),
  );
  suburbanHouses.slice(0, 3).forEach((b, i) =>
    listingSource.push({ b, type: 'HOUSE', price: 145000 + i * 22000, rent: 2400, label: 'House' }),
  );
  listingSource.forEach((entry, i) => {
    out.propertyListings.push({
      key: `prop-${String(i + 1).padStart(2, '0')}`,
      name: `${entry.label} ${entry.b.bx}-${entry.b.bz}${i % 4 === 0 ? '' : ` #${100 + i}`}`,
      type: entry.type,
      district: entry.b.district,
      description: `${entry.label} located in ${entry.b.district.toLowerCase()} district, ${entry.b.bz % 2 === 0 ? 'south' : 'north'} side of the block.`,
      price: entry.price,
      rentPrice: entry.rent,
      interiorKey: 'APARTMENT',
      x: entry.b.x,
      z: entry.b.z + entry.b.depth / 2 + 3,
      rotationY: 0,
    });
  });

  // ---------------- vehicle spawns (dealership forecourt) ----------------
  const dealershipPoi = out.pois.find((p) => p.kind === 'DEALERSHIP');
  const lot = dealershipPoi ? { x: dealershipPoi.x, z: dealershipPoi.z + 12 } : { x: 0, z: 0 };
  const models = ['sedan', 'suv', 'sports', 'super', 'pickup', 'taxi', 'van'];
  models.forEach((modelKey, i) => {
    out.vehicleSpawns.push({
      modelKey,
      x: lot.x - 24 + (i % 4) * 8,
      z: lot.z + Math.floor(i / 4) * 9,
      rotationY: 0,
      color: ['#c0392b', '#2c3e50', '#ecf0f1', '#f1c40f', '#27ae60', '#e67e22', '#8e44ad'][i % 7],
    });
  });

  // ---------------- spawn points ----------------
  const spawn = plaza
    ? { x: plaza.x + 8, z: plaza.z - 12, rotationY: 0 }
    : { x: 0, z: 0, rotationY: 0 };
  out.spawnPoints.push(spawn, { x: spawn.x + 3, z: spawn.z + 2, rotationY: 0.4 }, { x: spawn.x - 3, z: spawn.z + 1, rotationY: -0.4 });

  return out;
}

let cached: CityLayout | null = null;
export function getCityLayout(): CityLayout {
  if (!cached) cached = buildLayout();
  return cached;
}

/** Flat list of building collision boxes in world space (server validation + client physics). */
export function getCollisionBoxes(): Array<{ x: number; z: number; w: number; d: number; h: number }> {
  return getCityLayout().buildings.map((b) => ({ x: b.x, z: b.z, w: b.width, d: b.depth, h: b.height }));
}
