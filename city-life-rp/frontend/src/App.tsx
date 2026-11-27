import { useEffect } from 'react';
import { useAuth } from './stores/authStore';
import { useGame } from './stores/gameStore';
import { useUiLanguage } from './i18n';
import LoginPage from './pages/LoginPage';
import ServerSelectPage from './pages/ServerSelectPage';
import GamePage from './pages/GamePage';
import CharacterSetupPage from './pages/CharacterSetupPage';
import AdminApp from './admin/AdminApp';

export default function App() {
  const { bootstrapped, restore, user, character } = useAuth();
  const server = useGame((s) => s.server);
  const lang = useUiLanguage();

  useEffect(() => {
    void restore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keeps assistive technology, the document language and Korean typography rules in sync.
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (window.location.pathname.startsWith('/admin')) {
    return <AdminApp />;
  }

  if (!bootstrapped) {
    return (
      <div className="flex h-screen items-center justify-center bg-ink-900">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
          <p className="font-display text-sm uppercase tracking-[0.3em] text-slate-400">{lang === 'ko' ? '도시 불러오는 중' : 'Loading city'}</p>
        </div>
      </div>
    );
  }

  // A chosen server mounts the game. GamePage keys only its own UI subtree on a language
  // switch, so the 3D session and socket stay alive while the labels are re-translated.
  if (server) return <GamePage />;

  // Remounting these screens on a language switch re-evaluates every translated label.
  const content = !user ? <LoginPage /> : !character ? <CharacterSetupPage /> : <ServerSelectPage />;
  return (
    <div key={lang} className="contents">
      {content}
    </div>
  );
}
