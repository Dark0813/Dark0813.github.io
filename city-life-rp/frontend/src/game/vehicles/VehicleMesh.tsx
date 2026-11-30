import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { VehicleNetState } from '@city/shared';

const SIZE: Record<string, { w: number; h: number; l: number; cabin: [number, number, number]; cabinZ: number }> = {
  SEDAN: { w: 1.9, h: 0.62, l: 4.4, cabin: [1.66, 0.56, 2.1], cabinZ: -0.16 },
  SUV: { w: 2.05, h: 0.78, l: 4.7, cabin: [1.84, 0.74, 2.6], cabinZ: -0.2 },
  SPORTS: { w: 1.95, h: 0.52, l: 4.3, cabin: [1.6, 0.46, 1.7], cabinZ: -0.35 },
  SUPER: { w: 2, h: 0.46, l: 4.4, cabin: [1.52, 0.42, 1.5], cabinZ: -0.4 },
  PICKUP: { w: 2, h: 0.7, l: 5.1, cabin: [1.8, 0.64, 1.9], cabinZ: 0.55 },
  TAXI: { w: 1.9, h: 0.64, l: 4.5, cabin: [1.66, 0.56, 2.1], cabinZ: -0.16 },
  VAN: { w: 2.05, h: 0.95, l: 5, cabin: [1.88, 0.92, 3], cabinZ: -0.2 },
  POLICE: { w: 2, h: 0.64, l: 4.6, cabin: [1.7, 0.6, 2.1], cabinZ: -0.16 },
  EMERGENCY: { w: 2.1, h: 1.5, l: 5.4, cabin: [1.92, 1.52, 3.4], cabinZ: -0.2 },
  BUS: { w: 2.45, h: 1.9, l: 9.2, cabin: [2.32, 1.92, 8], cabinZ: 0 },
  TRUCK: { w: 2.4, h: 1.7, l: 7.2, cabin: [2.24, 1.72, 3.4], cabinZ: 1.6 },
};

/** Materials are shared by key so a street full of cars does not compile a program per panel. */
const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(key: string, create: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const hit = materials.get(key);
  if (hit) return hit;
  const made = create();
  materials.set(key, made);
  return made;
}

const glassMaterial = () =>
  material('glass', () => new THREE.MeshStandardMaterial({ color: '#0d1620', roughness: 0.08, metalness: 0.72 }));
const tyreMaterial = () => material('tyre', () => new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.9 }));
const rimMaterial = () => material('rim', () => new THREE.MeshStandardMaterial({ color: '#b9c2cc', roughness: 0.28, metalness: 0.9 }));
const trimMaterial = () => material('trim', () => new THREE.MeshStandardMaterial({ color: '#1a1f26', roughness: 0.55, metalness: 0.45 }));
const headlightMaterial = (on: boolean) =>
  material(on ? 'head-on' : 'head-off', () =>
    new THREE.MeshStandardMaterial({ color: '#fff6de', emissive: '#ffedb8', emissiveIntensity: on ? 2.4 : 0.75, toneMapped: false }),
  );

interface Props {
  vehicle: Pick<VehicleNetState, 'color' | 'modelKey' | 'lights' | 'brake' | 'indicator'> & { category: string };
  showLights?: boolean;
  /** false for ambient traffic: keeps the city lively without a full detail pass per car. */
  detailed?: boolean;
}

/**
 * Procedural vehicle. Bodies use a rounded box so silhouettes read as cars rather than crates,
 * with separate greenhouse, bumpers, mirrors, rims and light clusters. Still asset-free.
 */
export function VehicleMesh({ vehicle, showLights, detailed = true }: Props) {
  const size = SIZE[vehicle.category] ?? SIZE.SEDAN;
  const body = useMemo(
    () =>
      material(`body:${vehicle.color}`, () =>
        new THREE.MeshStandardMaterial({ color: vehicle.color, roughness: 0.3, metalness: 0.5 }),
      ),
    [vehicle.color],
  );
  // Geometry instances live outside JSX: RoundedBoxGeometry is not in the R3F JSX catalog.
  const geo = useMemo(
    () => ({
      body: new RoundedBoxGeometry(size.w, size.h, size.l, detailed ? 5 : 3, 0.16),
      cabin: new RoundedBoxGeometry(size.cabin[0], size.cabin[1], size.cabin[2], detailed ? 4 : 3, 0.12),
      roof: new RoundedBoxGeometry(size.cabin[0] * 0.86, 0.08, size.cabin[2] * 0.82, 3, 0.04),
      cargo: new RoundedBoxGeometry(size.w, size.h * 1.45, size.l * 0.52, 2, 0.06),
    }),
    [size, detailed],
  );
  const wheelY = 0.34;
  const lightOn = Boolean(showLights || vehicle.lights);
  const indicatorColor = vehicle.indicator === 'none' ? '#3a2a10' : '#ffb020';
  const indicatorOn = vehicle.indicator !== 'none';
  const indicator = useMemo(
    () =>
      material(indicatorOn ? 'indicator-on' : 'indicator-off', () =>
        new THREE.MeshStandardMaterial({
          color: indicatorColor,
          emissive: indicatorColor,
          emissiveIntensity: indicatorOn ? 2.2 : 0.08,
          toneMapped: false,
        }),
      ),
    [indicatorColor, indicatorOn],
  );
  const brake = useMemo(
    () =>
      material(vehicle.brake ? 'brake-on' : 'brake-off', () =>
        new THREE.MeshStandardMaterial({
          color: '#7a1414',
          emissive: '#ff2020',
          emissiveIntensity: vehicle.brake ? 2.8 : 0.3,
          toneMapped: false,
        }),
      ),
    [vehicle.brake],
  );
  const headlight = headlightMaterial(lightOn);
  const glass = glassMaterial();
  const tyre = tyreMaterial();
  const rim = rimMaterial();
  const trim = trimMaterial();

  const wheelX = size.w / 2 - 0.08;
  const wheelZ = size.l * 0.3;
  const bodyY = 0.42 + size.h / 2;

  return (
    <group>
      {/* chassis */}
      <mesh castShadow receiveShadow position={[0, bodyY, 0]} geometry={geo.body} material={body} />
      {/* greenhouse */}
      <mesh
        castShadow
        position={[0, 0.42 + size.h + size.cabin[1] / 2 - 0.14, size.cabinZ]}
        material={glass}
        geometry={geo.cabin}
      />
      {/* painted roof panel */}
      <mesh position={[0, 0.42 + size.h + size.cabin[1] - 0.14, size.cabinZ]} material={body} geometry={geo.roof} />

      {/* bumpers */}
      <mesh position={[0, 0.5, size.l / 2 + 0.02]} material={trim}>
        <boxGeometry args={[size.w * 0.96, 0.22, 0.14]} />
      </mesh>
      <mesh position={[0, 0.5, -size.l / 2 - 0.02]} material={trim}>
        <boxGeometry args={[size.w * 0.96, 0.22, 0.14]} />
      </mesh>
      {/* grille */}
      <mesh position={[0, bodyY, size.l / 2 + 0.01]} material={trim}>
        <boxGeometry args={[size.w * 0.5, size.h * 0.32, 0.06]} />
      </mesh>

      {/* wheels */}
      {[
        [-wheelX, wheelZ],
        [wheelX, wheelZ],
        [-wheelX, -wheelZ],
        [wheelX, -wheelZ],
      ].map(([x, z], index) => (
        <group key={index} position={[x, wheelY, z]} rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow material={tyre}>
            <cylinderGeometry args={[0.34, 0.34, 0.24, detailed ? 24 : 14]} />
          </mesh>
          <mesh position={[0, index % 2 === 0 ? 0.13 : -0.13, 0]} material={rim}>
            <cylinderGeometry args={[0.21, 0.21, 0.04, detailed ? 20 : 12]} />
          </mesh>
          {detailed && (
            <>
              {/* hub cap and brake disc */}
              <mesh position={[0, index % 2 === 0 ? 0.152 : -0.152, 0]} material={rim}>
                <cylinderGeometry args={[0.075, 0.075, 0.02, 12]} />
              </mesh>
              <mesh position={[0, index % 2 === 0 ? 0.1 : -0.1, 0]} material={trim}>
                <cylinderGeometry args={[0.245, 0.245, 0.025, 18]} />
              </mesh>
            </>
          )}
        </group>
      ))}

      {/* light clusters */}
      <mesh position={[-size.w * 0.3, 0.66, size.l / 2 + 0.05]} material={headlight}>
        <boxGeometry args={[size.w * 0.26, 0.13, 0.06]} />
      </mesh>
      <mesh position={[size.w * 0.3, 0.66, size.l / 2 + 0.05]} material={headlight}>
        <boxGeometry args={[size.w * 0.26, 0.13, 0.06]} />
      </mesh>
      <mesh position={[-size.w * 0.3, 0.66, -size.l / 2 - 0.05]} material={brake}>
        <boxGeometry args={[size.w * 0.26, 0.13, 0.06]} />
      </mesh>
      <mesh position={[size.w * 0.3, 0.66, -size.l / 2 - 0.05]} material={brake}>
        <boxGeometry args={[size.w * 0.26, 0.13, 0.06]} />
      </mesh>

      {/* indicators */}
      <mesh position={[-size.w / 2 + 0.12, 0.66, size.l / 2 + 0.05]} material={indicator}>
        <boxGeometry args={[0.2, 0.1, 0.05]} />
      </mesh>
      <mesh position={[size.w / 2 - 0.12, 0.66, size.l / 2 + 0.05]} material={indicator}>
        <boxGeometry args={[0.2, 0.1, 0.05]} />
      </mesh>

      {detailed && (
        <>
          {/* mirrors */}
          <mesh position={[-size.w / 2 - 0.06, 0.42 + size.h + size.cabin[1] * 0.55, size.cabinZ + size.cabin[2] / 2]} material={trim}>
            <boxGeometry args={[0.16, 0.09, 0.07]} />
          </mesh>
          <mesh position={[size.w / 2 + 0.06, 0.42 + size.h + size.cabin[1] * 0.55, size.cabinZ + size.cabin[2] / 2]} material={trim}>
            <boxGeometry args={[0.16, 0.09, 0.07]} />
          </mesh>
          {/* exhaust */}
          <mesh position={[size.w * 0.3, 0.3, -size.l / 2 - 0.04]} rotation={[Math.PI / 2, 0, 0]} material={trim}>
            <cylinderGeometry args={[0.06, 0.06, 0.16, 10]} />
          </mesh>
          {/* side skirts */}
          <mesh position={[0, 0.36, 0]} material={trim}>
            <boxGeometry args={[size.w + 0.05, 0.1, size.l * 0.6]} />
          </mesh>
          {/* window pillars on both flanks */}
          {[-1, 1].map((side) => (
            <group key={side}>
              {[-1, 1].map((end) => (
                <mesh
                  key={end}
                  position={[
                    side * (size.w / 2 + 0.006),
                    0.42 + size.h - 0.14 + size.cabin[1] / 2,
                    size.cabinZ + end * size.cabin[2] * 0.44,
                  ]}
                  material={trim}
                >
                  <boxGeometry args={[0.02, size.cabin[1] * 0.9, 0.055]} />
                </mesh>
              ))}
            </group>
          ))}
          {/* rear plate */}
          <mesh position={[0, 0.52, -size.l / 2 - 0.1]} material={rim}>
            <boxGeometry args={[0.44, 0.13, 0.02]} />
          </mesh>
        </>
      )}

      {(vehicle.category === 'SPORTS' || vehicle.category === 'SUPER') && (
        <>
          <mesh position={[0, 0.42 + size.h + 0.12, -size.l / 2 + 0.12]} material={body}>
            <boxGeometry args={[size.w * 0.92, 0.06, 0.5]} />
          </mesh>
          <mesh position={[-size.w * 0.34, 0.42 + size.h, -size.l / 2 + 0.12]} material={trim}>
            <boxGeometry args={[0.07, 0.16, 0.3]} />
          </mesh>
          <mesh position={[size.w * 0.34, 0.42 + size.h, -size.l / 2 + 0.12]} material={trim}>
            <boxGeometry args={[0.07, 0.16, 0.3]} />
          </mesh>
        </>
      )}

      {(vehicle.category === 'POLICE' || vehicle.category === 'EMERGENCY') && (
        <mesh position={[0, 0.42 + size.h + size.cabin[1] + 0.04, size.cabinZ]}>
          <boxGeometry args={[size.w * 0.62, 0.16, 0.42]} />
          <meshStandardMaterial
            color={vehicle.category === 'POLICE' ? '#1c3fbf' : '#c0392b'}
            emissive={vehicle.category === 'POLICE' ? '#2b6cff' : '#ff2b2b'}
            emissiveIntensity={2.4}
            toneMapped={false}
          />
        </mesh>
      )}

      {vehicle.category === 'BUS' && (
        <>
          {/* window band down both sides */}
          <mesh position={[0, 0.42 + size.h * 0.68, 0]} material={glass}>
            <boxGeometry args={[size.w + 0.03, size.h * 0.42, size.l * 0.86]} />
          </mesh>
          {/* doors */}
          <mesh position={[-size.w / 2 - 0.02, 0.42 + size.h * 0.35, size.l * 0.22]} material={trim}>
            <boxGeometry args={[0.06, size.h * 0.62, 1.1]} />
          </mesh>
          <mesh position={[-size.w / 2 - 0.02, 0.42 + size.h * 0.35, -size.l * 0.18]} material={trim}>
            <boxGeometry args={[0.06, size.h * 0.62, 1.1]} />
          </mesh>
          {/* roof unit */}
          <mesh position={[0, 0.42 + size.h + 0.12, -size.l * 0.2]} material={trim}>
            <boxGeometry args={[size.w * 0.5, 0.2, 1.6]} />
          </mesh>
        </>
      )}

      {vehicle.category === 'TRUCK' && (
        <>
          {/* cargo box behind the cab */}
          <mesh castShadow position={[0, 0.42 + size.h * 0.72, -size.l * 0.28]} geometry={geo.cargo} material={body} />
          <mesh position={[0, 0.42 + size.h * 1.45 + 0.06, -size.l * 0.28]} material={trim}>
            <boxGeometry args={[size.w * 0.9, 0.08, size.l * 0.46]} />
          </mesh>
        </>
      )}

      {vehicle.category === 'TAXI' && (
        <mesh position={[0, 0.42 + size.h + size.cabin[1] + 0.02, size.cabinZ]}>
          <boxGeometry args={[0.6, 0.16, 0.26]} />
          <meshStandardMaterial color="#f5c542" emissive="#ffcc33" emissiveIntensity={1.4} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}
