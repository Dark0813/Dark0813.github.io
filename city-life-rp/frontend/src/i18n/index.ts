import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { en, ko } from './messages';

export type Language = 'en' | 'ko';

const TABLES: Record<Language, Record<string, string>> = { en, ko };

function detectLanguage(): Language {
  if (typeof navigator === 'undefined') return 'en';
  return navigator.language?.toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

interface LanguageState {
  lang: Language;
  setLang: (lang: Language) => void;
}

/**
 * The chosen UI language. Persisted, defaulting to the browser locale (Korean if the
 * browser is Korean, English otherwise). Screens subscribe through `useUiLanguage` so a
 * switch re-renders the UI without touching the running 3D scene.
 */
export const useLanguage = create<LanguageState>()(
  persist(
    (set) => ({
      lang: detectLanguage(),
      setLang: (lang) => set({ lang }),
    }),
    { name: 'citylife.language' },
  ),
);

export function getLanguage(): Language {
  return useLanguage.getState().lang;
}

export function useUiLanguage(): Language {
  return useLanguage((s) => s.lang);
}

/** Translate a UI key. Unknown keys fall back to English, then to the key itself. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const lang = getLanguage();
  let value = TABLES[lang][key] ?? en[key] ?? key;
  if (vars) {
    for (const [name, replacement] of Object.entries(vars)) {
      value = value.split(`{${name}}`).join(String(replacement));
    }
  }
  return value;
}
