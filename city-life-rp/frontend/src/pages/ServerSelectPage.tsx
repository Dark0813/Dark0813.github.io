import { useEffect, useState } from 'react';
import type { ServerSummary } from '@city/shared';
import { useAuth } from '../stores/authStore';
import { useGame } from '../stores/gameStore';
import { api } from '../services/api';
import { audio } from '../game/audio/audio';
import { t } from '../i18n';
import { LanguageSwitch } from '../ui/LanguageSwitch';

export default function ServerSelectPage() {
  const user = useAuth((s) => s.user);
  const character = useAuth((s) => s.character);
  const logout = useAuth((s) => s.logout);
  const setServer = useGame((s) => s.setServer);
  const toast = useGame((s) => s.toast);
  const [servers, setServers] = useState<ServerSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', maxPlayers: 30 });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const list = await api.servers.list();
      setServers(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('server.error.load'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 6000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createServer = async () => {
    setBusy(true);
    try {
      await api.servers.create({ name: form.name, description: form.description, maxPlayers: form.maxPlayers, isPublic: false });
      toast(t('server.created'), 'success');
      setCreating(false);
      setForm({ name: '', description: '', maxPlayers: 30 });
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : t('server.error.create'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-ink-900">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_0%,rgba(42,168,242,0.18),transparent_45%),radial-gradient(circle_at_85%_100%,rgba(240,160,80,0.12),transparent_45%)]" />
      <header className="relative z-10 flex items-center justify-between border-b border-white/10 px-6 py-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-brand-400">City Life RP Online</p>
          <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-white">{t('server.title')}</h1>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <LanguageSwitch />
          <div className="text-right">
            <p className="font-semibold text-white">{character?.name ?? user?.nickname}</p>
            <p className="text-slate-500">{user?.role === 'PLAYER' ? t('server.citizen') : user?.role}</p>
          </div>
          <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => void logout()}>
            {t('server.signOut')}
          </button>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-xs text-slate-400">{t('server.liveNote')}</p>
          <div className="flex gap-2">
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => void load()}>
              {t('common.refresh')}
            </button>
            <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" onClick={() => setCreating((v) => !v)}>
              {t('server.createPrivate')}
            </button>
          </div>
        </div>

        {creating && (
          <div className="panel mb-4 p-4">
            <div className="grid gap-2 sm:grid-cols-3">
              <input className="input" placeholder={t('server.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <input className="input" placeholder={t('server.description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              <input
                className="input"
                type="number"
                min={2}
                max={30}
                value={form.maxPlayers}
                onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) })}
                title={t('server.playersRange')}
              />
            </div>
            <div className="mt-2 flex justify-end gap-2">
              <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => setCreating(false)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" disabled={busy || form.name.trim().length < 3} onClick={() => void createServer()}>
                {t('common.create')}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">{t('server.privateNote')}</p>
          </div>
        )}

        {error && <p className="mb-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        {loading && <p className="text-xs text-slate-500">{t('server.loading')}</p>}

        <div className="grid gap-3">
          {servers.map((server) => {
            const fill = Math.min(100, (server.players / Math.max(1, server.maxPlayers)) * 100);
            const joinable = server.status === 'ONLINE' && server.players < server.maxPlayers;
            return (
              <div key={server.id} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${server.status === 'ONLINE' ? 'bg-ok' : server.status === 'MAINTENANCE' ? 'bg-warn' : 'bg-danger'}`} />
                    <h2 className="truncate font-display text-lg font-semibold text-white">{server.name}</h2>
                    <span className="chip">{server.region}</span>
                    <span className="chip">{server.status}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{server.description}</p>
                  {server.motd && <p className="mt-1 text-[11px] italic text-slate-500">“{server.motd}”</p>}
                </div>
                <div className="flex items-center gap-4 sm:w-64">
                  <div className="flex-1">
                    <div className="flex justify-between text-[10px] uppercase tracking-wider text-slate-500">
                      <span>{t('server.population')}</span>
                      <span>
                        {server.players}/{server.maxPlayers}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full ${fill > 85 ? 'bg-danger' : fill > 60 ? 'bg-warn' : 'bg-brand-500'}`} style={{ width: `${fill}%` }} />
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary px-4 py-2 text-xs"
                    disabled={!joinable}
                    onClick={() => {
                      audio.init();
                      audio.uiConfirm();
                      setServer(server);
                    }}
                  >
                    {server.players >= server.maxPlayers ? t('server.full') : server.status === 'ONLINE' ? t('server.connect') : t('server.unavailable')}
                  </button>
                </div>
              </div>
            );
          })}
          {!loading && servers.length === 0 && (
            <p className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-500">
              {t('server.empty', { command: 'npm run db:seed' })}
            </p>
          )}
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {[
            { title: t('server.tip.job.title'), body: t('server.tip.job.body') },
            { title: t('server.tip.car.title'), body: t('server.tip.car.body') },
            { title: t('server.tip.home.title'), body: t('server.tip.home.body') },
          ].map((card) => (
            <div key={card.title} className="rounded-xl border border-white/10 bg-ink-800/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-400">{card.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{card.body}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
