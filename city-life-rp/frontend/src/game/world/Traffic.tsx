import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getCityLayout } from '@city/shared';
import { useSettings } from '../../stores/settingsStore';

interface Car {
  roadIndex: number;
  axis: 'x' | 'z';
  at: number;
  lane: number;
  offset: number;
  speed: number;
  dir: number;
  color: string;
}

interface Pedestrian {
  blockX: number;
  blockZ: number;
  t: number;
  speed: number;
  phase: number;
  color: string;
}

/** Shared materials: one program per paint colour instead of one per ambient car mesh. */
const trafficMaterials = new Map<string, THREE.MeshStandardMaterial>();
function paint(color: string): THREE.MeshStandardMaterial {
  const hit = trafficMaterials.get(color);
  if (hit) return hit;
  const made = new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.42 });
  trafficMaterials.set(color, made);
  return made;
}
const trafficGlass = new THREE.MeshStandardMaterial({ color: '#101a24', roughness: 0.14, metalness: 0.62 });
const trafficTyre = new THREE.MeshStandardMaterial({ color: '#15181d', roughness: 0.9 });
const trafficHead = new THREE.MeshStandardMaterial({ color: '#fff3d0', emissive: '#ffe9b0', emissiveIntensity: 1.6, toneMapped: false });
const trafficTail = new THREE.MeshStandardMaterial({ color: '#7a1414', emissive: '#ff2020', emissiveIntensity: 0.7, toneMapped: false });
const pedSkin = new THREE.MeshStandardMaterial({ color: '#c9a48b', roughness: 0.8 });

/** Shared rounded shells so ambient cars read as vehicles, not crates. */
const trafficBodyGeo = new RoundedBoxGeometry(1.9, 0.62, 4.3, 2, 0.16);
const trafficCabinGeo = new RoundedBoxGeometry(1.65, 0.55, 2.1, 2, 0.14);
const trafficRoofGeo = new RoundedBoxGeometry(1.55, 0.07, 1.9, 2, 0.03);

/** Client-side ambience only: the server does not simulate these actors. */
export function Traffic() {
  const trafficDensity = useSettings((s) => s.trafficDensity);
  const pedestrianDensity = useSettings((s) => s.pedestrianDensity);
  const layout = useMemo(() => getCityLayout(), []);
  const carRefs = useRef<Array<THREE.Group | null>>([]);
  const pedRefs = useRef<Array<THREE.Group | null>>([]);

  const cars = useMemo<Car[]>(() => {
    const count = Math.round(4 + trafficDensity * 20);
    const palette = ['#c0392b', '#2c3e50', '#ecf0f1', '#f1c40f', '#27ae60', '#8e44ad', '#34495e'];
    return Array.from({ length: count }, (_, i) => {
      const road = layout.roads[(i * 3) % layout.roads.length];
      return {
        roadIndex: road.index,
        axis: road.axis,
        at: road.at,
        lane: (i % 2 === 0 ? 1 : -1) * 4.6,
        offset: (Math.random() * 2 - 1) * layout.halfExtent,
        speed: 7 + Math.random() * 9,
        dir: i % 2 === 0 ? 1 : -1,
        color: palette[i % palette.length],
      };
    });
  }, [layout, trafficDensity]);

  const pedestrians = useMemo<Pedestrian[]>(() => {
    const count = Math.round(6 + pedestrianDensity * 34);
    return Array.from({ length: count }, (_, i) => {
      const block = layout.blocks[(i * 7) % layout.blocks.length];
      return {
        blockX: block.x,
        blockZ: block.z,
        t: Math.random() * Math.PI * 2,
        speed: 0.55 + Math.random() * 0.6,
        phase: Math.random() * Math.PI,
        color: ['#2c3e50', '#8e5a3c', '#334e68', '#5a3b5d', '#3f5f4a'][i % 5],
      };
    });
  }, [layout, pedestrianDensity]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    cars.forEach((car, index) => {
      car.offset += car.speed * car.dir * dt;
      const limit = layout.halfExtent;
      if (car.offset > limit) car.offset = -limit;
      if (car.offset < -limit) car.offset = limit;
      const group = carRefs.current[index];
      if (!group) return;
      if (car.axis === 'z') {
        group.position.set(car.at + car.lane, 0.35, car.offset);
        group.rotation.y = car.dir > 0 ? 0 : Math.PI;
      } else {
        group.position.set(car.offset, 0.35, car.at + car.lane);
        group.rotation.y = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    });

    pedestrians.forEach((ped, index) => {
      ped.t += dt * ped.speed;
      const radius = 27;
      const group = pedRefs.current[index];
      if (!group) return;
      // walk a rounded rectangle around the block
      const perimeter = 4 * radius;
      const dist = (ped.t * 3) % perimeter;
      const side = Math.floor(dist / radius);
      const local = dist - side * radius;
      let x = 0;
      let z = 0;
      let heading = 0;
      if (side === 0) {
        x = -radius + local;
        z = -radius;
        heading = Math.PI / 2;
      } else if (side === 1) {
        x = radius;
        z = -radius + local;
        heading = Math.PI;
      } else if (side === 2) {
        x = radius - local;
        z = radius;
        heading = -Math.PI / 2;
      } else {
        x = -radius;
        z = radius - local;
        heading = 0;
      }
      group.position.set(ped.blockX + x, 0.24, ped.blockZ + z);
      group.rotation.y = heading;
      group.children[1].position.y = 0.62 + Math.abs(Math.sin(ped.t * 6 + ped.phase)) * 0.05;
    });
  });

  return (
    <group>
      {cars.map((car, index) => (
        <group
          key={`car-${index}`}
          ref={(el) => {
            carRefs.current[index] = el;
          }}
        >
          <mesh castShadow position={[0, 0.35, 0]} geometry={trafficBodyGeo} material={paint(car.color)} />
          <mesh castShadow position={[0, 0.78, -0.1]} geometry={trafficCabinGeo} material={trafficGlass} />
          <mesh position={[0, 1.02, -0.1]} geometry={trafficRoofGeo} material={paint(car.color)} />
          {[[-0.8, 1.4], [0.8, 1.4], [-0.8, -1.4], [0.8, -1.4]].map(([x, z], wheelIndex) => (
            <mesh key={wheelIndex} position={[x, 0.02, z]} rotation={[0, 0, Math.PI / 2]} material={trafficTyre}>
              <cylinderGeometry args={[0.32, 0.32, 0.24, 16]} />
            </mesh>
          ))}
          <mesh position={[0, 0.5, 2.16]} material={trafficHead}>
            <boxGeometry args={[1.5, 0.16, 0.06]} />
          </mesh>
          <mesh position={[0, 0.5, -2.16]} material={trafficTail}>
            <boxGeometry args={[1.5, 0.12, 0.06]} />
          </mesh>
        </group>
      ))}

      {pedestrians.map((ped, index) => (
        <group
          key={`ped-${index}`}
          ref={(el) => {
            pedRefs.current[index] = el;
          }}
        >
          <mesh castShadow position={[0, 0.55, 0]} material={paint(ped.color)}>
            <capsuleGeometry args={[0.19, 0.6, 4, 8]} />
          </mesh>
          <mesh castShadow position={[0, 0.62, 0]} material={pedSkin}>
            <sphereGeometry args={[0.16, 12, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
