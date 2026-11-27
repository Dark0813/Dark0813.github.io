import type { InteriorKey } from '@city/shared';
import { getCityLayout } from '@city/shared';
import { localPlayer } from '../game/state';
import { useGame } from '../stores/gameStore';
import { api, type Wallet } from '../services/api';

let outdoor = { x: 0, y: 0, z: 0, rotationY: 0 };

export async function refreshWallet(): Promise<Wallet | null> {
  try {
    const wallet = await api.economy.summary();
    useGame.getState().setWallet(wallet);
    return wallet;
  } catch {
    return null;
  }
}

export function enterInterior(key: InteriorKey) {
  const layout = getCityLayout();
  const def = layout.interiors.find((i) => i.key === key);
  if (!def) return;
  if (!useGame.getState().interior) {
    outdoor = {
      x: localPlayer.position.x,
      y: localPlayer.position.y,
      z: localPlayer.position.z,
      rotationY: localPlayer.rotationY,
    };
  }
  localPlayer.position.set(def.spawn.x, def.spawn.y, def.spawn.z);
  localPlayer.velocity.set(0, 0, 0);
  localPlayer.rotationY = Math.PI;
  useGame.getState().setInterior(key);
  useGame.getState().setNearbyPoi(null);
}

export function exitInterior() {
  const state = useGame.getState();
  if (!state.interior) return;
  state.setInterior(null);
  localPlayer.position.set(outdoor.x, outdoor.y, outdoor.z);
  localPlayer.rotationY = outdoor.rotationY;
}

export function currentInteriorOrigin() {
  const key = useGame.getState().interior;
  if (!key) return null;
  return getCityLayout().interiors.find((i) => i.key === key) ?? null;
}
