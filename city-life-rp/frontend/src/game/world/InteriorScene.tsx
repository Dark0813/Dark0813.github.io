import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import type { InteriorKey } from '@city/shared';
import { getCityLayout } from '@city/shared';

export interface InteriorZone {
  id: string;
  label: string;
  action: 'EXIT' | 'BANK' | 'VEHICLES' | 'PROPERTIES' | 'JOBS' | 'HEAL' | 'POLICE' | 'REST';
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Interaction points inside each interior, in interior-local coordinates. */
export function interiorZones(key: InteriorKey, originY: number, depth: number): InteriorZone[] {
  const base = { y: originY + 1 };
  const exit: InteriorZone = { id: 'exit', label: 'Exit to street', action: 'EXIT', x: 0, z: depth / 2 - 2, radius: 3.2, ...base };
  switch (key) {
    case 'BANK':
      return [exit, { id: 'teller', label: 'Bank teller', action: 'BANK', x: 0, z: -depth / 2 + 3.2, radius: 3.6, ...base }];
    case 'DEALERSHIP':
      return [exit, { id: 'sales', label: 'Sales desk', action: 'VEHICLES', x: -6, z: -depth / 2 + 3.5, radius: 4, ...base }];
    case 'REAL_ESTATE':
      return [exit, { id: 'agent', label: 'Property agent', action: 'PROPERTIES', x: 0, z: -depth / 2 + 3.2, radius: 3.8, ...base }];
    case 'CITY_HALL':
      return [exit, { id: 'clerk', label: 'Job centre clerk', action: 'JOBS', x: 0, z: -depth / 2 + 3.2, radius: 3.8, ...base }];
    case 'HOSPITAL':
      return [exit, { id: 'nurse', label: 'Triage nurse (heal)', action: 'HEAL', x: 0, z: -depth / 2 + 3.2, radius: 3.4, ...base }];
    case 'POLICE':
      return [exit, { id: 'desk', label: 'Duty desk', action: 'POLICE', x: 0, z: -depth / 2 + 3.2, radius: 3.4, ...base }];
    case 'APARTMENT':
      return [exit, { id: 'bed', label: 'Rest (save)', action: 'REST', x: 0, z: -depth / 2 + 3.6, radius: 3.2, ...base }];
    default:
      return [exit];
  }
}

function Counter({ position, width = 7, label }: { position: [number, number, number]; width?: number; label?: string }) {
  return (
    <group position={position}>
      <mesh castShadow receiveShadow position={[0, 0.55, 0]}>
        <boxGeometry args={[width, 1.1, 1.2]} />
        <meshStandardMaterial color="#2b3542" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.12, 0]}>
        <boxGeometry args={[width + 0.2, 0.08, 1.4]} />
        <meshStandardMaterial color="#c9d4e0" roughness={0.35} metalness={0.35} />
      </mesh>
      {label && (
        <Html position={[0, 1.9, 0]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
          <div className="rounded border border-white/15 bg-ink-900/80 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-300">{label}</div>
        </Html>
      )}
    </group>
  );
}

function Furniture({ interiorKey }: { interiorKey: InteriorKey }) {
  const wood = <meshStandardMaterial color="#5a4433" roughness={0.85} />;
  switch (interiorKey) {
    case 'BANK':
      return (
        <group>
          <Counter position={[0, 0, -7]} width={9} label="Teller" />
          {[-5, 5].map((x) => (
            <mesh key={x} position={[x, 0.6, 2]} castShadow>
              <boxGeometry args={[1.2, 1.2, 1.2]} />
              {wood}
            </mesh>
          ))}
          <mesh position={[0, 0.5, 5]} castShadow>
            <boxGeometry args={[6, 0.9, 1.4]} />
            <meshStandardMaterial color="#1d2632" />
          </mesh>
        </group>
      );
    case 'DEALERSHIP':
      return (
        <group>
          <Counter position={[-6, 0, -8]} width={6} label="Sales" />
          {[-7, 0, 7].map((x) => (
            <group key={x} position={[x, 0, 1]}>
              <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[2.4, 2.6, 0.2, 24]} />
                <meshStandardMaterial color="#20262e" metalness={0.4} roughness={0.6} />
              </mesh>
            </group>
          ))}
        </group>
      );
    case 'REAL_ESTATE':
      return (
        <group>
          <Counter position={[0, 0, -7]} width={8} label="Agent" />
          <mesh position={[-6, 1.6, -HALF_DEPTH + 0.4]} rotation={[0, 0, 0]}>
            <planeGeometry args={[6, 3]} />
            <meshStandardMaterial color="#1b2a3a" emissive="#2aa8f2" emissiveIntensity={0.15} />
          </mesh>
        </group>
      );
    case 'CITY_HALL':
      return (
        <group>
          <Counter position={[0, 0, -7]} width={9} label="Job centre" />
          {[-4, 0, 4].map((x) => (
            <mesh key={x} position={[x, 0.3, 1]} castShadow>
              <boxGeometry args={[1.4, 0.12, 0.7]} />
              <meshStandardMaterial color="#3a4653" />
            </mesh>
          ))}
        </group>
      );
    case 'HOSPITAL':
      return (
        <group>
          <Counter position={[0, 0, -7]} width={7} label="Triage" />
          {[-5, 0, 5].map((x) => (
            <group key={x} position={[x, 0, 2]}>
              <mesh position={[0, 0.55, 0]} castShadow>
                <boxGeometry args={[1.9, 0.18, 0.9]} />
                <meshStandardMaterial color="#d7e3ee" />
              </mesh>
              {[-0.8, 0.8].map((dx) => (
                <mesh key={dx} position={[dx, 0.3, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, 0.5, 6]} />
                  <meshStandardMaterial color="#8a99a8" metalness={0.6} />
                </mesh>
              ))}
            </group>
          ))}
        </group>
      );
    case 'POLICE':
      return (
        <group>
          <Counter position={[0, 0, -7]} width={8} label="Duty desk" />
          <mesh position={[-7, 1.2, -2]} castShadow>
            <boxGeometry args={[0.2, 2.4, 5]} />
            <meshStandardMaterial color="#1c2735" metalness={0.5} />
          </mesh>
        </group>
      );
    case 'APARTMENT':
      return (
        <group>
          <mesh position={[-4, 0.35, -3]} castShadow>
            <boxGeometry args={[3, 0.6, 4]} />
            <meshStandardMaterial color="#2c3a48" />
          </mesh>
          <mesh position={[-4, 0.85, -3]} castShadow>
            <boxGeometry args={[3, 0.4, 4]} />
            <meshStandardMaterial color="#8496a8" />
          </mesh>
          <mesh position={[3, 0.45, 2]} castShadow>
            <boxGeometry args={[3.6, 0.9, 2]} />
            <meshStandardMaterial color="#3d4c5c" />
          </mesh>
          <mesh position={[0, 0.4, -5]} castShadow>
            <boxGeometry args={[2, 0.8, 1]} />
            <meshStandardMaterial color="#4a3a2c" />
          </mesh>
        </group>
      );
    default:
      return null;
  }
}

const HALF_DEPTH = 9;

export function InteriorScene({ interiorKey }: { interiorKey: InteriorKey }) {
  const layout = useMemo(() => getCityLayout(), []);
  const def = layout.interiors.find((i) => i.key === interiorKey);
  if (!def) return null;
  const { width, depth } = def.size;
  const originY = def.origin.y;

  return (
    <group position={[def.origin.x, originY, def.origin.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color="#3a3f47" roughness={0.7} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 4.2, 0]}>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color="#1b2028" roughness={0.9} side={2} />
      </mesh>

      {/* walls */}
      <mesh position={[0, 2.1, -depth / 2]} receiveShadow>
        <boxGeometry args={[width, 4.2, 0.3]} />
        <meshStandardMaterial color="#d8d2c6" roughness={0.9} />
      </mesh>
      <mesh position={[-width / 2, 2.1, 0]} receiveShadow>
        <boxGeometry args={[0.3, 4.2, depth]} />
        <meshStandardMaterial color="#cfc9bd" roughness={0.9} />
      </mesh>
      <mesh position={[width / 2, 2.1, 0]} receiveShadow>
        <boxGeometry args={[0.3, 4.2, depth]} />
        <meshStandardMaterial color="#cfc9bd" roughness={0.9} />
      </mesh>
      {/* front wall with a door gap */}
      <mesh position={[-width / 4 - 1.2, 2.1, depth / 2]} receiveShadow>
        <boxGeometry args={[width / 2 - 1.5, 4.2, 0.3]} />
        <meshStandardMaterial color="#cfc9bd" roughness={0.9} />
      </mesh>
      <mesh position={[width / 4 + 1.2, 2.1, depth / 2]} receiveShadow>
        <boxGeometry args={[width / 2 - 1.5, 4.2, 0.3]} />
        <meshStandardMaterial color="#cfc9bd" roughness={0.9} />
      </mesh>

      {/* sign over the door */}
      <Html position={[0, 3.4, depth / 2 - 0.2]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
        <div className="rounded-md border border-brand-400/40 bg-ink-900/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-brand-400">
          {def.name}
        </div>
      </Html>

      <Furniture interiorKey={interiorKey} />

      <pointLight position={[0, 3.4, 0]} intensity={18} distance={30} color="#ffe9c8" />
      <pointLight position={[0, 3, depth / 2 - 4]} intensity={9} distance={18} color="#bcd8ff" />

      {/* exit marker */}
      <mesh position={[0, 0.05, depth / 2 - 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.2, 1.7, 28]} />
        <meshBasicMaterial color="#22c55e" transparent opacity={0.65} side={2} toneMapped={false} />
      </mesh>
    </group>
  );
}
