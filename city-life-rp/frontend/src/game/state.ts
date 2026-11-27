import * as THREE from 'three';
import type { PlayerNetState } from '@city/shared';

/** Mutable per-frame player state shared by the controller, camera and HUD. */
export const localPlayer = {
  position: new THREE.Vector3(0, 0, 0),
  velocity: new THREE.Vector3(),
  rotationY: 0,
  speed: 0,
  animation: 'idle' as PlayerNetState['animation'],
  vehicleId: null as string | null,
  onGround: true,
  height: 1.8,
};

export const cameraControl = {
  yaw: 0,
  pitch: 0.28,
  distance: 7.5,
  locked: false,
  sensitivity: 0.0024,
};

export const keyState = new Set<string>();

export function isDown(...codes: string[]) {
  return codes.some((c) => keyState.has(c));
}

export function bindKeyboard(onKey?: (event: KeyboardEvent) => void) {
  const down = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    keyState.add(event.code);
    onKey?.(event);
  };
  const up = (event: KeyboardEvent) => keyState.delete(event.code);
  const blur = () => keyState.clear();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
    keyState.clear();
  };
}

/** Camera-relative input vector on the XZ plane. */
export function movementInput(): { x: number; z: number; magnitude: number } {
  const forward = (isDown('KeyW', 'ArrowUp') ? 1 : 0) - (isDown('KeyS', 'ArrowDown') ? 1 : 0);
  const strafe = (isDown('KeyD', 'ArrowRight') ? 1 : 0) - (isDown('KeyA', 'ArrowLeft') ? 1 : 0);
  const sin = Math.sin(cameraControl.yaw);
  const cos = Math.cos(cameraControl.yaw);
  // forward is -Z in camera space
  const x = -sin * forward + cos * strafe;
  const z = -cos * forward - sin * strafe;
  const magnitude = Math.hypot(x, z);
  if (magnitude < 0.001) return { x: 0, z: 0, magnitude: 0 };
  return { x: x / magnitude, z: z / magnitude, magnitude: 1 };
}

export function lerpAngle(current: number, target: number, t: number) {
  let delta = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * Math.min(1, t);
}
