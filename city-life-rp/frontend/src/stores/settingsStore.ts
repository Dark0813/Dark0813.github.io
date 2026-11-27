import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { GraphicsPreset, GraphicsSettings } from '@city/shared';

const PRESETS: Record<GraphicsPreset, Pick<GraphicsSettings, 'bloom' | 'shadows' | 'resolutionScale' | 'drawDistance' | 'trafficDensity' | 'pedestrianDensity' | 'dynamicLights'>> = {
  low: { bloom: false, shadows: false, resolutionScale: 0.7, drawDistance: 380, trafficDensity: 0.25, pedestrianDensity: 0.2, dynamicLights: false },
  medium: { bloom: false, shadows: true, resolutionScale: 0.9, drawDistance: 520, trafficDensity: 0.45, pedestrianDensity: 0.4, dynamicLights: true },
  high: { bloom: true, shadows: true, resolutionScale: 1, drawDistance: 700, trafficDensity: 0.65, pedestrianDensity: 0.6, dynamicLights: true },
  ultra: { bloom: true, shadows: true, resolutionScale: 1.35, drawDistance: 950, trafficDensity: 0.9, pedestrianDensity: 0.85, dynamicLights: true },
};

interface SettingsState extends GraphicsSettings {
  set: (patch: Partial<GraphicsSettings>) => void;
  applyPreset: (preset: GraphicsPreset) => void;
  toggleWeather: () => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      // Medium is the default: bloom and full-resolution shadows are what made low-end
      // machines crawl. Players can raise it from Settings → Graphics, and the client
      // downgrades automatically when it cannot hold a playable frame rate.
      preset: 'medium',
      bloom: false,
      shadows: true,
      resolutionScale: 0.9,
      drawDistance: 520,
      trafficDensity: 0.45,
      pedestrianDensity: 0.4,
      dynamicLights: true,
      weather: 'clear',
      timeOfDay: 17.4,
      masterVolume: 0.7,
      musicVolume: 0.35,
      sfxVolume: 0.8,
      set: (patch) => set(patch),
      applyPreset: (preset) => set({ preset, ...PRESETS[preset] }),
      toggleWeather: () => {
        const order: GraphicsSettings['weather'][] = ['clear', 'rain', 'fog'];
        const next = order[(order.indexOf(get().weather) + 1) % order.length];
        set({ weather: next });
      },
    }),
    { name: 'citylife.settings' },
  ),
);
