import { create } from 'zustand';

interface WorldState {
  hour: number;
  night: number;
  ping: number;
  setHour: (hour: number, night: number) => void;
  setPing: (ping: number) => void;
}

/** Low-frequency world clock the React UI and materials can subscribe to. */
export const useWorld = create<WorldState>((set) => ({
  hour: 17.4,
  night: 0,
  ping: 0,
  setHour: (hour, night) => set({ hour, night }),
  setPing: (ping) => set({ ping }),
}));

export const envState = {
  night: 0,
  hour: 17.4,
};
