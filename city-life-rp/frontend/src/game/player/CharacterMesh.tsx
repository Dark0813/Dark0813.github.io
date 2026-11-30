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

/** Segment budget per detail level: the local player gets a smoother mesh. */
const SEG = {
  high: { head: [26, 20], limb: [6, 14], joint: [14, 12], shoe: 3 },
  low: { head: [14, 12], limb: [4, 8], joint: [10, 8], shoe: 2 },
} as const;

/**
 * Primitive-based character rig with procedural limb animation.
 * It is intentionally asset-free so the game runs without licensed GLTF packs;
 * `docs/ASSETS.md` documents the swap-in point for a real skinned model.
 */
export function CharacterMesh({ appearance, animation, speed = 0, name, role, sitting, detailed = true }: CharacterMeshProps) {
  const look = appearance ?? (DEFAULT_APPEARANCE as Appearance);
  const scale = BUILD_SCALE[look.build] ?? 1;
  const seg = detailed ? SEG.high : SEG.low;
  const shoeSegments = seg.shoe;

  const leftArm = useRef<THREE.Group>(null);
  const rightArm = useRef<THREE.Group>(null);
  const leftLeg = useRef<THREE.Group>(null);
  const rightLeg = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const phase = useRef(0);

  const nameTexture = useMemo(() => (name ? nameTagTexture(name, role) : null), [name, role]);

  // Rounded geometries are not part of the R3F JSX catalog, so they are built once here.
  const torsoGeometry = useMemo(() => new RoundedBoxGeometry(0.52, 0.64, 0.3, 4, 0.085), []);
  const hipsGeometry = useMemo(() => new RoundedBoxGeometry(0.4, 0.2, 0.27, 3, 0.07), []);
  const shoeGeometry = useMemo(() => new RoundedBoxGeometry(0.17, 0.11, 0.31, shoeSegments, 0.035), []);
  const soleGeometry = useMemo(() => new RoundedBoxGeometry(0.18, 0.035, 0.32, 2, 0.015), []);
  const handGeometry = useMemo(() => new RoundedBoxGeometry(0.085, 0.12, 0.07, 2, 0.03), []);
  const chestGeometry = useMemo(() => new RoundedBoxGeometry(0.46, 0.3, 0.3, 3, 0.07), []);

  const skin = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.6, metalness: 0.02 }),
    [look.skin],
  );
  const shirt = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.shirt, roughness: 0.7, metalness: 0.04 }),
    [look.shirt],
  );
  const shirtDark = useMemo(
    () => new THREE.MeshStandardMaterial({ color: new THREE.Color(look.shirt).multiplyScalar(0.62), roughness: 0.78 }),
    [look.shirt],
  );
  const pants = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.pants, roughness: 0.85 }),
    [look.pants],
  );
  const pantsDark = useMemo(
    () => new THREE.MeshStandardMaterial({ color: new THREE.Color(look.pants).multiplyScalar(0.72), roughness: 0.9 }),
    [look.pants],
  );
  const shoes = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.shoes, roughness: 0.5, metalness: 0.18 }),
    [look.shoes],
  );
  const hair = useMemo(
    () => new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.92 }),
    [look.hair],
  );
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: '#141a22', roughness: 0.65 }), []);
  const eyeWhite = useMemo(() => new THREE.MeshStandardMaterial({ color: '#eef3f8', roughness: 0.35 }), []);
  const eyeIris = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.3, metalness: 0.1 }),
    [],
  );
  const buckle = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#b9a25a', roughness: 0.35, metalness: 0.85 }),
    [],
  );

  useFrame((state, delta) => {
    const moving = animation === 'walk' || animation === 'run';
    const rate = animation === 'run' ? 11.5 : 6.4;
    phase.current += delta * (moving ? rate : 2.2);
    const swing = moving ? Math.sin(phase.current) * (animation === 'run' ? 0.95 : 0.55) : Math.sin(phase.current * 0.6) * 0.05;

    if (leftLeg.current) leftLeg.current.rotation.x = swing;
    if (rightLeg.current) rightLeg.current.rotation.x = -swing;
    if (leftArm.current) leftArm.current.rotation.x = -swing * 0.85;
    if (rightArm.current) rightArm.current.rotation.x = swing * 0.85;
    if (body.current) {
      // Breathing keeps the idle pose alive instead of a frozen mannequin.
      const breathe = moving ? 0 : Math.sin(state.clock.elapsedTime * 1.7) * 0.012;
      const bob = moving ? Math.abs(Math.sin(phase.current)) * 0.045 : 0;
      body.current.position.y = 0.9 + bob + breathe;
      body.current.rotation.z = moving ? Math.sin(phase.current) * 0.03 : 0;
      body.current.rotation.y = moving ? Math.sin(phase.current) * 0.04 : 0;
    }
    if (head.current && !moving) {
      head.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.45) * 0.12;
    }
    void speed;
  });

  const legY = sitting ? 0.55 : 0.9;

  return (
    <group scale={[scale, scale, scale]}>
      <group ref={body} position={[0, 0.9, 0]}>
        {/* hips + torso: two volumes read as a waist instead of a single box */}
        <mesh castShadow position={[0, -0.02, 0]} geometry={hipsGeometry} material={pants} />
        <mesh castShadow position={[0, 0.3, 0]} geometry={torsoGeometry} material={shirt} />
        {/* chest plate and side seams give the shirt some tailoring */}
        {detailed && (
          <>
            <mesh position={[0, 0.38, 0.005]} geometry={chestGeometry} material={shirtDark} />
            <mesh position={[0, 0.28, 0.158]} material={shirtDark}>
              <boxGeometry args={[0.018, 0.5, 0.006]} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 0.155, 0.1, 0.156]} material={shirtDark}>
                <boxGeometry args={[0.12, 0.012, 0.01]} />
              </mesh>
            ))}
            {/* collar flaps */}
            {[-1, 1].map((side) => (
              <mesh
                key={side}
                castShadow
                position={[side * 0.075, 0.585, 0.148]}
                rotation={[0.22, side * 0.34, side * 0.26]}
                material={shirtDark}
              >
                <boxGeometry args={[0.12, 0.1, 0.02]} />
              </mesh>
            ))}
          </>
        )}
        {/* collar + neck */}
        <mesh position={[0, 0.62, 0]} material={detailed ? shirtDark : dark}>
          <cylinderGeometry args={[0.155, 0.175, 0.07, 14]} />
        </mesh>
        <mesh castShadow position={[0, 0.7, 0]} material={skin}>
          <cylinderGeometry args={[0.072, 0.083, 0.1, 12]} />
        </mesh>

        {/* head */}
        <group ref={head} position={[0, 0.82, 0]}>
          <mesh castShadow material={skin}>
            <sphereGeometry args={[0.168, seg.head[0], seg.head[1]]} />
          </mesh>
          {/* jaw: a slightly narrower sphere low on the skull gives a chin */}
          {detailed && (
            <mesh castShadow position={[0, -0.055, 0.012]} scale={[0.92, 0.78, 0.95]} material={skin}>
              <sphereGeometry args={[0.152, 18, 14]} />
            </mesh>
          )}
          {detailed && (
            <>
              {/* ears */}
              {[-1, 1].map((side) => (
                <mesh key={side} castShadow position={[side * 0.163, -0.005, 0]} scale={[0.55, 1, 0.8]} material={skin}>
                  <sphereGeometry args={[0.042, 12, 10]} />
                </mesh>
              ))}
              {/* eyes */}
              {[-1, 1].map((side) => (
                <group key={side} position={[side * 0.062, 0.022, 0.145]}>
                  <mesh material={eyeWhite}>
                    <sphereGeometry args={[0.032, 14, 12]} />
                  </mesh>
                  <mesh position={[0, 0, 0.02]} material={eyeIris}>
                    <sphereGeometry args={[0.016, 12, 10]} />
                  </mesh>
                  <mesh position={[0.006, 0.006, 0.031]} material={eyeWhite}>
                    <sphereGeometry args={[0.005, 8, 6]} />
                  </mesh>
                </group>
              ))}
              {/* brows */}
              {[-1, 1].map((side) => (
                <mesh key={side} position={[side * 0.062, 0.066, 0.15]} rotation={[0, 0, side * -0.09]} material={hair}>
                  <boxGeometry args={[0.058, 0.012, 0.014]} />
                </mesh>
              ))}
              {/* nose + mouth */}
              <mesh castShadow position={[0, -0.012, 0.163]} scale={[1, 0.85, 0.75]} material={skin}>
                <sphereGeometry args={[0.022, 12, 10]} />
              </mesh>
              <mesh position={[0, -0.062, 0.155]} material={dark}>
                <boxGeometry args={[0.05, 0.009, 0.012]} />
              </mesh>
            </>
          )}

          {/* hair / hat */}
          {look.hat === 'cap' ? (
            <group position={[0, 0.118, 0.02]}>
              <mesh castShadow material={dark}>
                <cylinderGeometry args={[0.175, 0.185, 0.09, 20]} />
              </mesh>
              <mesh castShadow position={[0, -0.032, 0.13]} material={dark}>
                <boxGeometry args={[0.2, 0.022, 0.155]} />
              </mesh>
              <mesh position={[0, 0.048, 0]} material={dark}>
                <sphereGeometry args={[0.026, 10, 8]} />
              </mesh>
            </group>
          ) : look.hat === 'beanie' ? (
            <>
              <mesh castShadow position={[0, 0.128, 0]} material={hair}>
                <sphereGeometry args={[0.182, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
              </mesh>
              <mesh position={[0, 0.082, 0]} material={hair}>
                <cylinderGeometry args={[0.181, 0.181, 0.055, 22]} />
              </mesh>
            </>
          ) : (
            <>
              <mesh castShadow position={[0, 0.11, -0.012]} material={hair}>
                <sphereGeometry args={[0.176, seg.head[0], seg.head[1], 0, Math.PI * 2, 0, Math.PI / 2]} />
              </mesh>
              {/* back of the hair, so the head is not bald from behind */}
              <mesh castShadow position={[0, 0.02, -0.07]} material={hair}>
                <sphereGeometry args={[0.16, 16, 12, 0, Math.PI, 0, Math.PI * 0.62]} />
              </mesh>
              {detailed && (
                <>
                  {/* fringe */}
                  <mesh position={[0, 0.082, 0.145]} rotation={[0.16, 0, 0]} material={hair}>
                    <boxGeometry args={[0.19, 0.055, 0.06]} />
                  </mesh>
                  {[-1, 1].map((side) => (
                    <mesh key={side} position={[side * 0.135, 0.045, 0.09]} rotation={[0, side * 0.35, 0]} material={hair}>
                      <boxGeometry args={[0.055, 0.1, 0.075]} />
                    </mesh>
                  ))}
                </>
              )}
            </>
          )}
        </group>

        {/* arms */}
        <group ref={leftArm} position={[-0.32, 0.5, 0]}>
          <mesh castShadow position={[0, -0.26, 0]} material={shirt}>
            <capsuleGeometry args={[0.075, 0.42, seg.limb[0], seg.limb[1]]} />
          </mesh>
          {detailed && (
            <>
              <mesh position={[0, -0.47, 0]} material={shirtDark}>
                <cylinderGeometry args={[0.077, 0.073, 0.05, 12]} />
              </mesh>
              <mesh castShadow position={[0, -0.535, 0.005]} geometry={handGeometry} material={skin} />
            </>
          )}
        </group>
        <group ref={rightArm} position={[0.32, 0.5, 0]}>
          <mesh castShadow position={[0, -0.26, 0]} material={shirt}>
            <capsuleGeometry args={[0.075, 0.42, seg.limb[0], seg.limb[1]]} />
          </mesh>
          {detailed && (
            <>
              <mesh position={[0, -0.47, 0]} material={shirtDark}>
                <cylinderGeometry args={[0.077, 0.073, 0.05, 12]} />
              </mesh>
              <mesh castShadow position={[0, -0.535, 0.005]} geometry={handGeometry} material={skin} />
            </>
          )}
        </group>

        {/* belt */}
        <mesh position={[0, -0.11, 0]} material={dark}>
          <cylinderGeometry args={[0.205, 0.205, 0.055, 16]} />
        </mesh>
        {detailed && (
          <mesh position={[0, -0.11, 0.155]} material={buckle}>
            <boxGeometry args={[0.055, 0.04, 0.02]} />
          </mesh>
        )}
      </group>

      {/* legs */}
      <group ref={leftLeg} position={[-0.115, legY, 0]}>
        <mesh castShadow position={[0, -0.22, 0]} material={pants}>
          <capsuleGeometry args={[0.098, 0.3, seg.limb[0], seg.limb[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.42, 0]} material={pants}>
          <sphereGeometry args={[0.092, seg.joint[0], seg.joint[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.58, 0]} material={pantsDark}>
          <capsuleGeometry args={[0.083, 0.26, seg.limb[0], seg.limb[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.755, 0.05]} geometry={shoeGeometry} material={shoes} />
        {detailed && <mesh position={[0, -0.815, 0.05]} geometry={soleGeometry} material={dark} />}
      </group>
      <group ref={rightLeg} position={[0.115, legY, 0]}>
        <mesh castShadow position={[0, -0.22, 0]} material={pants}>
          <capsuleGeometry args={[0.098, 0.3, seg.limb[0], seg.limb[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.42, 0]} material={pants}>
          <sphereGeometry args={[0.092, seg.joint[0], seg.joint[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.58, 0]} material={pantsDark}>
          <capsuleGeometry args={[0.083, 0.26, seg.limb[0], seg.limb[1]]} />
        </mesh>
        <mesh castShadow position={[0, -0.755, 0.05]} geometry={shoeGeometry} material={shoes} />
        {detailed && <mesh position={[0, -0.815, 0.05]} geometry={soleGeometry} material={dark} />}
      </group>

      {nameTexture && (
        <sprite position={[0, 2.15, 0]} scale={[1.6, 0.4, 1]}>
          <spriteMaterial map={nameTexture} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  );
}
