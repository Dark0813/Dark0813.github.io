import { useEffect, useState } from 'react';
import { useAuth } from '../stores/authStore';
import { api } from '../services/api';
import { GAME_TITLE, GAME_VERSION } from '@city/shared';
import { audio } from '../game/audio/audio';
import { t } from '../i18n';
import { LanguageSwitch } from '../ui/LanguageSwitch';

type Mode = 'login' | 'register' | 'recover';

export default function LoginPage() {
  const { login, register, loading, error, clearError } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [nickname, setNickname] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [maintenance, setMaintenance] = useState(false);

  useEffect(() => {
    api.social.publicSettings().then((settings) => setMaintenance(settings.maintenanceMode)).catch(() => undefined);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    clearError();
    setNotice(null);
    audio.init();
    audio.uiClick();
    if (mode === 'login') {
      await login(email.trim(), password);
      return;
    }
    if (mode === 'register') {
      if (password !== confirm) {
        setNotice(t('login.passwordsMismatch'));
        return;
      }
      await register({ email: email.trim(), password, nickname: nickname.trim() });
      return;
    }
    try {
      const result = await api.auth.requestReset(email.trim());
      setNotice(
        result.devResetToken
          ? t('login.devResetToken', { token: result.devResetToken })
          : t('login.resetSent'),
      );
    } catch {
      setNotice(t('login.resetSent'));
    }
  };

  return (
    <div className="relative flex h-full min-h-screen items-center justify-center overflow-hidden bg-ink-900">
      {/* cinematic backdrop */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(42,168,242,0.25),transparent_55%),radial-gradient(circle_at_80%_75%,rgba(240,120,60,0.18),transparent_50%),linear-gradient(180deg,#070b12_0%,#0b1420_45%,#05080d_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-1/2 opacity-60">
        <div className="absolute bottom-0 left-[8%] h-[38%] w-24 rounded-t bg-[#121a25] shadow-[0_-20px_60px_rgba(0,0,0,0.6)]" />
        <div className="absolute bottom-0 left-[22%] h-[55%] w-32 rounded-t bg-[#0e1621]" />
        <div className="absolute bottom-0 left-[54%] h-[46%] w-28 rounded-t bg-[#101923]" />
        <div className="absolute bottom-0 left-[72%] h-[62%] w-36 rounded-t bg-[#0c141e]" />
        <div className="absolute bottom-0 left-[88%] h-[34%] w-24 rounded-t bg-[#111a25]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#05080d] via-transparent to-transparent" />
      </div>

      <div className="absolute right-4 top-4 z-20">
        <LanguageSwitch />
      </div>

      <div className="relative z-10 grid w-full max-w-5xl gap-8 px-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col justify-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.45em] text-brand-400">{t('login.tagline', { version: GAME_VERSION })}</p>
          <h1 className="mt-2 font-display text-5xl font-bold uppercase leading-none tracking-tight text-white sm:text-6xl">
            City Life
            <span className="block text-brand-400">RP Online</span>
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">{t('login.heroLine')}</p>
          <div className="mt-6 flex flex-wrap gap-2 text-[11px] uppercase tracking-wider text-slate-400">
            {['login.tag.players', 'login.tag.districts', 'login.tag.vehicles', 'login.tag.economy', 'login.tag.admin'].map((tag) => (
              <span key={tag} className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
                {t(tag)}
              </span>
            ))}
          </div>
          {maintenance && (
            <p className="mt-4 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-amber-200">{t('login.maintenance')}</p>
          )}
        </div>

        <div className="panel p-6">
          <div className="mb-4 flex gap-1 rounded-lg bg-ink-900/70 p-1">
            {(['login', 'register', 'recover'] as Mode[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setMode(tab);
                  clearError();
                  setNotice(null);
                }}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wide transition ${
                  mode === tab ? 'bg-brand-500 text-ink-900' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t(`login.tab.${tab}`)}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3">
            <label className="block">
              <span className="label">{t('login.email')}</span>
              <input
                className="input"
                type={mode === 'login' ? 'text' : 'email'}
                required
                autoComplete={mode === 'login' ? 'username' : 'email'}
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@citylife.local"
              />
            </label>

            {mode === 'register' && (
              <label className="block">
                <span className="label">{t('login.citizenName')}</span>
                <input
                  className="input"
                  required
                  minLength={3}
                  maxLength={20}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder={t('login.nicknameHint')}
                />
              </label>
            )}

            {mode !== 'recover' && (
              <label className="block">
                <span className="label">{t('login.password')}</span>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? t('login.passwordHint') : '••••••••'}
                />
              </label>
            )}

            {mode === 'register' && (
              <label className="block">
                <span className="label">{t('login.confirmPassword')}</span>
                <input className="input" type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </label>
            )}

            {(error || notice) && (
              <p className={`rounded-lg border px-3 py-2 text-xs ${error ? 'border-danger/40 bg-danger/10 text-red-200' : 'border-brand-400/40 bg-brand-500/10 text-brand-200'}`}>
                {error ?? notice}
              </p>
            )}

            <button type="submit" className="btn btn-primary w-full py-2.5 text-sm" disabled={loading}>
              {loading ? t('login.working') : t(`login.submit.${mode}`)}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-slate-500">
            {t('login.adminNote')} <a className="text-brand-400" href="/admin">/admin</a>
          </p>
        </div>
      </div>

      <p className="absolute bottom-4 left-0 right-0 text-center text-[10px] uppercase tracking-[0.3em] text-slate-600">{GAME_TITLE}</p>
    </div>
  );
}
