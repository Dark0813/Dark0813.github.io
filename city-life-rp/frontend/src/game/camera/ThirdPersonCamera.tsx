import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cameraControl, localPlayer } from '../state';

/** Smoothed third-person orbit camera with shoulder offset. */
export function ThirdPersonCamera() {
  const { camera } = useThree();
  const target = useRef(new THREE.Vector3(localPlayer.position.x, localPlayer.position.y + 1.55, localPlayer.position.z));
  const current = useRef(new THREE.Vector3(localPlayer.position.x, localPlayer.position.y + 3, localPlayer.position.z + 8));

  useFrame((_, delta) => {
    const dt = Math.min(delta * 8, 1);
    target.current.lerp(new THREE.Vector3(localPlayer.position.x, localPlayer.position.y + 1.55, localPlayer.position.z), dt);

    const distance = cameraControl.distance;
    const horizontal = Math.cos(cameraControl.pitch) * distance;
    const vertical = Math.sin(cameraControl.pitch) * distance;
    const offsetX = Math.sin(cameraControl.yaw) * horizontal;
    const offsetZ = Math.cos(cameraControl.yaw) * horizontal;

    const desired = new THREE.Vector3(target.current.x + offsetX, Math.max(0.8, target.current.y + vertical), target.current.z + offsetZ);
    const limit = 24;
    desired.set(
      Math.max(target.current.x - limit, Math.min(target.current.x + limit, desired.x)),
      Math.min(target.current.y + 18, desired.y),
      Math.max(target.current.z - limit, Math.min(target.current.z + limit, desired.z)),
    );

    current.current.lerp(desired, Math.min(1, dt * 1.6));
    camera.position.copy(current.current);
    camera.lookAt(target.current);
  });

  return null;
}
