import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_WIDTH, getCityLayout, type BuildingDef, type CityLayout } from '@city/shared';
import { asphaltTexture, facadeTexture, grassTexture, plazaTexture, poiLabelTexture, roofTexture, sidewalkTexture, signTexture } from './textures';
import { envState } from '../../stores/worldStore';
import { localPlayer } from '../state';

/** One shared roof material: a material per building defeated three.js' state batching. */
let sharedRoof: THREE.MeshStandardMaterial | null = null;
function roofMaterial(): THREE.MeshStandardMaterial {
  if (!sharedRoof) {
    sharedRoof = new THREE.MeshStandardMaterial({ map: roofTexture(), color: '#6d7278', roughness: 0.95 });
  }
  return sharedRoof;
}

const PARK_KINDS = new Set(['PARK', 'PLAZA']);

/**
 * Architectural trim (plinth, parapet, corner mullions) is merged into one geometry
 * per building: it hides with the parent building and costs a single draw call.
 */
const trimStone = new THREE.MeshStandardMaterial({ color: '#8e9296', roughness: 0.92 });
const trimPlinth = new THREE.MeshStandardMaterial({ color: '#5f646a', roughness: 0.95 });
const trimHvac = new THREE.MeshStandardMaterial({ color: '#9aa2aa', roughness: 0.7, metalness: 0.35 });

function boxAt(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

function buildingTrim(building: BuildingDef): {
  base: THREE.BufferGeometry | null;
  shell: THREE.BufferGeometry | null;
  units: THREE.BufferGeometry | null;
} {
  const { width: w, depth: d, height: h } = building;
  const shellParts: THREE.BufferGeometry[] = [
    boxAt(w, 0.55, 0.3, 0, h + 0.5, d / 2 - 0.15),
    boxAt(w, 0.55, 0.3, 0, h + 0.5, -d / 2 + 0.15),
    boxAt(0.3, 0.55, d, w / 2 - 0.15, h + 0.5, 0),
    boxAt(0.3, 0.55, d, -w / 2 + 0.15, h + 0.5, 0),
  ];
  if (building.style === 'GLASS' && h > 12) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        shellParts.push(boxAt(0.26, h, 0.26, (sx * w) / 2, h / 2 + 0.22, (sz * d) / 2));
      }
    }
  }
  return {
    base: mergeGeometries([boxAt(w + 0.4, 0.9, d + 0.4, 0, 0.67, 0)], false),
    shell: mergeGeometries(shellParts, false),
    units: h > 8 ? mergeGeometries([boxAt(w * 0.24, 1.1, d * 0.2, 0, h + 1.2, 0), boxAt(w * 0.12, 0.6, d * 0.12, w * 0.2, h + 0.95, 0)], false) : null,
  };
}

interface InstanceTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  color?: string;
}

function Instances({
  geometry,
  material,
  transforms,
  castShadow,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  transforms: InstanceTransform[];
  castShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    transforms.forEach((t, index) => {
      position.set(...t.position);
      euler.set(...(t.rotation ?? [0, 0, 0]));
      quaternion.setFromEuler(euler);
      scale.set(...(t.scale ?? [1, 1, 1]));
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      if (t.color) mesh.setColorAt(index, new THREE.Color(t.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.count = transforms.length;
  }, [transforms]);

  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, transforms.length)]}
      castShadow={castShadow}
      receiveShadow
      frustumCulled={false}
    />
  );
}

function Building({ building }: { building: BuildingDef }) {
  const cols = Math.max(2, Math.min(10, Math.round(building.width / 3.4)));
  const rows = Math.max(2, Math.min(30, Math.round(building.height / 3.6)));
  const facade = useMemo(
    () => facadeTexture(building.style, building.facade, building.accent, cols, rows),
    [building.style, building.facade, building.accent, cols, rows],
  );
  const roof = useMemo(() => roofMaterial(), []);
  const sign = useMemo(() => (building.sign ? signTexture(building.sign) : null), [building.sign]);
  const material = useRef<THREE.MeshStandardMaterial>(null);
  const isGlass = building.style === 'GLASS';
  const isHouse = building.style === 'HOUSE';
  const trim = useMemo(() => buildingTrim(building), [building]);

  useFrame(() => {
    if (!material.current) return;
    const target = 0.1 + envState.night * (isGlass ? 1.5 : 1.1);
    if (Math.abs(material.current.emissiveIntensity - target) > 0.03) {
      material.current.emissiveIntensity = target;
    }
  });

  return (
    <group position={[building.x, 0, building.z]}>
      <mesh castShadow={building.height > 14} receiveShadow position={[0, building.height / 2 + 0.22, 0]}>
        <boxGeometry args={[building.width, building.height, building.depth]} />
        <meshStandardMaterial
          ref={material}
          map={facade.map}
          emissiveMap={facade.emissiveMap}
          emissive="#ffe6b8"
          emissiveIntensity={0.12}
          roughness={isGlass ? 0.28 : isHouse ? 0.9 : 0.78}
          metalness={isGlass ? 0.55 : 0.06}
        />
      </mesh>

      {/* roof detail */}
      <mesh position={[0, building.height + 0.35, 0]} receiveShadow material={roof}>
        <boxGeometry args={[building.width * 1.02, 0.3, building.depth * 1.02]} />
      </mesh>

      {/* plinth, parapet, corner mullions and roof plant (merged, one draw call each) */}
      {trim.base && <mesh geometry={trim.base} material={trimPlinth} receiveShadow />}
      {trim.shell && <mesh geometry={trim.shell} material={trimStone} receiveShadow />}
      {trim.units && <mesh geometry={trim.units} material={trimHvac} castShadow receiveShadow />}
      {building.roof === 'ANTENNA' && (
        <>
          <mesh position={[0, building.height + 4, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.08, 8, 6]} />
            <meshStandardMaterial color="#9aa3ab" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, building.height + 8.2, 0]}>
            <sphereGeometry args={[0.26, 8, 8]} />
            <meshStandardMaterial color="#ff4d4d" emissive="#ff2d2d" emissiveIntensity={2} />
          </mesh>
        </>
      )}
      {building.roof === 'TANK' && (
        <group position={[building.width * 0.22, building.height + 1.6, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[1.1, 1.1, 2.2, 12]} />
            <meshStandardMaterial color="#8b5b3d" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.2, 0]}>
            <coneGeometry args={[1.2, 0.7, 12]} />
            <meshStandardMaterial color="#6d4530" roughness={0.9} />
          </mesh>
        </group>
      )}
      {building.roof === 'STEPPED' && (
        <mesh position={[0, building.height + 2.2, 0]} castShadow>
          <boxGeometry args={[building.width * 0.6, 4, building.depth * 0.6]} />
          <meshStandardMaterial color={building.facade} roughness={0.8} />
        </mesh>
      )}
      {building.roof === 'PITCHED' && (
        <mesh position={[0, building.height + 2, 0]} castShadow rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[Math.max(building.width, building.depth) * 0.78, 3.4, 4]} />
          <meshStandardMaterial color="#5d3b34" roughness={0.95} />
        </mesh>
      )}

      {/* shop sign facing the street */}
      {sign && (
        <>
          <mesh position={[0, Math.min(building.height - 1.2, 4.6), building.depth / 2 + 0.08]}>
            <planeGeometry args={[Math.min(building.width * 0.78, 11), 2.4]} />
            <meshBasicMaterial map={sign} transparent toneMapped={false} />
          </mesh>
          <mesh position={[0, Math.min(building.height - 1.2, 4.6), building.depth / 2 + 0.02]}>
            <boxGeometry args={[Math.min(building.width * 0.8, 11.2), 2.6, 0.08]} />
            <meshStandardMaterial color="#0a0f18" emissive="#2aa8f2" emissiveIntensity={envState.night * 0.8} />
          </mesh>
        </>
      )}

      {/* entrance canopy for enterable buildings */}
      {building.door && (
        <group position={[0, 0, building.depth / 2]}>
          <mesh position={[0, 2.5, 0.9]} castShadow>
            <boxGeometry args={[4.6, 0.22, 2]} />
            <meshStandardMaterial color="#1b2431" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.25, 0.05]}>
            <planeGeometry args={[3.4, 2.4]} />
            <meshStandardMaterial color="#0d1620" emissive="#59d2ff" emissiveIntensity={0.6} roughness={0.2} metalness={0.5} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function Ground({ layout }: { layout: CityLayout }) {
  const grass = useMemo(() => grassTexture(), []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[layout.halfExtent * 8, layout.halfExtent * 8]} />
      <meshStandardMaterial map={grass} color="#8d9a80" roughness={1} />
    </mesh>
  );
}

function Roads({ layout }: { layout: CityLayout }) {
  const asphalt = useMemo(() => asphaltTexture(), []);
  const length = layout.halfExtent * 2 + ROAD_WIDTH * 2;

  const dashes = useMemo(() => {
    const transforms: InstanceTransform[] = [];
    const step = 9;
    for (const road of layout.roads) {
      for (let offset = -layout.halfExtent; offset <= layout.halfExtent; offset += step) {
        if (road.axis === 'z') {
          transforms.push({ position: [road.at, 0.06, offset], rotation: [0, 0, 0], scale: [0.26, 0.02, 4] });
        } else {
          transforms.push({ position: [offset, 0.06, road.at], rotation: [0, Math.PI / 2, 0], scale: [0.26, 0.02, 4] });
        }
      }
    }
    return transforms;
  }, [layout]);

  const crosswalks = useMemo(() => {
    const transforms: InstanceTransform[] = [];
    const offsets = [-(ROAD_WIDTH / 2 + 2.6), ROAD_WIDTH / 2 + 2.6];
    for (const roadZ of layout.roads) {
      for (const roadX of layout.roads) {
        for (const dz of offsets) {
          for (let i = -4; i <= 4; i++) {
            transforms.push({ position: [roadX.at + i * 1.15, 0.065, roadZ.at + dz], scale: [0.6, 0.02, 1.8] });
          }
        }
        for (const dx of offsets) {
          for (let i = -4; i <= 4; i++) {
            transforms.push({ position: [roadX.at + dx, 0.065, roadZ.at + i * 1.15], scale: [1.8, 0.02, 0.6] });
          }
        }
      }
    }
    return transforms;
  }, [layout]);

  const edgeLines = useMemo(() => {
    const transforms: InstanceTransform[] = [];
    for (const road of layout.roads) {
      for (const side of [-1, 1]) {
        const offset = side * (ROAD_WIDTH / 2 - 0.85);
        if (road.axis === 'z') {
          transforms.push({ position: [road.at + offset, 0.055, 0], scale: [0.16, 0.02, length] });
        } else {
          transforms.push({ position: [0, 0.055, road.at + offset], scale: [length, 0.02, 0.16] });
        }
      }
    }
    return transforms;
  }, [layout, length]);

  const white = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e9edf1', roughness: 0.8 }), []);
  const dashGeometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);

  return (
    <group>
      {layout.roads.map((road) =>
        road.axis === 'z' ? (
          <mesh key={`rz-${road.index}`} rotation={[-Math.PI / 2, 0, 0]} position={[road.at, 0.02, 0]} receiveShadow>
            <planeGeometry args={[ROAD_WIDTH, length]} />
            <meshStandardMaterial map={asphalt} color="#4b4f55" roughness={0.95} />
          </mesh>
        ) : (
          <mesh key={`rx-${road.index}`} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.02, road.at]} receiveShadow>
            <planeGeometry args={[ROAD_WIDTH, length]} />
            <meshStandardMaterial map={asphalt} color="#4b4f55" roughness={0.95} />
          </mesh>
        ),
      )}
      <Instances geometry={dashGeometry} material={white} transforms={dashes} />
      <Instances geometry={dashGeometry} material={white} transforms={crosswalks} />
      <Instances geometry={dashGeometry} material={white} transforms={edgeLines} />
    </group>
  );
}

function Blocks({ layout }: { layout: CityLayout }) {
  const sidewalk = useMemo(() => sidewalkTexture(), []);
  const grass = useMemo(() => grassTexture(), []);
  const plaza = useMemo(() => plazaTexture(), []);

  return (
    <group>
      {layout.blocks.map((block) => (
        <group key={`${block.bx}-${block.bz}`} position={[block.x, 0, block.z]}>
          <mesh receiveShadow position={[0, 0.11, 0]}>
            <boxGeometry args={[block.size, 0.22, block.size]} />
            <meshStandardMaterial map={sidewalk} color="#b9bcc0" roughness={0.92} />
          </mesh>
          {block.kind === 'PARK' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.23, 0]} receiveShadow>
              <planeGeometry args={[block.size - 6, block.size - 6]} />
              <meshStandardMaterial map={grass} color="#7f9a6c" roughness={1} />
            </mesh>
          )}
          {block.kind === 'PLAZA' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.231, 0]} receiveShadow>
              <planeGeometry args={[block.size - 4, block.size - 4]} />
              <meshStandardMaterial map={plaza} color="#c8c0b0" roughness={0.9} />
            </mesh>
          )}
          {block.kind === 'RUNWAY' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.235, 0]} receiveShadow>
              <planeGeometry args={[block.size - 2, block.size - 2]} />
              <meshStandardMaterial color="#33373c" roughness={0.95} />
            </mesh>
          )}
          {block.kind === 'PARKING' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.235, 0]} receiveShadow>
              <planeGeometry args={[block.size - 2, block.size - 2]} />
              <meshStandardMaterial color="#3a3e44" roughness={0.95} />
            </mesh>
          )}
          {block.kind === 'DOCK' && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.232, 0]} receiveShadow>
              <planeGeometry args={[block.size - 2, block.size - 2]} />
              <meshStandardMaterial color="#4a4d50" roughness={0.95} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function StreetProps({ layout }: { layout: CityLayout }) {
  const night = useRef(0);

  const trees = useMemo(() => layout.props.filter((p) => p.kind === 'TREE'), [layout]);
  const lights = useMemo(() => layout.props.filter((p) => p.kind === 'LIGHT'), [layout]);
  const benches = useMemo(() => layout.props.filter((p) => p.kind === 'BENCH'), [layout]);
  const bins = useMemo(() => layout.props.filter((p) => p.kind === 'BIN'), [layout]);
  const hydrants = useMemo(() => layout.props.filter((p) => p.kind === 'HYDRANT'), [layout]);
  const containers = useMemo(() => layout.props.filter((p) => p.kind === 'CONTAINER'), [layout]);
  const fountains = useMemo(() => layout.props.filter((p) => p.kind === 'FOUNTAIN'), [layout]);
  const cranes = useMemo(() => layout.props.filter((p) => p.kind === 'CRANE'), [layout]);
  const frames = useMemo(() => layout.props.filter((p) => p.kind === 'BUS_STOP'), [layout]);
  const billboards = useMemo(() => layout.props.filter((p) => p.kind === 'BILLBOARD'), [layout]);

  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.28, 3.2, 10), []);
  const canopyGeo = useMemo(() => new THREE.IcosahedronGeometry(1.9, 1), []);
  const canopyInnerGeo = useMemo(() => new THREE.IcosahedronGeometry(1.3, 1), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.09, 0.12, 7, 10), []);
  const lampBaseGeo = useMemo(() => new THREE.CylinderGeometry(0.22, 0.3, 0.5, 12), []);
  const lampArmGeo = useMemo(() => new THREE.BoxGeometry(0.13, 0.13, 1.05), []);
  const benchBackGeo = useMemo(() => new THREE.BoxGeometry(1.8, 0.5, 0.09), []);
  const binLidGeo = useMemo(() => new THREE.CylinderGeometry(0.34, 0.34, 0.08, 16), []);
  const fountainColumnGeo = useMemo(() => new THREE.CylinderGeometry(0.35, 0.62, 1.7, 16), []);
  const fountainBowlGeo = useMemo(() => new THREE.CylinderGeometry(1.45, 1.15, 0.35, 28), []);
  const headGeo = useMemo(() => new THREE.BoxGeometry(0.9, 0.22, 0.42), []);
  const benchGeo = useMemo(() => new THREE.BoxGeometry(1.8, 0.16, 0.6), []);
  const benchLegGeo = useMemo(() => new THREE.BoxGeometry(0.12, 0.42, 0.5), []);
  const binGeo = useMemo(() => new THREE.CylinderGeometry(0.32, 0.28, 0.9, 16), []);
  const hydrantGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.18, 0.75, 12), []);
  const containerGeo = useMemo(() => new THREE.BoxGeometry(2.6, 2.6, 6.2), []);
  const fountainBase = useMemo(() => new THREE.CylinderGeometry(3.4, 3.6, 0.7, 32), []);
  const fountainWater = useMemo(() => new THREE.CylinderGeometry(3, 3, 0.12, 32), []);

  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 1 }), []);
  // White base so the per-instance greens are not multiplied twice.
  const canopyMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), []);
  const poleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3c4248', metalness: 0.5, roughness: 0.6 }), []);
  const lampMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff3d4', emissive: '#ffd79a', emissiveIntensity: 0.25, toneMapped: false }), []);
  const benchMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.9 }), []);
  const binMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2f6b4a', roughness: 0.8 }), []);
  const hydrantMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b93b2f', roughness: 0.6 }), []);
  const containerMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0.3 }), []);
  const concreteMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b6b0a4', roughness: 0.9 }), []);
  const waterMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3f7fa8', roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85 }), []);

  useFrame(() => {
    night.current = envState.night;
    const target = 0.18 + night.current * 3.4;
    if (Math.abs(lampMat.emissiveIntensity - target) > 0.05) lampMat.emissiveIntensity = target;
  });

  return (
    <group>
      <Instances geometry={trunkGeo} material={trunkMat} transforms={trees.map((t) => ({ position: [t.x, 1.85 * t.scale + 0.2, t.z], rotation: [0, t.rotationY, 0], scale: [t.scale, t.scale, t.scale] }))} castShadow />
      <Instances
        geometry={canopyGeo}
        material={canopyMat}
        transforms={trees.map((t) => ({
          position: [t.x, 4.1 * t.scale + 0.2, t.z],
          rotation: [0, t.rotationY, 0],
          scale: [t.scale * (0.9 + (t.x % 3) * 0.05), t.scale, t.scale * (0.9 + (t.z % 3) * 0.05)],
          color: (Math.abs(t.x + t.z) % 2 === 0) ? '#4a7a3d' : '#3f6f37',
        }))}
        castShadow
      />
      <Instances geometry={poleGeo} material={poleMat} transforms={lights.map((l) => ({ position: [l.x, 3.5, l.z], rotation: [0, l.rotationY, 0] }))} castShadow />
      <Instances
        geometry={headGeo}
        material={lampMat}
        transforms={lights.map((l) => ({ position: [l.x + Math.cos(l.rotationY) * 0.5, 7.05, l.z + Math.sin(l.rotationY) * 0.5], rotation: [0, l.rotationY, 0] }))}
      />
      <Instances geometry={benchGeo} material={benchMat} transforms={benches.map((b) => ({ position: [b.x, 0.72, b.z], rotation: [0, b.rotationY, 0] }))} castShadow />
      <Instances geometry={benchLegGeo} material={poleMat} transforms={benches.flatMap((b) => [
        { position: [b.x + Math.cos(b.rotationY) * 0.7, 0.5, b.z + Math.sin(b.rotationY) * 0.7], rotation: [0, b.rotationY, 0] as [number, number, number] },
        { position: [b.x - Math.cos(b.rotationY) * 0.7, 0.5, b.z - Math.sin(b.rotationY) * 0.7], rotation: [0, b.rotationY, 0] as [number, number, number] },
      ])} />
      <Instances geometry={binGeo} material={binMat} transforms={bins.map((b) => ({ position: [b.x, 0.68, b.z] }))} castShadow />
      <Instances geometry={hydrantGeo} material={hydrantMat} transforms={hydrants.map((h) => ({ position: [h.x, 0.58, h.z] }))} castShadow />
      <Instances
        geometry={containerGeo}
        material={containerMat}
        transforms={containers.map((c) => ({
          position: [c.x, c.scale > 1.5 ? 4.4 : 1.5, c.z],
          rotation: [0, c.rotationY, 0],
          scale: [1, c.scale > 1.5 ? 1.9 : 1, 1],
          color: ['#b8482f', '#2f6b8b', '#3f7a52', '#a8842c'][Math.abs(Math.round(c.x + c.z)) % 4],
        }))}
        castShadow
      />
      <Instances geometry={fountainBase} material={concreteMat} transforms={fountains.map((f) => ({ position: [f.x, 0.55, f.z], scale: [f.scale, 1, f.scale] }))} castShadow />
      <Instances geometry={fountainWater} material={waterMat} transforms={fountains.map((f) => ({ position: [f.x, 0.94, f.z], scale: [f.scale, 1, f.scale] }))} />
      <Instances geometry={fountainColumnGeo} material={concreteMat} transforms={fountains.map((f) => ({ position: [f.x, 1.6, f.z], scale: [f.scale, f.scale, f.scale] }))} castShadow />
      <Instances geometry={fountainBowlGeo} material={concreteMat} transforms={fountains.map((f) => ({ position: [f.x, 2.55, f.z], scale: [f.scale, 1, f.scale] }))} castShadow />

      {/* layered foliage: a second, lighter crown breaks up the single-blob silhouette */}
      <Instances
        geometry={canopyInnerGeo}
        material={canopyMat}
        transforms={trees.map((t) => ({
          position: [t.x + 0.55, 4.8 * t.scale + 0.2, t.z - 0.4],
          rotation: [0, t.rotationY + 1.1, 0],
          scale: [t.scale * 0.85, t.scale * 0.95, t.scale * 0.85],
          color: (Math.abs(t.x + t.z) % 2 === 0) ? '#5d8f45' : '#57853f',
        }))}
        castShadow
      />

      {/* lamp bases/arms and bench backrests turn the props into furniture rather than blocks */}
      <Instances geometry={lampBaseGeo} material={poleMat} transforms={lights.map((l) => ({ position: [l.x, 0.42, l.z] }))} castShadow />
      <Instances
        geometry={lampArmGeo}
        material={poleMat}
        transforms={lights.map((l) => ({ position: [l.x + Math.cos(l.rotationY) * 0.5, 7.0, l.z + Math.sin(l.rotationY) * 0.5], rotation: [0, l.rotationY, 0] }))}
      />
      <Instances
        geometry={benchBackGeo}
        material={benchMat}
        transforms={benches.map((b) => ({
          position: [b.x - Math.sin(b.rotationY) * 0.26, 1.02, b.z - Math.cos(b.rotationY) * 0.26],
          rotation: [0, b.rotationY, 0],
        }))}
        castShadow
      />
      <Instances geometry={binLidGeo} material={poleMat} transforms={bins.map((b) => ({ position: [b.x, 1.15, b.z] }))} />

      {cranes.map((c, i) => (
        <group key={`crane-${i}`} position={[c.x, 0, c.z]} rotation={[0, c.rotationY, 0]}>
          <mesh position={[0, 13, 0]} castShadow>
            <boxGeometry args={[1.4, 26, 1.4]} />
            <meshStandardMaterial color="#d8a531" metalness={0.4} roughness={0.6} />
          </mesh>
          <mesh position={[7, 25, 0]} castShadow>
            <boxGeometry args={[20, 1, 1.2]} />
            <meshStandardMaterial color="#d8a531" metalness={0.4} roughness={0.6} />
          </mesh>
        </group>
      ))}

      {frames.map((f, i) => (
        <group key={`bus-${i}`} position={[f.x, 0, f.z]} rotation={[0, f.rotationY, 0]}>
          <mesh position={[0, 1.4, 0]} castShadow>
            <boxGeometry args={[0.16, 2.8, 4]} />
            <meshStandardMaterial color="#39434d" metalness={0.5} roughness={0.5} />
          </mesh>
          <mesh position={[0, 2.9, 0]}>
            <boxGeometry args={[2.4, 0.14, 4.4]} />
            <meshStandardMaterial color="#1f2a35" />
          </mesh>
        </group>
      ))}

      {billboards.map((b, i) => (
        <group key={`bb-${i}`} position={[b.x, 0, b.z]} rotation={[0, b.rotationY, 0]}>
          <mesh position={[0, 3, 0]} castShadow>
            <boxGeometry args={[0.3, 6, 0.3]} />
            <meshStandardMaterial color="#555d66" />
          </mesh>
          <mesh position={[0, 7.2, 0]}>
            <boxGeometry args={[6.4, 3.2, 0.2]} />
            <meshStandardMaterial color="#0d1520" emissive="#2aa8f2" emissiveIntensity={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * POI labels are billboard sprites, not drei <Html>: each HTML label re-wrote DOM transforms
 * every frame, which dominated the frame time in the city centre.
 */
function PoiMarkers({ layout }: { layout: CityLayout }) {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const labels = useMemo(() => {
    const map = new Map<string, THREE.Texture>();
    for (const poi of layout.pois) map.set(poi.id, poiLabelTexture(poi.name));
    return map;
  }, [layout]);

  useFrame(() => {
    layout.pois.forEach((poi, index) => {
      const group = refs.current[index];
      if (!group) return;
      const distance = Math.hypot(localPlayer.position.x - poi.x, localPlayer.position.z - poi.z);
      group.visible = distance < 95;
    });
  });

  return (
    <group>
      {layout.pois.map((poi, index) => (
        <group key={poi.id} position={[poi.x, 0, poi.z]} ref={(el) => { refs.current[index] = el; }}>
          <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.5, 1.9, 32]} />
            <meshBasicMaterial color="#5cc8ff" transparent opacity={0.55} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          <sprite position={[0, 3.6, 0]} scale={[4.6, 1.15, 1]}>
            <spriteMaterial map={labels.get(poi.id)} transparent depthWrite={false} toneMapped={false} />
          </sprite>
        </group>
      ))}
    </group>
  );
}

export function City() {
  const layout = useMemo(() => getCityLayout(), []);
  const buildingRefs = useRef<Array<THREE.Group | null>>([]);

  // Fog already hides the far skyline; skipping those draw calls keeps the near blocks smooth.
  useFrame(() => {
    layout.buildings.forEach((building, index) => {
      const group = buildingRefs.current[index];
      if (!group) return;
      const distance = Math.hypot(localPlayer.position.x - building.x, localPlayer.position.z - building.z);
      group.visible = distance < 340;
    });
  });

  return (
    <group>
      <Ground layout={layout} />
      <Blocks layout={layout} />
      <Roads layout={layout} />
      {layout.buildings.map((building, index) => (
        <group
          key={building.id}
          ref={(el) => {
            buildingRefs.current[index] = el;
          }}
        >
          <Building building={building} />
        </group>
      ))}
      <StreetProps layout={layout} />
      <PoiMarkers layout={layout} />
    </group>
  );
}
