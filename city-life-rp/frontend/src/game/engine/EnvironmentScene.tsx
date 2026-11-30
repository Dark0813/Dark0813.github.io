import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSettings } from '../../stores/settingsStore';
import { envState, useWorld } from '../../stores/worldStore';
import { localPlayer } from '../state';

function skyColorFor(hour: number): THREE.Color {
  const night = new THREE.Color('#050810');
  const dawn = new THREE.Color('#2b3550');
  const day = new THREE.Color('#93bad8');
  const dusk = new THREE.Color('#4a3350');
  if (hour < 5) return night.clone();
  if (hour < 7.5) return night.clone().lerp(dawn, (hour - 5) / 2.5);
  if (hour < 9) return dawn.clone().lerp(day, (hour - 7.5) / 1.5);
  if (hour < 17) return day.clone();
  if (hour < 19.5) return day.clone().lerp(dusk, (hour - 17) / 2.5);
  if (hour < 21.5) return dusk.clone().lerp(night, (hour - 19.5) / 2);
  return night.clone();
}

export function EnvironmentScene() {
  const { scene } = useThree();
  const settings = useSettings();
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const time = useRef(settings.timeOfDay);
  const updateAcc = useRef(0);
  const colors = useMemo(() => ({ sky: new THREE.Color('#93bad8') }), []);
  const rain = useRef<THREE.Points>(null);
  const rainPositions = useMemo(() => {
    const count = 2200;
    const array = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      array[i * 3] = (Math.random() - 0.5) * 160;
      array[i * 3 + 1] = Math.random() * 60;
      array[i * 3 + 2] = (Math.random() - 0.5) * 160;
    }
    return array;
  }, []);

  useFrame((state, delta) => {
    // one in-game day = 10 real minutes
    time.current = (time.current + delta * (24 / 600)) % 24;
    const hour = time.current;
    const angle = ((hour - 6) / 24) * Math.PI * 2;
    const daylight = Math.max(0, Math.sin(angle + Math.PI / 2));
    const night = 1 - Math.min(1, daylight * 1.4);
    envState.night = night;
    envState.hour = hour;

    const sky = skyColorFor(hour);
    colors.sky.lerp(sky, 0.06);
    scene.background = colors.sky;
    if (!scene.fog) scene.fog = new THREE.Fog(colors.sky.getHex(), 140, settings.drawDistance);
    const fog = scene.fog as THREE.Fog;
    fog.color.copy(colors.sky).lerp(new THREE.Color('#7d8a96'), settings.weather === 'fog' ? 0.6 : 0.15);
    fog.near = settings.weather === 'fog' ? 30 : 120;
    fog.far = settings.weather === 'fog' ? Math.min(260, settings.drawDistance) : settings.drawDistance;

    if (sun.current) {
      const radius = 160;
      sun.current.position.set(
        localPlayer.position.x + Math.cos(angle) * radius,
        Math.max(6, Math.sin(angle + Math.PI / 2) * radius),
        localPlayer.position.z + Math.sin(angle * 0.8) * radius * 0.4,
      );
      sun.current.target.position.set(localPlayer.position.x, 0, localPlayer.position.z);
      sun.current.target.updateMatrixWorld();
      sun.current.intensity = 0.25 + daylight * 2.1;
      sun.current.color.setHSL(0.09, daylight < 0.45 ? 0.6 : 0.18, 0.62);
      sun.current.castShadow = settings.shadows;
    }
    if (hemi.current) {
      hemi.current.intensity = 0.18 + daylight * 0.55;
      hemi.current.color.copy(colors.sky);
      hemi.current.groundColor.set('#2b2f2a');
    }

    updateAcc.current += delta;
    if (updateAcc.current > 0.5) {
      updateAcc.current = 0;
      useWorld.getState().setHour(hour, night);
    }

    if (rain.current) {
      const attr = rain.current.geometry.getAttribute('position') as THREE.BufferAttribute;
      const array = attr.array as Float32Array;
      const speed = settings.weather === 'rain' ? 42 : 0;
      for (let i = 0; i < array.length; i += 3) {
        array[i + 1] -= speed * delta;
        if (array[i + 1] < 0) {
          array[i + 1] = 55;
          array[i] = localPlayer.position.x + (Math.random() - 0.5) * 150;
          array[i + 2] = localPlayer.position.z + (Math.random() - 0.5) * 150;
        }
      }
      attr.needsUpdate = true;
      rain.current.position.y = 0;
      rain.current.visible = settings.weather === 'rain';
    }

    void state;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={['#a9c6e0', '#2b2f2a', 0.6]} />
      <directionalLight
        ref={sun}
        position={[80, 120, 40]}
        intensity={2}
        castShadow={settings.shadows}
        shadow-mapSize-width={settings.preset === 'ultra' || settings.preset === 'high' ? 2048 : 1024}
        shadow-mapSize-height={settings.preset === 'ultra' || settings.preset === 'high' ? 2048 : 1024}
        shadow-camera-left={-70}
        shadow-camera-right={70}
        shadow-camera-top={70}
        shadow-camera-bottom={-70}
        shadow-camera-near={1}
        shadow-camera-far={320}
        shadow-bias={-0.0006}
      >
        <object3D attach="target" position={[0, 0, 0]} />
      </directionalLight>
      <ambientLight intensity={0.22} />
      <points ref={rain} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[rainPositions, 3]} count={rainPositions.length / 3} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial color="#cfe6ff" size={0.09} transparent opacity={0.55} sizeAttenuation />
      </points>
    </>
  );
}
