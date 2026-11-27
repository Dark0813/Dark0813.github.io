import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Appearance, PlayerNetState } from '@city/shared';
import { DEFAULT_APPEARANCE } from '@city/shared';
import { nameTagTexture } from '../world/textures';

interface CharacterMeshProps {
  appearance?: Appearance;
  animation: PlayerNetState['animation'];
  speed?: number;
  name?: string;
  role?: string;
  sitting?: boolean;
  /** false for distant remote players: fewer parts, same silhouette. */
  detailed?: boolean;
}

const BUILD_SCALE: Record<string, number> = { slim: 0.9, average: 1, broad: 1.12 };

/**
 * Primitive-based character rig with procedural limb animation.
 * It is intentionally asset-free so the game runs without licensed GLTF packs;
 * `docs/ASSETS.md` documents the swap-in point for a real skinned model.
 */
export function CharacterMesh({ appearance, animation, speed = 0, name, role, sitting, detailed = true }: CharacterMeshProps) {
  const look = appearance ?? (DEFAULT_APPEARANCE as Appearance);
  const scale = BUILD_SCALE[look.build] ?? 1;

  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const phase = useRef(0);

  const nameTexture = useMemo(() => (name ? nameTagTexture(name, role) : null), [name, role]);
  // Rounded geometries are not part of the R3F JSX catalog, so they are built once here.
  const torsoGeometry = useMemo(() => new RoundedBoxGeometry(0.52, 0.64, 0.3, 3, 0.09), []);
  const shoeGeometry = useMemo(() => new RoundedBoxGeometry(0.17, 0.11, 0.29, 2, 0.035), []);

  const skin = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.62, metalness: 0.02 }),
    [look.skin],
  );
  const shirt = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.shirt, roughness: 0.72, metalness: 0.04 }),
    [look.shirt],
  );
  const pants = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.pants, roughness: 0.85 }),
    [look.pants],
  );
  const shoes = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.shoes, roughness: 0.55, metalness: 0.15 }),
    [look.shoes],
  );
  const hair = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.95 }),
    [look.hair],
  );
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#141a22', roughness: 0.7 }), []);

  useFrame((_, delta) => {
    const moving = animation === 'walk' || animation === 'run';
    const rate = animation === 'run' ? 11.5 : 6.4;
    phase.current += delta * (moving ? rate : 2.2);
    const swing = moving ? Math.sin(phase.current) * (animation === 'run' ? 0.95 : 0.55) : Math.sin(phase.current * 0.6) * 0.05;

    if (leftLeg.current) leftLeg.current.rotation.x = swing;
    if (rightLeg.current) rightLeg.current.rotation.x = -swing;
    if (leftArm.current) leftArm.current.rotation.x = -swing * 0.85;
    if (rightArm.current) rightArm.current.rotation.x = swing * 0.85;
    if (body.current) {
      const bob = moving ? Math.abs(Math.sin(phase.current)) * 0.045 : 0;
      body.current.position.y = 0.9 + bob;
      body.current.rotation.z = moving ? Math.sin(phase.current) * 0.03 : 0;
    }
    void speed;
  });

  const legY = sitting ? 0.55 : 0.9;

  return (
    <group scale={[scale, scale, scale]}>
      <group ref={body} position={[0, 0.9, 0]}>
        {/* torso with a slight taper: rounded box reads far better than a cube */}
        <mesh castShadow position={[0, 0.3, 0]} geometry={torsoGeometry} material={shirt} />
        {/* collar */}
        <mesh position={[0, 0.62, 0]} material={dark}>
          <cylinderGeometry args={[0.155, 0.175, 0.07, 12]} />
        </mesh>
        {/* neck */}
        <mesh castShadow position={[0, 0.7, 0]} material={skin}>
          <cylinderGeometry args={[0.075, 0.085, 0.1, 10]} />
        </mesh>
        {/* head */}
        <mesh castShadow position={[0, 0.82, 0]} material={skin}>
          <sphereGeometry args={[0.168, 20, 18]} />
        </mesh>
        {/* hair / hat */}
        {look.hat === 'cap' ? (
          <group position={[0, 0.94, 0.02]}>
            <mesh castShadow material={dark}>
              <cylinderGeometry args={[0.175, 0.185, 0.09, 18]} />
            </mesh>
            <mesh position={[0, -0.02, 0.12]} material={dark}>
              <boxGeometry args={[0.2, 0.03, 0.16]} />
            </mesh>
          </group>
        ) : look.hat === 'beanie' ? (
          <>
            <mesh castShadow position={[0, 0.95, 0]} material={hair}>
              <sphereGeometry args={[0.182, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            <mesh position={[0, 0.9, 0]} material={hair}>
              <cylinderGeometry args={[0.178, 0.178, 0.05, 18]} />
            </mesh>
          </>
        ) : (
          <>
            <mesh castShadow position={[0, 0.93, -0.012]} material={hair}>
              <sphereGeometry args={[0.176, 18, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            {/* back of the hair, so the head is not bald from behind */}
            <mesh castShadow position={[0, 0.84, -0.07]} material={hair}>
              <sphereGeometry args={[0.16, 16, 12, 0, Math.PI, 0, Math.PI * 0.62]} />
            </mesh>
          </>
        )}

        {/* arms */}
        <group ref={leftArm} position={[-0.32, 0.5, 0]}>
          <mesh castShadow position={[0, -0.26, 0]} material={shirt}>
            <capsuleGeometry args={[0.072, 0.44, 4, 10]} />
          </mesh>
          {detailed && (
            <mesh castShadow position={[0, -0.5, 0]} material={skin}>
              <sphereGeometry args={[0.075, 12, 10]} />
            </mesh>
          )}
        </group>
        <group ref={rightArm} position={[0.32, 0.5, 0]}>
          <mesh castShadow position={[0, -0.26, 0]} material={shirt}>
            <capsuleGeometry args={[0.072, 0.44, 4, 10]} />
          </mesh>
          {detailed && (
            <mesh castShadow position={[0, -0.5, 0]} material={skin}>
              <sphereGeometry args={[0.075, 12, 10]} />
            </mesh>
          )}
        </group>
        {/* belt */}
        <mesh position={[0, 0.02, 0]} material={dark}>
          <cylinderGeometry args={[0.255, 0.255, 0.06, 14]} />
        </mesh>
      </group>

      {/* legs */}
      <group ref={leftLeg} position={[-0.14, legY, 0]}>
        <mesh castShadow position={[0, -0.4, 0]} material={pants}>
          <capsuleGeometry args={[0.095, 0.56, 4, 10]} />
        </mesh>
        <mesh castShadow position={[0, -0.78, 0.05]} geometry={shoeGeometry} material={shoes} />
      </group>
      <group ref={rightLeg} position={[0.14, legY, 0]}>
        <mesh castShadow position={[0, -0.4, 0]} material={pants}>
          <capsuleGeometry args={[0.095, 0.56, 4, 10]} />
        </mesh>
        <mesh castShadow position={[0, -0.78, 0.05]} geometry={shoeGeometry} material={shoes} />
      </group>

      {nameTexture && (
        <sprite position={[0, 2.15, 0]} scale={[1.6, 0.4, 1]}>
          <spriteMaterial map={nameTexture} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  );
}
