import { create } from 'zustand';
import type { AnnouncementDto, ChatEntry, InteriorKey, MissionDto, PoiDef, ServerSummary, VehicleDto } from '@city/shared';
import type { Wallet } from '../services/api';

export type PanelKey =
  | 'character'
  | 'inventory'
  | 'jobs'
  | 'vehicles'
  | 'properties'
  | 'phone'
  | 'settings'
  | 'map'
  | 'players'
  | 'help'
  | null;

export type ConnectState = 'idle' | 'connecting' | 'connected' | 'error';

export interface Toast {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface GameState {
  server: ServerSummary | null;
  connectState: ConnectState;
  connectError: string | null;
  wallet: Wallet | null;
  chat: ChatEntry[];
  toasts: Toast[];
  panel: PanelKey;
  menuOpen: boolean;
  announcements: AnnouncementDto[];
  mission: MissionDto | null;
  interior: InteriorKey | null;
  nearbyPoi: PoiDef | null;
  nearbyVehicleId: string | null;
  drivingVehicleId: string | null;
  playerCount: number;
  onlineCharacters: string[];
  setServer: (server: ServerSummary | null) => void;
  setConnect: (state: ConnectState, error?: string | null) => void;
  setWallet: (wallet: Wallet | null) => void;
  pushChat: (entry: ChatEntry) => void;
  clearChat: () => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: string) => void;
  setPanel: (panel: PanelKey) => void;
  setMenu: (open: boolean) => void;
  setAnnouncements: (list: AnnouncementDto[]) => void;
  setMission: (mission: MissionDto | null) => void;
  setInterior: (interior: InteriorKey | null) => void;
  setNearbyPoi: (poi: PoiDef | null) => void;
  setNearbyVehicle: (id: string | null) => void;
  setDrivingVehicle: (id: string | null) => void;
  setPlayerCount: (count: number) => void;
  setOnlineCharacters: (ids: string[]) => void;
  reset: () => void;
}

export const useGame = create<GameState>((set) => ({
  server: null,
  connectState: 'idle',
  connectError: null,
  wallet: null,
  chat: [],
  toasts: [],
  panel: null,
  menuOpen: false,
  announcements: [],
  mission: null,
  interior: null,
  nearbyPoi: null,
  nearbyVehicleId: null,
  drivingVehicleId: null,
  playerCount: 0,
  onlineCharacters: [],

  setServer: (server) => set({ server, chat: [], panel: null, menuOpen: false, interior: null, mission: null }),
  setConnect: (connectState, connectError = null) => set({ connectState, connectError }),
  setWallet: (wallet) => set({ wallet }),
  pushChat: (entry) =>
    set((state) => ({
      chat: [...state.chat, entry].slice(-120),
    })),
  clearChat: () => set({ chat: [] }),
  toast: (text, tone = 'info') =>
    set((state) => ({
      toasts: [...state.toasts, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, tone }].slice(-4),
    })),
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  setPanel: (panel) => set({ panel, menuOpen: false }),
  setMenu: (menuOpen) => set({ menuOpen, panel: menuOpen ? null : useGame.getState().panel }),
  setAnnouncements: (announcements) => set({ announcements }),
  setMission: (mission) => set({ mission }),
  setInterior: (interior) => set({ interior }),
  setNearbyPoi: (nearbyPoi) => set({ nearbyPoi }),
  setNearbyVehicle: (nearbyVehicleId) => set({ nearbyVehicleId }),
  setDrivingVehicle: (drivingVehicleId) => set({ drivingVehicleId }),
  setPlayerCount: (playerCount) => set({ playerCount }),
  setOnlineCharacters: (onlineCharacters) => set({ onlineCharacters }),
  reset: () =>
    set({
      server: null,
      connectState: 'idle',
      connectError: null,
      wallet: null,
      chat: [],
      panel: null,
      menuOpen: false,
      mission: null,
      interior: null,
      drivingVehicleId: null,
      nearbyPoi: null,
      nearbyVehicleId: null,
      playerCount: 0,
    }),
}));

export function useWalletMoney() {
  const wallet = useGame((s) => s.wallet);
  return { cash: wallet?.cash ?? 0, bank: wallet?.bank ?? 0 };
}

export function nearbyVehicleLabel(v: VehicleDto | null) {
  return v ? `${v.modelName} · ${v.plate}` : null;
}
