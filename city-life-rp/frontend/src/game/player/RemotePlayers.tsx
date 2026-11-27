import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PlayerNetState } from '@city/shared';
import { netState } from '../../services/realtime';
import { CharacterMesh } from './CharacterMesh';

function RemoteActor({ socketId }: { socketId: string }) {
  const group = useRef<THREE.Group>(null);
  const [player, setPlayer] = useState<PlayerNetState | null>(() => netState.players.find((p) => p.id === socketId) ?? null);
  const target = useRef(new THREE.Vector3());

  useEffect(() => {
    const interval = window.setInterval(() => {
      const found = netState.players.find((p) => p.id === socketId);
      if (found) setPlayer(found);
    }, 320);
    return () => window.clearInterval(interval);
  }, [socketId]);

  useEffect(() => {
    const found = netState.players.find((p) => p.id === socketId);
    if (found && group.current) {
      group.current.position.set(found.x, found.y, found.z);
      target.current.set(found.x, found.y, found.z);
    }
  }, [socketId]);

  useFrame((_, delta) => {
    const found = netState.players.find((p) => p.id === socketId);
    if (!found || !group.current) return;
    target.current.set(found.x, found.vehicleId ? found.y + 0.7 : found.y, found.z);
    const distance = group.current.position.distanceTo(target.current);
    if (distance > 40) {
      group.current.position.copy(target.current);
    } else {
      group.current.position.lerp(target.current, Math.min(1, delta * 11));
    }
    group.current.rotation.y = found.rotationY;
  });

  if (!player) return null;
  // drivers are represented by their vehicle in the world
  if (player.vehicleId) return <group ref={group} />;

  return (
    <group ref={group}>
      <CharacterMesh appearance={player.appearance} animation={player.animation} name={player.name} role={player.role} detailed={false} />
    </group>
  );
}

export function RemotePlayers() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => {
      const next = netState.players.filter((p) => p.characterId !== netState.selfCharacterId).map((p) => p.id);
      setIds((current) => (current.length === next.length && current.every((id, i) => id === next[i]) ? current : next));
    };
    sync();
    const interval = window.setInterval(sync, 700);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <group>
      {ids.map((id) => (
        <RemoteActor key={id} socketId={id} />
      ))}
    </group>
  );
}
