import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RUN_SPEED, WALK_SPEED, getCityLayout } from '@city/shared';
import { localPlayer, movementInput, isDown, lerpAngle } from '../state';
import { clampToRoom, resolveMove } from '../physics/collision';
import { useGame } from '../../stores/gameStore';
import { useAuth } from '../../stores/authStore';
import { realtime } from '../../services/realtime';
import { CharacterMesh } from './CharacterMesh';
import { audio } from '../audio/audio';

const GRAVITY = 19;
const JUMP_SPEED = 6.6;

export function PlayerController() {
  const group = useRef<THREE.Group>(null);
  const interiorKey = useGame((s) => s.interior);
  const drivingId = useGame((s) => s.drivingVehicleId);
  const appearance = useAuth((s) => s.character?.appearance);
  const name = useAuth((s) => s.character?.name);
  const layout = useMemo(() => getCityLayout(), []);

  const networkAcc = useRef(0);
  const footstepAcc = useRef(0);
  const verticalVelocity = useRef(0);

  const interiorDef = useMemo(() => (interiorKey ? layout.interiors.find((i) => i.key === interiorKey) ?? null : null), [interiorKey, layout]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    if (drivingId) {
      if (group.current) group.current.visible = false;
      localPlayer.animation = 'idle';
      return;
    }
    if (group.current) group.current.visible = true;

    const move = movementInput();
    const running = isDown('ShiftLeft', 'ShiftRight') && move.magnitude > 0;
    const maxSpeed = running ? RUN_SPEED : WALK_SPEED;
    const targetVx = move.x * maxSpeed;
    const targetVz = move.z * maxSpeed;

    const blend = 1 - Math.exp(-12 * dt);
    localPlayer.velocity.x += (targetVx - localPlayer.velocity.x) * blend;
    localPlayer.velocity.z += (targetVz - localPlayer.velocity.z) * blend;

    if (interiorDef) {
      const halfW = interiorDef.size.width / 2 - 0.7;
      const halfD = interiorDef.size.depth / 2 - 0.7;
      const clamped = clampToRoom(
        localPlayer.position.x + localPlayer.velocity.x * dt,
        localPlayer.position.z + localPlayer.velocity.z * dt,
        halfW,
        halfD,
      );
      localPlayer.position.x = clamped.x;
      localPlayer.position.z = clamped.z;
      localPlayer.position.y = interiorDef.origin.y;
      localPlayer.onGround = true;
      verticalVelocity.current = 0;
    } else {
      if (isDown('Space') && localPlayer.onGround) {
        verticalVelocity.current = JUMP_SPEED;
        localPlayer.onGround = false;
      }
      verticalVelocity.current -= GRAVITY * dt;
      const next = resolveMove(
        localPlayer.position.x + localPlayer.velocity.x * dt,
        localPlayer.position.z + localPlayer.velocity.z * dt,
        localPlayer.position.x,
        localPlayer.position.z,
      );
      localPlayer.position.x = next.x;
      localPlayer.position.z = next.z;
      localPlayer.position.y += verticalVelocity.current * dt;
      if (localPlayer.position.y <= 0) {
        localPlayer.position.y = 0;
        verticalVelocity.current = 0;
        localPlayer.onGround = true;
      }
    }

    const horizontalSpeed = Math.hypot(localPlayer.velocity.x, localPlayer.velocity.z);
    localPlayer.speed = horizontalSpeed;
    localPlayer.animation = !localPlayer.onGround ? 'jump' : horizontalSpeed > 0.6 ? (running ? 'run' : 'walk') : 'idle';
    if (horizontalSpeed > 0.4) {
      const facing = Math.atan2(localPlayer.velocity.x, localPlayer.velocity.z);
      localPlayer.rotationY = lerpAngle(localPlayer.rotationY, facing, dt * 12);
    }

    if (group.current) {
      group.current.position.copy(localPlayer.position);
      group.current.rotation.y = localPlayer.rotationY;
    }

    footstepAcc.current += dt;
    if (localPlayer.animation === 'walk' || localPlayer.animation === 'run') {
      const interval = localPlayer.animation === 'run' ? 0.28 : 0.46;
      if (footstepAcc.current > interval) {
        footstepAcc.current = 0;
        audio.footstep(localPlayer.animation === 'run');
      }
    }

    if (!interiorDef) {
      networkAcc.current += dt;
      if (networkAcc.current >= 0.066) {
        networkAcc.current = 0;
        realtime.sendMove(
          localPlayer.position.x,
          localPlayer.position.y,
          localPlayer.position.z,
          localPlayer.rotationY,
          localPlayer.animation,
          null,
        );
      }
    }
  });

  return (
    <group ref={group}>
      <CharacterMesh
        appearance={appearance}
        animation={localPlayer.animation}
        name={name}
        speed={localPlayer.speed}
      />
    </group>
  );
}
