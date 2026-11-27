import { create } from 'zustand';

interface VehicleHud {
  modelName: string;
  plate: string;
  speed: number;
  gear: string;
  fuel: number;
  condition: number;
  set: (patch: Partial<Omit<VehicleHud, 'set'>>) => void;
}

export const useVehicleHud = create<VehicleHud>((set) => ({
  modelName: '',
  plate: '',
  speed: 0,
  gear: 'N',
  fuel: 100,
  condition: 100,
  set: (patch) => set(patch),
}));
