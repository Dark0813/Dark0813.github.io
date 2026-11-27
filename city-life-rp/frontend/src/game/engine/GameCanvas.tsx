import { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettings } from '../../stores/settingsStore';
import { useGame } from '../../stores/gameStore';
import { City } from '../world/City';
import { Traffic } from '../world/Traffic';
import { EnvironmentScene } from './EnvironmentScene';
import { Effects } from './Effects';
import { PlayerController } from '../player/PlayerController';
import { RemotePlayers } from '../player/RemotePlayers';
import { VehicleSystem } from '../vehicles/VehicleSystem';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { InteriorScene } from '../world/InteriorScene';
import { cameraControl } from '../state';
import { t } from '../../i18n';

const TOUCH_LOOK_SENSITIVITY = 0.006;

function PointerLook() {
  const { gl } = useThree();
  const dragging = useRef(false);
  const lastTouch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = gl.domElement;
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      dragging.current = true;
      // Touch devices cannot lock the pointer; the drag itself rotates the camera instead.
      if (event.pointerType === 'touch') lastTouch.current = { x: event.clientX, y: event.clientY };
      else canvas.requestPointerLock?.();
    };
    const onPointerUp = () => {
      dragging.current = false;
      lastTouch.current = null;
    };
    const onMouseMove = (event: MouseEvent) => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && !dragging.current) return;
      cameraControl.yaw -= event.movementX * cameraControl.sensitivity;
      cameraControl.pitch = Math.min(1.15, Math.max(-0.25, cameraControl.pitch + event.movementY * cameraControl.sensitivity));
    };
    const onTouchMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !dragging.current || !lastTouch.current) return;
      const dx = event.clientX - lastTouch.current.x;
      const dy = event.clientY - lastTouch.current.y;
      lastTouch.current = { x: event.clientX, y: event.clientY };
      cameraControl.yaw -= dx * TOUCH_LOOK_SENSITIVITY;
      cameraControl.pitch = Math.min(1.15, Math.max(-0.25, cameraControl.pitch + dy * TOUCH_LOOK_SENSITIVITY));
    };
    const onWheel = (event: WheelEvent) => {
      cameraControl.distance = Math.min(16, Math.max(2.5, cameraControl.distance + Math.sign(event.deltaY) * 0.8));
    };
    const onLockChange = () => {
      cameraControl.locked = document.pointerLockElement === canvas;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('pointermove', onTouchMove);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('pointerlockchange', onLockChange);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointermove', onTouchMove);
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerlockchange', onLockChange);
    };
  }, [gl]);

  return null;
}

function RendererConfig() {
  const { gl } = useThree();
  const shadows = useSettings((s) => s.shadows);
  const frame = useRef(0);

  useEffect(() => {
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    // The sun crawls across the sky at 1/25 real speed; re-rendering every shadow caster
    // 60 times a second bought nothing. Refresh the shadow map every fourth frame instead.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.02;
  }, [gl]);

  useFrame(() => {
    if (!shadows) return;
    frame.current += 1;
    if (frame.current % 4 === 0) gl.shadowMap.needsUpdate = true;
  });

  return null;
}

/**
 * Watches the first seconds of gameplay and drops to the low preset when the device
 * cannot hold a playable frame rate. Runs once per session so a player can still
 * choose Ultra by hand afterwards.
 */
function AdaptiveQuality() {
  // ?quality=low|medium|high|ultra pins a preset (QA and players who want to override the detector).
  const requested = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('quality') : null;
  const pinned = requested === 'low' || requested === 'medium' || requested === 'high' || requested === 'ultra';
  const sample = useRef({ frames: 0, startedAt: performance.now(), done: pinned });

  useEffect(() => {
    if (pinned && requested) useSettings.getState().applyPreset(requested as 'low' | 'medium' | 'high' | 'ultra');
  }, [pinned, requested]);

  useFrame(() => {
    const state = sample.current;
    if (state.done) return;
    state.frames += 1;
    const elapsed = performance.now() - state.startedAt;
    if (elapsed < 4000) return;
    state.done = true;
    const fps = (state.frames / elapsed) * 1000;
    const settings = useSettings.getState();
    if (fps < 24 && settings.preset !== 'low') {
      settings.applyPreset('low');
      useGame.getState().toast(t('settings.autoQuality'), 'info');
    }
  });

  return null;
}

export function GameCanvas() {
  const settings = useSettings();
  const interior = useGame((s) => s.interior);

  return (
    <Canvas
      shadows={settings.shadows}
      dpr={settings.preset === 'low' ? [0.6, 0.75] : [1, Math.min(1.25, Math.max(1, settings.resolutionScale * 1.25))]}
      gl={{ antialias: settings.preset !== 'low', powerPreference: 'high-performance', alpha: false }}
      camera={{ fov: 62, near: 0.15, far: Math.max(500, settings.drawDistance * 1.6), position: [0, 12, 20] }}
      onCreated={({ gl }) => {
        gl.setClearColor('#0a0f16');
      }}
    >
      <RendererConfig />
      <AdaptiveQuality />
      <PointerLook />
      <EnvironmentScene />
      <Suspense fallback={null}>
        <City />
        <Traffic />
        <VehicleSystem />
        <RemotePlayers />
        <PlayerController />
        {interior && <InteriorScene interiorKey={interior} />}
        <ThirdPersonCamera />
        <Effects />
      </Suspense>
    </Canvas>
  );
}
