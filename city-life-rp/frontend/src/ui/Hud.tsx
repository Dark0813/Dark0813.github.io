import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../stores/authStore';
import { useGame } from '../stores/gameStore';
import { useVehicleHud } from '../stores/vehicleStore';
import { useWorld } from '../stores/worldStore';
import { useSettings } from '../stores/settingsStore';
import { clockFromHours, money } from '../lib/format';
import { netState } from '../services/realtime';
import { api } from '../services/api';
import { t } from '../i18n';
import { Minimap } from './Minimap';
import { ChatPanel } from './ChatPanel';
import { useDesktopLayout } from './useDesktopLayout';

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  const dismiss = useGame((s) => s.dismissToast);
  return (
    <div className="pointer-events-auto absolute left-1/2 top-16 z-30 flex w-[calc(100%-1.5rem)] max-w-[360px] -translate-x-1/2 flex-col gap-1.5 sm:top-4">
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          onClick={() => dismiss(toast.id)}
          className={`animate-fadeIn rounded-lg border px-3 py-2 text-left text-xs backdrop-blur-md ${
            toast.tone === 'error'
              ? 'border-danger/40 bg-danger/15 text-red-200'
              : toast.tone === 'success'
                ? 'border-ok/40 bg-ok/10 text-emerald-200'
                : 'border-white/15 bg-ink-900/85 text-slate-200'
          }`}
        >
          {toast.text}
        </button>
      ))}
    </div>
  );
}

function MissionTracker() {
  const mission = useGame((s) => s.mission);
  const setMission = useGame((s) => s.setMission);
  const toast = useGame((s) => s.toast);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  const [busy, setBusy] = useState(false);
  const [distance, setDistance] = useState(0);
  const [position, setPosition] = useState({ x: 0, z: 0 });

  useEffect(() => {
    if (!mission) return;
    const interval = window.setInterval(async () => {
      const { localPlayer } = await import('../game/state');
      const target = mission.stage === 0 ? mission.origin : mission.destination;
      setDistance(Math.round(Math.hypot(target.x - localPlayer.position.x, target.z - localPlayer.position.z)));
      setPosition({ x: localPlayer.position.x, z: localPlayer.position.z });
    }, 400);
    return () => window.clearInterval(interval);
  }, [mission]);

  const advance = async () => {
    if (!mission || busy) return;
    setBusy(true);
    try {
      const result = await api.jobs.advance(mission.id, position.x, position.z);
      if (result.completed) {
        toast(t('hud.mission.complete', { amount: money(result.reward) }), 'success');
        setMission(null);
        void refreshProfile();
        const wallet = await api.economy.summary();
        useGame.getState().setWallet(wallet);
      } else if (result.stage === 1) {
        toast(t('hud.mission.pickedUp'), 'success');
        setMission({ ...mission, stage: 1, label: t('hud.mission.headToDestination') });
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : t('hud.mission.stepFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!mission) return null;
  return (
    <div className="pointer-events-auto absolute left-1/2 top-24 z-20 w-[340px] -translate-x-1/2 rounded-xl border border-brand-400/30 bg-ink-900/80 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="chip text-brand-400">{mission.jobKey.replace(/_/g, ' ')}</span>
        <span className="text-xs font-semibold text-white">{money(mission.reward)}</span>
      </div>
      <p className="mt-1 text-sm font-medium text-white">{mission.label}</p>
      <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
        <span>{mission.stage === 0 ? t('hud.mission.pickup') : t('hud.mission.destination')}</span>
        <span className="font-mono">{distance}m</span>
      </div>
      <button type="button" className={`btn btn-primary mt-2 w-full py-1.5 text-xs ${distance > 20 ? 'opacity-50' : ''}`} disabled={distance > 20 || busy} onClick={() => void advance()}>
        {mission.stage === 0 ? t('hud.mission.confirmPickup') : t('hud.mission.completeDelivery')}
      </button>
    </div>
  );
}

function Speedometer() {
  const driving = useGame((s) => s.drivingVehicleId);
  const hud = useVehicleHud();
  if (!driving) return null;
  return (
    <div className="pointer-events-none absolute bottom-24 right-6 z-20 w-48 rounded-2xl border border-white/10 bg-ink-900/80 px-4 py-3 backdrop-blur-md">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-display text-3xl font-semibold tabular-nums text-white">{hud.speed}</p>
          <p className="text-[10px] uppercase tracking-widest text-slate-400">km/h</p>
        </div>
        <div className="text-right">
          <p className="font-display text-xl font-semibold text-brand-400">{hud.gear}</p>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('hud.gear')}</p>
        </div>
      </div>
      <div className="mt-2 space-y-1.5">
        <div>
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>{t('hud.fuel')}</span>
            <span>{Math.round(hud.fuel)}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className={`h-full ${hud.fuel < 20 ? 'bg-danger' : 'bg-ok'}`} style={{ width: `${Math.max(0, hud.fuel)}%` }} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-[10px] text-slate-400">
            <span>{t('hud.condition')}</span>
            <span>{Math.round(hud.condition)}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div className={`h-full ${hud.condition < 30 ? 'bg-warn' : 'bg-brand-500'}`} style={{ width: `${Math.max(0, hud.condition)}%` }} />
          </div>
        </div>
      </div>
      <p className="mt-2 truncate text-[10px] uppercase tracking-wider text-slate-500">{hud.modelName} · {hud.plate}</p>
    </div>
  );
}

export function Hud() {
  const desktop = useDesktopLayout();
  const character = useAuth((s) => s.character);
  const role = useAuth((s) => s.user?.role ?? 'PLAYER');
  const wallet = useGame((s) => s.wallet);
  const server = useGame((s) => s.server);
  const playerCount = useGame((s) => s.playerCount);
  const connectState = useGame((s) => s.connectState);
  const nearbyPoi = useGame((s) => s.nearbyPoi);
  const nearbyVehicle = useGame((s) => s.nearbyVehicleId);
  const driving = useGame((s) => s.drivingVehicleId);
  const interior = useGame((s) => s.interior);
  const setPanel = useGame((s) => s.setPanel);
  const setMenu = useGame((s) => s.setMenu);
  const hour = useWorld((s) => s.hour);
  const night = useWorld((s) => s.night);
  const ping = useWorld((s) => s.ping);
  const weather = useSettings((s) => s.weather);
  const [online, setOnline] = useState<string[]>([]);

  useEffect(() => {
    const refresh = async () => {
      const list = await api.social.online().catch(() => []);
      setOnline(list.map((p) => p.name));
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(interval);
  }, []);

  const prompt = useMemo(() => {
    if (interior) return t('hud.prompt.interior');
    if (driving) return t('hud.prompt.driving');
    if (nearbyPoi) return t('hud.prompt.poi', { name: nearbyPoi.name });
    if (nearbyVehicle) return t('hud.prompt.vehicle');
    return t('hud.prompt.default');
  }, [interior, driving, nearbyPoi, nearbyVehicle]);

  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      {/* player card */}
      <div className="pointer-events-auto absolute left-2 top-2 flex items-center gap-2 rounded-2xl border border-white/10 bg-ink-900/80 px-2.5 py-2 backdrop-blur-md sm:left-4 sm:top-4 sm:gap-3 sm:px-4 sm:py-3">
        <div className="hidden h-10 w-10 items-center justify-center rounded-xl bg-brand-500/20 font-display text-lg font-bold text-brand-400 sm:flex">
          {character?.name?.slice(0, 1).toUpperCase() ?? '?'}
        </div>
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-white">{character?.name ?? t('hud.citizen')}</p>
            {role !== 'PLAYER' && <span className="chip border-warn/40 text-warn">{role}</span>}
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="font-mono text-emerald-300">{money(wallet?.cash ?? character?.cash ?? 0)}</span>
            <span className="font-mono text-brand-300">{money(wallet?.bank ?? character?.bank ?? 0)}</span>
            <span className="text-slate-500">LV {character?.level ?? 1}</span>
          </div>
        </div>
        <button type="button" className="btn btn-ghost ml-2 px-2 py-1 text-xs" onClick={() => setMenu(true)}>
          {t('hud.menu')}
        </button>
      </div>

      {/* server / clock */}
      {/* compact status for phones: the full metrics panel needs a wide screen */}
      <div
        className={`pointer-events-auto absolute right-2 top-2 items-center gap-1.5 rounded-xl border border-white/10 bg-ink-900/80 px-2.5 py-1.5 text-[10px] font-semibold text-white backdrop-blur-md ${
          desktop ? 'hidden' : 'flex'
        }`}
      >
        <span>
          {playerCount}/{server?.maxPlayers ?? 30}
        </span>
        <span className="text-slate-600">·</span>
        <span>
          {clockFromHours(hour)} {night > 0.5 ? '☾' : '☀'}
        </span>
      </div>

      <div
        className={`pointer-events-auto absolute right-4 top-4 items-center gap-3 rounded-2xl border border-white/10 bg-ink-900/80 px-4 py-2.5 text-xs backdrop-blur-md ${
          desktop ? 'flex' : 'hidden'
        }`}
      >
        <div>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('hud.server')}</p>
          <p className="font-semibold text-white">{server?.name ?? '—'}</p>
        </div>
        <div className="h-8 w-px bg-white/10" />
        <div>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('hud.players')}</p>
          <p className="font-semibold text-white">
            {playerCount}/{server?.maxPlayers ?? 30}
          </p>
        </div>
        <div className="h-8 w-px bg-white/10" />
        <div>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('hud.localTime')}</p>
          <p className="font-semibold text-white">
            {clockFromHours(hour)} {night > 0.5 ? '☾' : '☀'}
          </p>
        </div>
        <div className="h-8 w-px bg-white/10" />
        <div>
          <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('hud.net')}</p>
          <p className={`font-semibold ${connectState === 'connected' ? 'text-ok' : 'text-warn'}`}>
            {connectState === 'connected' ? `${ping}ms` : connectState}
          </p>
        </div>
        <button type="button" className="btn btn-ghost px-2 py-1" title={t('hud.weather')} onClick={() => useSettings.getState().toggleWeather()}>
          {weather === 'rain' ? '🌧' : weather === 'fog' ? '🌫' : '☀'}
        </button>
      </div>

      <Toasts />
      <MissionTracker />
      <Speedometer />

      {/* interaction prompt */}
      <div className={`absolute bottom-6 left-1/2 -translate-x-1/2 ${desktop ? 'block' : 'hidden'}`}>
        <div className="rounded-full border border-white/10 bg-ink-900/75 px-5 py-2 text-center text-xs text-slate-300 backdrop-blur-md text-shadow-hud">{prompt}</div>
      </div>

      {/* the chat box, minimap and key hints need a keyboard-sized screen */}
      {/* chat + minimap */}
      <div className={`pointer-events-auto absolute bottom-16 left-4 ${desktop ? 'block' : 'hidden'}`}>
        <ChatPanel onlineNames={online} />
      </div>
      <div className={`pointer-events-auto absolute bottom-16 right-4 flex-col items-end gap-2 ${desktop ? 'flex' : 'hidden'}`}>
        <div className="flex gap-2">
          <button type="button" className="btn px-2.5 py-1.5 text-xs" onClick={() => setPanel('players')}>
            {t('hud.players')}
          </button>
          <button type="button" className="btn px-2.5 py-1.5 text-xs" onClick={() => setPanel('map')}>
            {t('hud.map')}
          </button>
        </div>
        <Minimap onOpen={() => setPanel('map')} />
      </div>

      <div className={`absolute right-4 top-24 flex-col items-end gap-1 text-[10px] uppercase tracking-widest text-slate-500 ${desktop ? 'flex' : 'hidden'}`}>
        <span>{server?.region ?? 'EU'}</span>
        {netState.selfCharacterId && <span className="text-slate-600">id {netState.selfCharacterId.slice(0, 6)}</span>}
      </div>
    </div>
  );
}
