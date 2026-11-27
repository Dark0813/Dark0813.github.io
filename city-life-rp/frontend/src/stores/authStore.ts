import { create } from 'zustand';
import type { AuthUser, CharacterSummary } from '@city/shared';
import { api, setAccessToken, setUnauthorizedHandler } from '../services/api';

interface AuthState {
  user: AuthUser | null;
  character: CharacterSummary | null;
  bootstrapped: boolean;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (input: { email: string; password: string; nickname: string }) => Promise<boolean>;
  restore: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  setCharacter: (character: CharacterSummary | null) => void;
  clearError: () => void;
}

/**
 * One refresh at a time. React StrictMode runs mount effects twice in development, and two
 * concurrent `/auth/refresh` calls would present the same rotating token twice — the server
 * treats that as token reuse and revokes the whole family, signing the player out.
 */
let restoreInFlight: Promise<void> | null = null;

export const useAuth = create<AuthState>((set) => ({
  user: null,
  character: null,
  bootstrapped: false,
  loading: false,
  error: null,

  login: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const data = await api.auth.login(email, password);
      setAccessToken(data.accessToken);
      set({ user: data.user, character: data.character, loading: false });
      return true;
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : 'Sign in failed' });
      return false;
    }
  },

  register: async (input) => {
    set({ loading: true, error: null });
    try {
      const data = await api.auth.register(input);
      setAccessToken(data.accessToken);
      set({ user: data.user, character: data.character, loading: false });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      set({ loading: false, error: message });
      return false;
    }
  },

  restore: async () => {
    setUnauthorizedHandler(() => {
      setAccessToken(null);
      set({ user: null, character: null });
    });
    if (restoreInFlight) return restoreInFlight;
    if (useAuth.getState().bootstrapped) return;

    restoreInFlight = (async () => {
      try {
        const data = await api.auth.refresh();
        setAccessToken(data.accessToken);
        set({ user: data.user, character: data.character, bootstrapped: true });
      } catch {
        set({ bootstrapped: true, user: null, character: null });
      }
    })();
    try {
      await restoreInFlight;
    } finally {
      restoreInFlight = null;
    }
  },

  logout: async () => {
    await api.auth.logout().catch(() => undefined);
    setAccessToken(null);
    set({ user: null, character: null });
  },

  refreshProfile: async () => {
    try {
      const profile = await api.players.me();
      set({ character: profile.character, user: { ...profile.user, role: profile.user.role as AuthUser['role'], status: profile.user.status as AuthUser['status'] } });
    } catch {
      // keep the previous snapshot when the API is briefly unavailable
    }
  },

  setCharacter: (character) => set({ character }),
  clearError: () => set({ error: null }),
}));
