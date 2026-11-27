import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { FUEL_DRAIN_PER_METER, getCityLayout } from '@city/shared';
import type { VehicleNetState } from '@city/shared';
import { netState, realtime } from '../../services/realtime';
import { useGame } from '../../stores/gameStore';
import { useFleet } from '../../stores/fleetStore';
import { useVehicleHud } from '../../stores/vehicleStore';
import { envState } from '../../stores/worldStore';
import { audio } from '../audio/audio';
import { isDown, localPlayer } from '../state';
import { vehicleBlocked } from '../physics/collision';
import { VehicleMesh } from './VehicleMesh';

interface Physics {
  x: number;
  z: number;
  rot: number;
  speed: number;
  steer: number;
  fuel: number;
  condition: number;
  lights: boolean;
  indicator: 'none' | 'left' | 'right' | 'hazard';
  initialized: boolean;
  sendAcc: number;
  brake: boolean;
}

function VehicleActor({ id, isLocalDriver }: { id: string; isLocalDriver: boolean }) {
  const group = useRef<THREE.Group>(null);
  const [vehicle, setVehicle] = useState<VehicleNetState | null>(() => netState.vehicles.find((v) => v.id === id) ?? null);
  const catalog = useFleet((s) => s.catalog);
  const owned = useFleet((s) => s.owned);
  const spec = useMemo(() => catalog.find((c) => c.key === vehicle?.modelKey), [catalog, vehicle?.modelKey]);
  const ownedEntry = useMemo(() => owned.find((v) => v.id === id), [owned, id]);
  const target = useRef(new THREE.Vector3());
  const physics = useRef<Physics>({
    x: 0,
    z: 0,
    rot: 0,
    speed: 0,
    steer: 0,
    fuel: 100,
    condition: 100,
    lights: false,
    indicator: 'none',
    initialized: false,
    sendAcc: 0,
    brake: false,
  });
  const hudAcc = useRef(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const found = netState.vehicles.find((v) => v.id === id);
      if (found) setVehicle(found);
    }, 400);
    return () => window.clearInterval(interval);
  }, [id]);

  useEffect(() => {
    if (!isLocalDriver) return;
    const found = netState.vehicles.find((v) => v.id === id);
    if (found) {
      physics.current = {
        x: found.x,
        z: found.z,
        rot: found.rotationY,
        speed: 0,
        steer: 0,
        fuel: ownedEntry?.fuel ?? 100,
        condition: ownedEntry?.condition ?? 100,
        lights: envState.night > 0.4,
        indicator: 'none',
        initialized: true,
        sendAcc: 0,
        brake: false,
      };
      audio.startEngine();
    } else {
      physics.current.initialized = false;
    }
    return () => {
      audio.stopEngine();
    };
  }, [isLocalDriver, id, ownedEntry?.fuel, ownedEntry?.condition]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const net = netState.vehicles.find((v) => v.id === id);
    if (!net || !group.current) return;

    if (!isLocalDriver) {
      target.current.set(net.x, net.y, net.z);
      if (group.current.position.distanceTo(target.current) > 30) group.current.position.copy(target.current);
      else group.current.position.lerp(target.current, Math.min(1, dt * 10));
      group.current.rotation.y = net.rotationY;
      return;
    }

    const p = physics.current;
    if (!p.initialized) {
      p.x = net.x;
      p.z = net.z;
      p.rot = net.rotationY;
      p.initialized = true;
    }
    if (!spec) return;

    const topSpeed = spec.topSpeed;
    const accel = spec.acceleration * 2.1;
    const throttle = isDown('KeyW', 'ArrowUp') ? 1 : 0;
    const reverse = isDown('KeyS', 'ArrowDown') ? 1 : 0;
    const handbrake = isDown('Space');
    const steerInput = (isDown('KeyA', 'ArrowLeft') ? 1 : 0) - (isDown('KeyD', 'ArrowRight') ? 1 : 0);

    if (p.fuel <= 0) {
      p.speed *= 1 - 2.5 * dt;
    } else if (throttle) {
      p.speed += accel * dt;
    } else if (reverse) {
      p.speed -= accel * 1.15 * dt;
    } else {
      p.speed *= 1 - 1.1 * dt;
    }
    if (handbrake) p.speed *= 1 - 3.2 * dt;
    p.speed = THREE.MathUtils.clamp(p.speed, -topSpeed * 0.32, topSpeed);

    const speedRatio = Math.min(1, Math.abs(p.speed) / topSpeed);
    const steerRate = steerInput * spec.handling * 1.5 * THREE.MathUtils.clamp(Math.abs(p.speed) / 7, 0, 1) * (p.speed < 0 ? -1 : 1);
    p.steer += (steerRate - p.steer) * Math.min(1, dt * 8);
    p.rot += p.steer * dt;

    const forwardX = Math.sin(p.rot);
    const forwardZ = Math.cos(p.rot);
    const nextX = p.x + forwardX * p.speed * dt;
    const nextZ = p.z + forwardZ * p.speed * dt;
    const distanceMoved = Math.abs(p.speed) * dt;

    if (vehicleBlocked(nextX, nextZ, 1.3)) {
      p.speed = -p.speed * 0.18;
      p.condition = Math.max(0, p.condition - 1.4);
      if (Math.abs(p.speed) > 4) audio.uiError();
    } else {
      p.x = nextX;
      p.z = nextZ;
      const limit = getCityLayout().halfExtent;
      p.x = THREE.MathUtils.clamp(p.x, -limit, limit);
      p.z = THREE.MathUtils.clamp(p.z, -limit, limit);
    }

    if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - distanceMoved * FUEL_DRAIN_PER_METER * 5);

    if (isDown('KeyL')) p.lights = !p.lights;
    else if (envState.night > 0.45) p.lights = true;

    if (isDown('KeyQ') && p.indicator !== 'left') p.indicator = 'left';
    else if (isDown('KeyR') && p.indicator !== 'right') p.indicator = 'right';
    else if (!isDown('KeyQ') && !isDown('KeyR') && p.indicator !== 'none' && p.indicator !== 'hazard') p.indicator = 'none';

    p.brake = handbrake || (reverse > 0 && p.speed > 0.2);

    group.current.position.set(p.x, 0, p.z);
    group.current.rotation.y = p.rot;

    localPlayer.position.set(p.x, 0, p.z);
    localPlayer.rotationY = p.rot;

    p.sendAcc += dt;
    if (p.sendAcc > 0.066) {
      p.sendAcc = 0;
      realtime.updateVehicle({
        id,
        x: p.x,
        z: p.z,
        rotationY: p.rot,
        speed: p.speed,
        lights: p.lights,
        brake: p.brake,
        indicator: p.indicator,
      });
      realtime.sendMove(p.x, 0.8, p.z, p.rot, 'idle', id);
    }

    audio.updateEngine(speedRatio);

    hudAcc.current += dt;
    if (hudAcc.current > 0.12) {
      hudAcc.current = 0;
      const gear = p.speed < -0.4 ? 'R' : Math.abs(p.speed) < 0.4 ? 'N' : p.speed > topSpeed * 0.78 ? '5' : p.speed > topSpeed * 0.58 ? '4' : p.speed > topSpeed * 0.38 ? '3' : p.speed > topSpeed * 0.16 ? '2' : '1';
      useVehicleHud.getState().set({
        modelName: spec.name,
        plate: ownedEntry?.plate ?? '—',
        speed: Math.round(Math.abs(p.speed) * 3.6),
        gear,
        fuel: p.fuel,
        condition: p.condition,
      });
    }
  });

  if (!vehicle) return null;

  return (
    <group ref={group}>
      <VehicleMesh
        vehicle={{
          color: vehicle.color,
          modelKey: vehicle.modelKey,
          category: spec?.category ?? ownedEntry?.category ?? 'SEDAN',
          lights: vehicle.lights,
          brake: vehicle.brake,
          indicator: vehicle.indicator,
        }}
        showLights={vehicle.lights || envState.night > 0.4}
      />
    </group>
  );
}

export function VehicleSystem() {
  const drivingId = useGame((s) => s.drivingVehicleId);
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => {
      const next = netState.vehicles.map((v) => v.id);
      setIds((current) => (current.length === next.length && current.every((id, i) => id === next[i]) ? current : next));
    };
    sync();
    const interval = window.setInterval(sync, 800);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <group>
      {ids.map((id) => (
        <VehicleActor key={id} id={id} isLocalDriver={drivingId === id} />
      ))}
    </group>
  );
}
