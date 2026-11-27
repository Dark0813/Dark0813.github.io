import { useEffect, useMemo, useState } from 'react';
import type { Appearance, InventoryEntry, ItemCatalogEntry, JobDto, MissionDto, PropertyDto, VehicleCatalogEntry, VehicleDto } from '@city/shared';
import { useAuth } from '../stores/authStore';
import { useFleet } from '../stores/fleetStore';
import { useGame } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import { useWorld } from '../stores/worldStore';
import { api } from '../services/api';
import { netState, realtime } from '../services/realtime';
import { money, dateTime } from '../lib/format';
import { Bar, Empty, Field, Modal, Panel, Row, Spinner, Tabs } from './common';
import { Minimap } from './Minimap';
import { enterInterior, refreshWallet } from '../lib/worldActions';
import { localPlayer } from '../game/state';
import { audio } from '../game/audio/audio';
import { t } from '../i18n';
import { LanguageSwitch } from './LanguageSwitch';

function useAsyncAction() {
  const toast = useGame((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, success?: string) => {
    setBusy(true);
    try {
      await fn();
      if (success) toast(success, 'success');
      return true;
    } catch (err) {
      toast(err instanceof Error ? err.message : t('common.actionFailed'), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run, toast };
}

// ---------------------------------------------------------------
// ESC menu
// ---------------------------------------------------------------

const MENU_ITEMS = [
  { key: 'character', icon: '👤' },
  { key: 'inventory', icon: '🎒' },
  { key: 'jobs', icon: '💼' },
  { key: 'vehicles', icon: '🚗' },
  { key: 'properties', icon: '🏠' },
  { key: 'phone', icon: '📱' },
  { key: 'players', icon: '👥' },
  { key: 'map', icon: '🗺' },
  { key: 'settings', icon: '⚙' },
  { key: 'help', icon: '❔' },
] as const;

export function EscMenu() {
  const menuOpen = useGame((s) => s.menuOpen);
  const setMenu = useGame((s) => s.setMenu);
  const setPanel = useGame((s) => s.setPanel);
  const server = useGame((s) => s.server);
  const reset = useGame((s) => s.reset);
  const logout = useAuth((s) => s.logout);
  const character = useAuth((s) => s.character);

  if (!menuOpen) return null;

  const leaveServer = () => {
    realtime.leave();
    realtime.disconnect();
    reset();
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-md">
      <div className="w-full max-w-4xl animate-fadeIn">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-[0.3em] text-brand-400">{t('menu.brand')}</p>
            <h1 className="font-display text-3xl font-semibold uppercase tracking-wide text-white">{t('menu.title')}</h1>
            <p className="text-xs text-slate-400">
              {t('menu.subtitle', { name: character?.name ?? '', server: server?.name ?? '' })}
            </p>
          </div>
          <button type="button" className="btn" onClick={() => setMenu(false)}>
            {t('menu.resume')}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {MENU_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                audio.uiClick();
                setPanel(item.key);
              }}
              className="panel group flex flex-col items-start gap-1 p-4 text-left transition hover:border-brand-400/50 hover:bg-brand-500/10"
            >
              <span className="text-xl">{item.icon}</span>
              <span className="text-sm font-semibold text-white">{t(`menu.item.${item.key}`)}</span>
              <span className="text-[11px] leading-tight text-slate-500 group-hover:text-slate-400">{t(`menu.item.${item.key}Hint`)}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-ink-900/70 p-3 text-xs text-slate-400">
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={leaveServer}>
              {t('menu.leaveServer')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                await logout();
                leaveServer();
              }}
            >
              {t('menu.signOut')}
            </button>
          </div>
          <div className="flex items-center gap-4 font-mono text-[11px]">
            <span>{t('menu.footer.move')}</span>
            <span>{t('menu.footer.inventory')}</span>
            <span>{t('menu.footer.map')}</span>
            <span>{t('menu.footer.interact')}</span>
            <span>{t('menu.footer.vehicle')}</span>
            <LanguageSwitch />
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------
// Character
// ---------------------------------------------------------------

function CharacterPanel() {
  const character = useAuth((s) => s.character);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  const setCharacter = useAuth((s) => s.setCharacter);
  const close = () => useGame.getState().setPanel(null);
  const { busy, run } = useAsyncAction();
  const [name, setName] = useState(character?.name ?? '');
  const [look, setLook] = useState<Appearance>(character?.appearance ?? {
    skin: '#c68642', shirt: '#2d6cdf', pants: '#26303f', shoes: '#191c22', hair: '#241a12', hat: 'none', build: 'average',
  });

  const save = () =>
    run(async () => {
      const result = await api.players.updateCharacter({ name, appearance: look });
      setCharacter(result.character);
      await refreshProfile();
    }, t('character.updated'));

  const colors: Array<{ key: keyof Appearance; labelKey: string }> = [
    { key: 'skin', labelKey: 'setup.skin' },
    { key: 'shirt', labelKey: 'setup.shirt' },
    { key: 'pants', labelKey: 'setup.pants' },
    { key: 'shoes', labelKey: 'setup.shoes' },
    { key: 'hair', labelKey: 'setup.hair' },
  ];

  return (
    <Panel title={t('character.title')} subtitle={t('character.subtitle')} onClose={close} size="md">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label={t('character.name')}>
            <input className="input" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
          </Field>
          {colors.map(({ key, labelKey }) => (
            <div key={key} className="flex items-center justify-between">
              <span className="text-xs text-slate-400">{t(labelKey)}</span>
              <input
                type="color"
                className="h-8 w-16 cursor-pointer rounded border border-white/10 bg-transparent"
                value={look[key] as string}
                onChange={(e) => setLook((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <Field label={t('setup.hat')}>
              <select className="input" value={look.hat} onChange={(e) => setLook((prev) => ({ ...prev, hat: e.target.value as Appearance['hat'] }))}>
                <option value="none">{t('setup.hat.none')}</option>
                <option value="cap">{t('setup.hat.cap')}</option>
                <option value="beanie">{t('setup.hat.beanie')}</option>
              </select>
            </Field>
            <Field label={t('setup.build')}>
              <select className="input" value={look.build} onChange={(e) => setLook((prev) => ({ ...prev, build: e.target.value as Appearance['build'] }))}>
                <option value="slim">{t('setup.build.slim')}</option>
                <option value="average">{t('setup.build.average')}</option>
                <option value="broad">{t('setup.build.broad')}</option>
              </select>
            </Field>
          </div>
          <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => void save()}>
            {t('character.save')}
          </button>
        </div>

        <div className="space-y-1">
          <Row label={t('character.level')} value={character?.level ?? 1} />
          <Row label={t('character.cash')} value={money(character?.cash ?? 0)} />
          <Row label={t('character.bank')} value={money(character?.bank ?? 0)} />
          <Row label={t('character.job')} value={character?.job?.name ?? t('character.unemployed')} />
          <Row label={t('character.health')} value={`${character?.health ?? 100}%`} />
          <Row label={t('character.walked')} value={`${Math.round(character?.stats?.distanceWalked ?? 0)} m`} />
          <Row label={t('character.driven')} value={`${Math.round(character?.stats?.distanceDriven ?? 0)} m`} />
          <Row label={t('character.missions')} value={character?.stats?.missionsCompleted ?? 0} />
          <Row label={t('character.earned')} value={money(character?.stats?.moneyEarned ?? 0)} tone="ok" />
          <Row label={t('character.spent')} value={money(character?.stats?.moneySpent ?? 0)} tone="warn" />
        </div>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------

function InventoryPanel() {
  const close = () => useGame.getState().setPanel(null);
  const { busy, run, toast } = useAsyncAction();
  const [tab, setTab] = useState<'pockets' | 'market' | 'trades'>('pockets');
  const [items, setItems] = useState<InventoryEntry[]>([]);
  const [catalog, setCatalog] = useState<ItemCatalogEntry[]>([]);
  const [trades, setTrades] = useState<Array<{ id: string; from: string; to: string; itemKey: string; quantity: number; price: number; status: string; incoming: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const [offer, setOffer] = useState({ toName: '', itemKey: '', quantity: 1, price: 0 });

  const load = async () => {
    setLoading(true);
    const [inv, cat, tr] = await Promise.all([
      api.inventory.list().catch(() => []),
      api.inventory.items().catch(() => []),
      api.inventory.trades().catch(() => []),
    ]);
    setItems(inv);
    setCatalog(cat);
    setTrades(tr);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <Panel title={t('inventory.title')} subtitle={t('inventory.subtitle')} onClose={close} size="lg">
      <Tabs
        tabs={[
          { key: 'pockets', label: t('inventory.tab.pockets') },
          { key: 'market', label: t('inventory.tab.market') },
          { key: 'trades', label: t('inventory.tab.trades') },
        ]}
        value={tab}
        onChange={setTab}
      />

      {loading && <Spinner label={t('inventory.loading')} />}

      {tab === 'pockets' && !loading && (
        <div className="grid gap-2 sm:grid-cols-2">
          {items.filter((i) => i.container === 'PERSON').length === 0 && <Empty>{t('inventory.emptyPockets')}</Empty>}
          {items
            .filter((i) => i.container === 'PERSON')
            .map((item) => (
              <div key={item.id} className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold text-white">{item.name}</p>
                    <p className="text-[11px] text-slate-500">{item.category}</p>
                  </div>
                  <span className="chip">×{item.quantity}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{item.description}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className="btn px-2 py-1 text-xs"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const res = await api.inventory.sell(item.itemKey, 1);
                        toast(t('inventory.sold', { amount: money(res.payout) }), 'success');
                        await Promise.all([load(), refreshWallet()]);
                      })
                    }
                  >
                    {t('inventory.sellOne', { amount: money(Math.round(item.price * 0.5)) })}
                  </button>
                  <button type="button" className="btn px-2 py-1 text-xs" onClick={() => setOffer((o) => ({ ...o, itemKey: item.itemKey, quantity: 1 }))}>
                    {t('inventory.offerTrade')}
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {tab === 'market' && !loading && (
        <div className="space-y-2">
          <p className="text-xs text-slate-400">{t('inventory.marketNote')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {catalog.map((item) => (
              <div key={item.key} className="flex items-center justify-between rounded-lg border border-white/10 bg-ink-900/60 p-3">
                <div>
                  <p className="text-sm font-semibold text-white">{item.name}</p>
                  <p className="text-[11px] text-slate-500">{item.description}</p>
                </div>
                <div className="text-right">
                  <p className="mb-1 text-xs font-mono text-emerald-300">{money(item.price)}</p>
                  <button
                    type="button"
                    className="btn px-2 py-1 text-xs"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await api.inventory.buy(item.key, 1);
                        toast(t('inventory.bought', { name: item.name }), 'success');
                        await Promise.all([load(), refreshWallet()]);
                      })
                    }
                  >
                    {t('common.buy')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'trades' && !loading && (
        <div className="space-y-3">
          <div className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t('inventory.newOffer')}</p>
            <div className="grid gap-2 sm:grid-cols-4">
              <input className="input" placeholder={t('inventory.playerName')} value={offer.toName} onChange={(e) => setOffer({ ...offer, toName: e.target.value })} />
              <select className="input" value={offer.itemKey} onChange={(e) => setOffer({ ...offer, itemKey: e.target.value })}>
                <option value="">{t('inventory.selectItem')}</option>
                {items.filter((i) => i.container === 'PERSON').map((i) => (
                  <option key={i.itemKey} value={i.itemKey}>
                    {i.name} (×{i.quantity})
                  </option>
                ))}
              </select>
              <input className="input" type="number" min={1} value={offer.quantity} onChange={(e) => setOffer({ ...offer, quantity: Number(e.target.value) })} />
              <input className="input" type="number" min={0} value={offer.price} onChange={(e) => setOffer({ ...offer, price: Number(e.target.value) })} />
            </div>
            <button
              type="button"
              className="btn btn-primary mt-2 w-full"
              disabled={busy || !offer.toName || !offer.itemKey}
              onClick={() =>
                run(async () => {
                  await api.inventory.offer(offer.toName, offer.itemKey, offer.quantity, offer.price);
                  toast(t('inventory.tradeSent'), 'success');
                  await load();
                })
              }
            >
              {t('inventory.sendOffer')}
            </button>
          </div>

          {trades.length === 0 && <Empty>{t('inventory.noTrades')}</Empty>}
          {trades.map((trade) => (
            <div key={trade.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-ink-900/60 p-3 text-sm">
              <div>
                <p className="text-white">
                  {trade.from} → {trade.to}
                </p>
                <p className="text-[11px] text-slate-500">
                  {trade.itemKey} ×{trade.quantity} · {money(trade.price)} · {trade.status}
                </p>
              </div>
              {trade.incoming && trade.status === 'PENDING' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn btn-primary px-2 py-1 text-xs"
                    onClick={() =>
                      run(async () => {
                        await api.inventory.accept(trade.id);
                        toast(t('inventory.tradeAccepted'), 'success');
                        await Promise.all([load(), refreshWallet()]);
                      })
                    }
                  >
                    {t('common.accept')}
                  </button>
                  <button
                    type="button"
                    className="btn px-2 py-1 text-xs"
                    onClick={() =>
                      run(async () => {
                        await api.inventory.decline(trade.id);
                        await load();
                      })
                    }
                  >
                    {t('common.decline')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------

function JobsPanel() {
  const close = () => useGame.getState().setPanel(null);
  const { busy, run, toast } = useAsyncAction();
  const character = useAuth((s) => s.character);
  const refreshProfile = useAuth((s) => s.refreshProfile);
  const mission = useGame((s) => s.mission);
  const setMission = useGame((s) => s.setMission);
  const [jobs, setJobs] = useState<JobDto[]>([]);
  const [missions, setMissions] = useState<MissionDto[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [jobList, missionList] = await Promise.all([api.jobs.list().catch(() => []), api.jobs.missions().catch(() => [])]);
    setJobs(jobList);
    setMissions(missionList);
    if (missionList[0]) setMission(missionList[0]);
    setLoading(false);
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Panel title={t('jobs.title')} subtitle={t('jobs.subtitle')} onClose={close} size="lg">
      {loading && <Spinner />}
      {character?.job && (
        <div className="mb-3 rounded-lg border border-brand-400/30 bg-brand-500/10 p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-white">{character.job.name}</p>
              <p className="text-[11px] uppercase tracking-wide text-brand-400">{t('jobs.rank', { rank: character.job.rank })}</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary px-2 py-1 text-xs"
                disabled={busy || Boolean(mission)}
                onClick={() =>
                  run(async () => {
                    const res = await api.jobs.start();
                    setMission(res.mission);
                    toast(t('jobs.newJob', { name: res.pickupName }), 'success');
                    await load();
                  })
                }
              >
                {t('jobs.startShift')}
              </button>
              <button
                type="button"
                className="btn px-2 py-1 text-xs"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.jobs.quit();
                    setMission(null);
                    await refreshProfile();
                    await load();
                  }, t('jobs.quitDone'))
                }
              >
                {t('jobs.quit')}
              </button>
            </div>
          </div>
        </div>
      )}

      {missions.length > 0 && (
        <div className="mb-3 space-y-1 rounded-lg border border-white/10 bg-ink-900/60 p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('jobs.activeDispatch')}</p>
          {missions.map((m) => (
            <div key={m.id} className="flex items-center justify-between text-sm">
              <span className="text-slate-200">{m.label}</span>
              <span className="font-mono text-xs text-emerald-300">{money(m.reward)}</span>
            </div>
          ))}
          <button
            type="button"
            className="btn mt-1 w-full py-1 text-xs"
            onClick={() =>
              run(async () => {
                await api.jobs.abandon();
                setMission(null);
                await load();
              }, t('jobs.abandoned'))
            }
          >
            {t('jobs.abandon')}
          </button>
        </div>
      )}

      {!loading && (
        <div className="grid gap-2 sm:grid-cols-2">
          {jobs.map((job) => (
            <div key={job.id} className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-white">{job.name}</p>
                <span className={`chip ${job.category === 'PUBLIC' ? 'border-warn/40 text-warn' : ''}`}>{job.category}</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">{job.description}</p>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>{t('jobs.pay', { amount: money(job.basePay) })}</span>
                <span>{t('jobs.staff', { current: job.employees, max: job.maxSlots })}</span>
              </div>
              <button
                type="button"
                className="btn mt-2 w-full py-1 text-xs"
                disabled={busy || job.assigned || Boolean(character?.job)}
                onClick={() =>
                  run(async () => {
                    await api.jobs.apply(job.key);
                    await Promise.all([refreshProfile(), load()]);
                  }, t('jobs.hired', { name: job.name }))
                }
              >
                {job.assigned ? t('jobs.current') : t('jobs.apply')}
              </button>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------

function VehiclesPanel() {
  const close = () => useGame.getState().setPanel(null);
  const { busy, run } = useAsyncAction();
  const owned = useFleet((s) => s.owned);
  const catalog = useFleet((s) => s.catalog);
  const refresh = useFleet((s) => s.refresh);
  const [color, setColor] = useState('#c0392b');

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = (fn: () => Promise<unknown>, message: string) =>
    run(async () => {
      await fn();
      await Promise.all([refresh(), refreshWallet()]);
    }, message);

  return (
    <Panel title={t('vehicles.title')} subtitle={t('vehicles.subtitle')} onClose={close} size="lg">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t('vehicles.myGarage')}</h3>
      {owned.length === 0 && <Empty>{t('vehicles.empty')}</Empty>}
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        {owned.map((vehicle: VehicleDto) => (
          <div key={vehicle.id} className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-white">{vehicle.modelName}</p>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">{vehicle.plate} · {vehicle.category}</p>
              </div>
              <span className="chip">{vehicle.locked ? t('vehicles.locked') : t('vehicles.unlocked')}</span>
            </div>
            <div className="mt-2 space-y-1">
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>{t('vehicles.fuel')}</span>
                <span>{vehicle.fuel}%</span>
              </div>
              <Bar value={vehicle.fuel} tone={vehicle.fuel < 20 ? 'danger' : 'ok'} />
              <div className="flex justify-between text-[10px] text-slate-400">
                <span>{t('vehicles.condition')}</span>
                <span>{vehicle.condition}%</span>
              </div>
              <Bar value={vehicle.condition} tone={vehicle.condition < 30 ? 'warn' : 'brand'} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <button type="button" className="btn px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.vehicles.lock(vehicle.id), t('vehicles.lockToggled'))}>
                {vehicle.locked ? t('vehicles.unlock') : t('vehicles.lock')}
              </button>
              <button type="button" className="btn px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.vehicles.service(vehicle.id, 'REPAIR'), t('vehicles.repaired'))}>
                {t('vehicles.repair')}
              </button>
              <button type="button" className="btn px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.vehicles.service(vehicle.id, 'REFUEL'), t('vehicles.refueled'))}>
                {t('vehicles.refuel')}
              </button>
              <button
                type="button"
                className="btn px-2 py-1 text-[11px]"
                disabled={busy}
                onClick={() =>
                  act(
                    () =>
                      api.vehicles.park(vehicle.id, {
                        x: localPlayer.position.x,
                        z: localPlayer.position.z,
                        rotationY: localPlayer.rotationY,
                      }),
                    t('vehicles.parked'),
                  )
                }
              >
                {t('vehicles.park')}
              </button>
              <button type="button" className="btn btn-danger px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.vehicles.sell(vehicle.id), t('vehicles.sold'))}>
                {t('vehicles.sell')}
              </button>
            </div>
            <p className="mt-1 text-[10px] text-slate-500">{t('vehicles.driveHint')}</p>
          </div>
        ))}
      </div>

      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('vehicles.showroom')}</h3>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          {t('vehicles.paint')}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-6 w-10 rounded border border-white/10 bg-transparent" />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {catalog.map((model: VehicleCatalogEntry) => (
          <div key={model.key} className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-white">{model.name}</p>
              <span className="font-mono text-xs text-emerald-300">{money(model.price)}</span>
            </div>
            <p className="text-[11px] uppercase tracking-wide text-slate-500">{model.category} · {t('vehicles.seats', { count: model.seats })}</p>
            <p className="mt-1 text-xs text-slate-400">{model.description}</p>
            <div className="mt-1 flex gap-3 text-[10px] text-slate-500">
              <span>{t('vehicles.topSpeed', { speed: Math.round(model.topSpeed * 3.6) })}</span>
              <span>{t('vehicles.accel', { value: model.acceleration })}</span>
              <span>{t('vehicles.handling', { value: model.handling })}</span>
            </div>
            <button
              type="button"
              className="btn btn-primary mt-2 w-full py-1 text-xs"
              disabled={busy}
              onClick={() => act(() => api.vehicles.buy(model.key, color), t('vehicles.bought', { name: model.name }))}
            >
              {t('vehicles.purchase')}
            </button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------
// Properties
// ---------------------------------------------------------------

function PropertiesPanel() {
  const close = () => useGame.getState().setPanel(null);
  const { busy, run } = useAsyncAction();
  const [list, setList] = useState<PropertyDto[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const properties = await api.properties.list().catch(() => []);
    setList(properties);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const act = (fn: () => Promise<unknown>, message: string) =>
    run(async () => {
      await fn();
      await Promise.all([load(), refreshWallet()]);
    }, message);

  return (
    <Panel title={t('properties.title')} subtitle={t('properties.subtitle')} onClose={close} size="lg">
      {loading && <Spinner />}
      {!loading && <div className="grid gap-2 sm:grid-cols-2">
        {list.map((property) => (
          <div key={property.id} className="rounded-lg border border-white/10 bg-ink-900/60 p-3">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-semibold text-white">{property.name}</p>
                <p className="text-[11px] uppercase tracking-wide text-slate-500">{property.type.replace(/_/g, ' ')} · {property.district}</p>
              </div>
              {property.owned && <span className="chip border-ok/40 text-ok">{t('properties.owned')}</span>}
            </div>
            <p className="mt-1 text-xs text-slate-400">{property.description}</p>
            <div className="mt-1 flex justify-between text-xs">
              <span className="font-mono text-emerald-300">{money(property.price)}</span>
              <span className="text-slate-500">{t('properties.rentLine', { amount: money(property.rentPrice), slots: property.storageSlots })}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {!property.owned && property.forSale && (
                <button type="button" className="btn btn-primary px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.properties.buy(property.id), t('properties.bought'))}>
                  {t('common.buy')}
                </button>
              )}
              {!property.owned && property.forRent && (
                <button type="button" className="btn px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.properties.rent(property.id), t('properties.rented'))}>
                  {t('common.rent')}
                </button>
              )}
              {property.owned && (
                <>
                  <button type="button" className="btn px-2 py-1 text-[11px]" onClick={() => enterInterior('APARTMENT')}>
                    {t('properties.enterHome')}
                  </button>
                  <button type="button" className="btn btn-danger px-2 py-1 text-[11px]" disabled={busy} onClick={() => act(() => api.properties.sell(property.id), t('properties.sold'))}>
                    {t('common.sell')}
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>}
    </Panel>
  );
}

// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------

function SettingsPanel() {
  const close = () => useGame.getState().setPanel(null);
  const settings = useSettings();
  const hour = useWorld((s) => s.hour);

  return (
    <Panel title={t('settings.title')} subtitle={t('settings.subtitle')} onClose={close} size="md">
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-ink-900/60 px-3 py-2 text-xs text-slate-300">
          {t('lang.label')}
          <LanguageSwitch />
        </div>
        <div>
          <span className="label">{t('settings.quality')}</span>
          <div className="grid grid-cols-4 gap-2">
            {(['low', 'medium', 'high', 'ultra'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => settings.applyPreset(preset)}
                className={`btn py-2 text-xs uppercase ${settings.preset === preset ? 'btn-primary' : ''}`}
              >
                {t(`settings.preset.${preset}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-ink-900/60 px-3 py-2 text-xs text-slate-300">
            {t('settings.bloom')}
            <input type="checkbox" checked={settings.bloom} onChange={(e) => settings.set({ bloom: e.target.checked })} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-white/10 bg-ink-900/60 px-3 py-2 text-xs text-slate-300">
            {t('settings.shadows')}
            <input type="checkbox" checked={settings.shadows} onChange={(e) => settings.set({ shadows: e.target.checked })} />
          </label>
        </div>

        <Field label={t('settings.resolution', { value: settings.resolutionScale.toFixed(2) })}>
          <input type="range" min={0.6} max={1.6} step={0.05} value={settings.resolutionScale} onChange={(e) => settings.set({ resolutionScale: Number(e.target.value) })} className="w-full" />
        </Field>
        <Field label={t('settings.drawDistance', { value: Math.round(settings.drawDistance) })}>
          <input type="range" min={250} max={1100} step={25} value={settings.drawDistance} onChange={(e) => settings.set({ drawDistance: Number(e.target.value) })} className="w-full" />
        </Field>
        <Field label={t('settings.traffic', { value: Math.round(settings.trafficDensity * 100) })}>
          <input type="range" min={0} max={1} step={0.05} value={settings.trafficDensity} onChange={(e) => settings.set({ trafficDensity: Number(e.target.value) })} className="w-full" />
        </Field>
        <Field label={t('settings.pedestrians', { value: Math.round(settings.pedestrianDensity * 100) })}>
          <input type="range" min={0} max={1} step={0.05} value={settings.pedestrianDensity} onChange={(e) => settings.set({ pedestrianDensity: Number(e.target.value) })} className="w-full" />
        </Field>

        <div className="grid grid-cols-3 gap-2">
          <Field label={t('settings.weather')}>
            <select className="input" value={settings.weather} onChange={(e) => settings.set({ weather: e.target.value as typeof settings.weather })}>
              <option value="clear">{t('settings.weather.clear')}</option>
              <option value="rain">{t('settings.weather.rain')}</option>
              <option value="fog">{t('settings.weather.fog')}</option>
            </select>
          </Field>
          <Field label={t('settings.time', { hour: Math.floor(hour).toString().padStart(2, '0') })}>
            <input type="range" min={0} max={24} step={0.5} value={settings.timeOfDay} onChange={(e) => settings.set({ timeOfDay: Number(e.target.value) })} className="w-full" />
          </Field>
          <Field label={t('settings.master')}>
            <input type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => settings.set({ masterVolume: Number(e.target.value) })} className="w-full" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label={t('settings.music')}>
            <input type="range" min={0} max={1} step={0.05} value={settings.musicVolume} onChange={(e) => settings.set({ musicVolume: Number(e.target.value) })} className="w-full" />
          </Field>
          <Field label={t('settings.effects')}>
            <input type="range" min={0} max={1} step={0.05} value={settings.sfxVolume} onChange={(e) => settings.set({ sfxVolume: Number(e.target.value) })} className="w-full" />
          </Field>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-500">{t('settings.note')}</p>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------
// Players / friends / party / reports
// ---------------------------------------------------------------

function PlayersPanel() {
  const close = () => useGame.getState().setPanel(null);
  const { busy, run, toast } = useAsyncAction();
  const me = useAuth((s) => s.character);
  const [online, setOnline] = useState<Array<{ characterId: string; name: string; serverName: string }>>([]);
  const [friends, setFriends] = useState<Array<{ id: string; characterId: string; name: string; online: boolean; status: string; incoming: boolean }>>([]);
  const [party, setParty] = useState<{ id: string; name: string; leaderId: string; members: Array<{ characterId: string; name: string; online: boolean }> } | null>(null);
  const [friendName, setFriendName] = useState('');
  const [partyName, setPartyName] = useState('');
  const [report, setReport] = useState<{ name: string; category: string; reason: string } | null>(null);

  const load = async () => {
    const [onlineList, friendList, partyData] = await Promise.all([
      api.social.online().catch(() => []),
      api.social.friends().catch(() => []),
      api.social.party().catch(() => null),
    ]);
    setOnline(onlineList);
    setFriends(friendList);
    setParty(partyData);
  };

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <Panel title={t('players.title')} subtitle={t('players.subtitle')} onClose={close} size="lg">
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('players.onlineNow', { count: online.length })}</h3>
            <button type="button" className="btn px-2 py-0.5 text-[10px]" onClick={() => void load()}>
              {t('common.refresh')}
            </button>
          </div>
          <div className="scroll-thin max-h-64 space-y-1 overflow-y-auto pr-1">
            {online.map((player) => (
              <div key={player.characterId} className="flex items-center justify-between rounded border border-white/5 bg-ink-900/50 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                  <span className="text-sm text-white">{player.name}</span>
                  {player.name === me?.name && <span className="chip">{t('common.you')}</span>}
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="btn px-1.5 py-0.5 text-[10px]"
                    onClick={() =>
                      run(async () => {
                        await api.social.addFriend(player.name);
                        await load();
                      }, t('players.friendSent'))
                    }
                  >
                    {t('common.add')}
                  </button>
                  <button type="button" className="btn px-1.5 py-0.5 text-[10px]" onClick={() => setReport({ name: player.name, category: 'CHAT', reason: '' })}>
                    {t('common.report')}
                  </button>
                </div>
              </div>
            ))}
            {online.length === 0 && <Empty>{t('players.emptyOnline')}</Empty>}
          </div>
        </div>

        <div>
          <div className="mb-2 flex gap-1">
            <input className="input py-1 text-xs" placeholder={t('players.addFriendBy')} value={friendName} onChange={(e) => setFriendName(e.target.value)} />
            <button
              type="button"
              className="btn px-2 py-1 text-xs"
              disabled={busy || !friendName}
              onClick={() =>
                run(async () => {
                  await api.social.addFriend(friendName);
                  setFriendName('');
                  await load();
                }, t('players.friendSent'))
              }
            >
              {t('common.add')}
            </button>
          </div>
          <div className="scroll-thin max-h-40 space-y-1 overflow-y-auto pr-1">
            {friends.map((friend) => (
              <div key={friend.id} className="flex items-center justify-between rounded border border-white/5 bg-ink-900/50 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${friend.online ? 'bg-ok' : 'bg-slate-600'}`} />
                  <span className="text-sm text-white">{friend.name}</span>
                  <span className="text-[10px] uppercase text-slate-500">{friend.status.toLowerCase()}</span>
                </div>
                <div className="flex gap-1">
                  {friend.status === 'PENDING' && friend.incoming && (
                    <button
                      type="button"
                      className="btn px-1.5 py-0.5 text-[10px]"
                      onClick={() =>
                        run(async () => {
                          await api.social.acceptFriend(friend.id);
                          await load();
                        }, t('players.friendAdded'))
                      }
                    >
                      {t('common.accept')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn px-1.5 py-0.5 text-[10px]"
                    onClick={() =>
                      run(async () => {
                        await api.social.removeFriend(friend.id);
                        await load();
                      }, t('players.friendRemoved'))
                    }
                  >
                    {t('common.remove')}
                  </button>
                </div>
              </div>
            ))}
            {friends.length === 0 && <Empty>{t('players.noFriends')}</Empty>}
          </div>

          <div className="mt-3 rounded-lg border border-white/10 bg-ink-900/60 p-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('players.party')}</h3>
              {party && (
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[10px]"
                  onClick={() =>
                    run(async () => {
                      await api.social.leaveParty();
                      await load();
                    }, t('players.leftParty'))
                  }
                >
                  {t('common.leave')}
                </button>
              )}
            </div>
            {party ? (
              <div className="mt-1 space-y-0.5">
                <p className="text-sm text-white">{party.name}</p>
                {party.members.map((member) => (
                  <p key={member.characterId} className="text-xs text-slate-400">
                    {member.name} {party.leaderId === member.characterId ? `· ${t('players.leader')}` : ''} {member.online ? `· ${t('players.online')}` : ''}
                  </p>
                ))}
              </div>
            ) : (
              <div className="mt-1 flex gap-1">
                <input className="input py-1 text-xs" placeholder={t('players.partyName')} value={partyName} onChange={(e) => setPartyName(e.target.value)} />
                <button
                  type="button"
                  className="btn px-2 py-1 text-xs"
                  disabled={busy || !partyName}
                  onClick={() =>
                    run(async () => {
                      await api.social.createParty(partyName);
                      setPartyName('');
                      await load();
                    }, t('players.partyCreated'))
                  }
                >
                  {t('common.create')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-slate-500">{t('players.footnote')}</p>

      {report && (
        <Modal
          title={t('players.reportTitle', { name: report.name })}
          onClose={() => setReport(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setReport(null)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  run(async () => {
                    await api.social.report({ targetName: report.name, category: report.category, reason: report.reason });
                    toast(t('players.filed'), 'success');
                    setReport(null);
                  })
                }
              >
                {t('common.submit')}
              </button>
            </>
          }
        >
          <Field label={t('players.category')}>
            <select className="input" value={report.category} onChange={(e) => setReport({ ...report, category: e.target.value })}>
              <option value="CHAT">{t('players.category.CHAT')}</option>
              <option value="CHEATING">{t('players.category.CHEATING')}</option>
              <option value="ABUSE">{t('players.category.ABUSE')}</option>
              <option value="BUG_ABUSE">{t('players.category.BUG_ABUSE')}</option>
              <option value="OTHER">{t('players.category.OTHER')}</option>
            </select>
          </Field>
          <Field label={t('players.happened')}>
            <textarea className="input h-24 resize-none" value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })} />
          </Field>
        </Modal>
      )}
    </Panel>
  );
}

// ---------------------------------------------------------------
// Map and help
// ---------------------------------------------------------------

function MapPanel() {
  const close = () => useGame.getState().setPanel(null);
  const online = netState.players.length;
  return (
    <Panel title={t('map.title')} subtitle={t('map.subtitle', { count: online })} onClose={close} size="lg">
      <div className="flex flex-col gap-4 md:flex-row">
        <div className="rounded-xl border border-white/10 bg-ink-900/60 p-2">
          <Minimap size={420} />
        </div>
        <div className="flex-1 space-y-2 text-sm">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('map.services')}</h3>
          <Row label="City Bank" value={t('map.service.bank')} />
          <Row label="Midnight Motors" value={t('map.service.motors')} />
          <Row label="Skyline Realty" value={t('map.service.realty')} />
          <Row label="City Hall" value={t('map.service.hall')} />
          <Row label="City Hospital" value={t('map.service.hospital')} />
          <Row label="Police HQ" value={t('map.service.police')} />
          <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t('map.districts')}</h3>
          <p className="text-xs leading-relaxed text-slate-400">{t('map.districtsText')}</p>
          <p className="text-xs text-slate-500">{t('map.legend')}</p>
        </div>
      </div>
    </Panel>
  );
}

function HelpPanel() {
  const close = () => useGame.getState().setPanel(null);
  const rows = [
    ['WASD', t('help.move')],
    ['Shift', t('help.sprint')],
    ['Space', t('help.jump')],
    ['Mouse', t('help.look')],
    ['E', t('help.interact')],
    ['F', t('help.vehicle')],
    ['W / S', t('help.throttle')],
    ['A / D', t('help.steer')],
    ['Space', t('help.handbrake')],
    ['H', t('help.horn')],
    ['L', t('help.lights')],
    ['Q / R', t('help.indicators')],
    ['Tab', t('menu.item.inventory')],
    ['M', t('menu.item.map')],
    ['P', t('menu.item.phone')],
    ['Esc', t('menu.title')],
  ];
  return (
    <Panel title={t('help.title')} subtitle={t('help.subtitle')} onClose={close} size="md">
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {rows.map(([key, action]) => (
          <div key={key} className="flex items-center justify-between border-b border-white/5 py-1 text-sm">
            <span className="font-mono text-xs text-brand-400">{key}</span>
            <span className="text-slate-300">{action}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-lg border border-warn/30 bg-warn/5 p-3 text-[11px] leading-relaxed text-amber-200/90">
        <p className="font-semibold uppercase tracking-wide">{t('scope.title')}</p>
        <p className="mt-1">{t('scope.body')}</p>
      </div>
    </Panel>
  );
}

export function PanelHost() {
  const panel = useGame((s) => s.panel);
  switch (panel) {
    case 'character':
      return <CharacterPanel />;
    case 'inventory':
      return <InventoryPanel />;
    case 'jobs':
      return <JobsPanel />;
    case 'vehicles':
      return <VehiclesPanel />;
    case 'properties':
      return <PropertiesPanel />;
    case 'players':
      return <PlayersPanel />;
    case 'map':
      return <MapPanel />;
    case 'settings':
      return <SettingsPanel />;
    case 'help':
      return <HelpPanel />;
    default:
      return null;
  }
}
