import { create } from 'zustand';
import type { VehicleCatalogEntry, VehicleDto } from '@city/shared';
import { api } from '../services/api';

interface FleetState {
  owned: VehicleDto[];
  catalog: VehicleCatalogEntry[];
  loaded: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
  setOwned: (vehicles: VehicleDto[]) => void;
}

export const useFleet = create<FleetState>((set, get) => ({
  owned: [],
  catalog: [],
  loaded: false,
  loading: false,
  refresh: async () => {
    if (get().loading) return;
    set({ loading: true });
    try {
      const [owned, catalog] = await Promise.all([api.vehicles.owned(), api.vehicles.catalog()]);
      set({ owned, catalog, loaded: true, loading: false });
    } catch {
      set({ loading: false });
    }
  },
  setOwned: (owned) => set({ owned }),
}));
