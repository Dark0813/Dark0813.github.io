import { useEffect, useState } from 'react';
import type { AnnouncementDto, TransactionDto, VehicleDto } from '@city/shared';
import { useAuth } from '../stores/authStore';
import { useFleet } from '../stores/fleetStore';
import { useGame } from '../stores/gameStore';
import { useSettings } from '../stores/settingsStore';
import { api } from '../services/api';
import { useVehicleHud } from '../stores/vehicleStore';
import { netState, realtime } from '../services/realtime';
import { money, timeAgo } from '../lib/format';
import { t } from '../i18n';
import { Empty, Field, Row, Spinner } from './common';
import { Minimap } from './Minimap';
import { LanguageSwitch } from './LanguageSwitch';
import { refreshWallet } from '../lib/worldActions';

type AppKey = 'home' | 'bank' | 'messages' | 'contacts' | 'map' | 'vehicles' | 'property' | 'jobs' | 'news' | 'settings';

const APPS: Array<{ key: AppKey; labelKey: string; icon: string; tint: string }> = [
  { key: 'bank', labelKey: 'phone.app.bank', icon: '🏦', tint: 'from-emerald-500/30' },
  { key: 'messages', labelKey: 'phone.app.messages', icon: '💬', tint: 'from-sky-500/30' },
  { key: 'contacts', labelKey: 'phone.app.contacts', icon: '📇', tint: 'from-indigo-500/30' },
  { key: 'map', labelKey: 'phone.app.map', icon: '🗺', tint: 'from-teal-500/30' },
  { key: 'vehicles', labelKey: 'phone.app.vehicles', icon: '🚗', tint: 'from-amber-500/30' },
  { key: 'property', labelKey: 'phone.app.property', icon: '🏠', tint: 'from-orange-500/30' },
  { key: 'jobs', labelKey: 'phone.app.jobs', icon: '💼', tint: 'from-violet-500/30' },
  { key: 'news', labelKey: 'phone.app.news', icon: '📰', tint: 'from-rose-500/30' },
  { key: 'settings', labelKey: 'phone.app.settings', icon: '⚙️', tint: 'from-slate-500/30' },
];

type Msg = { id: string; senderName: string; recipientName: string; body: string; createdAt: string; read: boolean; incoming: boolean };

export function Phone() {
  const close = () => useGame.getState().setPanel(null);
  const setPanel = useGame((s) => s.setPanel);
  const toast = useGame((s) => s.toast);
  const character = useAuth((s) => s.character);
  const wallet = useGame((s) => s.wallet);
  const owned = useFleet((s) => s.owned);
  const refreshFleet = useFleet((s) => s.refresh);
  const settings = useSettings();
  const vehicleHud = useVehicleHud();
  const [app, setApp] = useState<AppKey>('home');
  const [transactions, setTransactions] = useState<Array<TransactionDto & { currency: string }>>([]);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDto[]>([]);
  const [contacts, setContacts] = useState<Array<{ name: string; online: boolean }>>([]);
  const [amount, setAmount] = useState('');
  const [transferTo, setTransferTo] = useState('');
  const [smsTo, setSmsTo] = useState('');
  const [smsBody, setSmsBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void refreshWallet();
    void refreshFleet();
    const interval = window.setInterval(() => void refreshWallet(), 20_000);
    return () => window.clearInterval(interval);
  }, [refreshFleet]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      if (app === 'bank') {
        const rows = await api.economy.transactions(1).catch(() => null);
        setTransactions(rows?.rows ?? []);
      } else if (app === 'messages') {
        const rows = await api.social.messages().catch(() => []);
        setMessages(rows);
        void api.social.markRead().catch(() => undefined);
      } else if (app === 'news') {
        setAnnouncements(await api.social.announcements().catch(() => []));
      } else if (app === 'contacts') {
        const [friends, online] = await Promise.all([api.social.friends().catch(() => []), api.social.online().catch(() => [])]);
        const merged = new Map<string, boolean>();
        friends.filter((f) => f.status === 'ACCEPTED').forEach((f) => merged.set(f.name, f.online));
        online.forEach((o) => merged.set(o.name, true));
        setContacts([...merged.entries()].map(([name, online]) => ({ name, online })));
      }
      setLoading(false);
    };
    if (app !== 'home') void load();
  }, [app]);

  const action = async (fn: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await fn();
      toast(success, 'success');
      await refreshWallet();
    } catch (err) {
      toast(err instanceof Error ? err.message : t('common.actionFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const parseAmount = () => {
    const value = Math.floor(Number(amount));
    if (!Number.isFinite(value) || value <= 0) {
      toast(t('phone.enterAmount'), 'error');
      return null;
    }
    return value;
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="relative h-[660px] w-[350px] animate-fadeIn rounded-[36px] border border-white/15 bg-ink-900 p-3 shadow-hud">
        <div className="mx-auto mb-2 h-1.5 w-20 rounded-full bg-white/20" />
        <div className="flex h-[600px] flex-col overflow-hidden rounded-[26px] border border-white/10 bg-ink-800">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[10px] uppercase tracking-widest text-slate-400">
            <span>CityMobile 5G</span>
            <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>

          <div className="scroll-thin flex-1 overflow-y-auto p-3">
            {app === 'home' && (
              <div>
                <div className="mb-3 rounded-xl bg-gradient-to-br from-brand-500/30 to-ink-700 p-3">
                  <p className="text-[10px] uppercase tracking-widest text-brand-400">{t('phone.wallet')}</p>
                  <p className="font-display text-2xl font-semibold text-white">{money(wallet?.cash ?? character?.cash ?? 0)}</p>
                  <p className="text-xs text-slate-400">{t('phone.bankLine', { amount: money(wallet?.bank ?? character?.bank ?? 0) })}</p>
                  {vehicleHud.modelName && (
                    <p className="mt-1 text-[10px] uppercase tracking-wider text-slate-500">
                      {t('phone.driving', { model: vehicleHud.modelName, speed: vehicleHud.speed })}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {APPS.map((entry) => (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => setApp(entry.key)}
                      className={`flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-gradient-to-b ${entry.tint} to-transparent p-2 text-center transition hover:border-brand-400/40`}
                    >
                      <span className="text-lg">{entry.icon}</span>
                      <span className="text-[10px] font-medium leading-tight text-slate-200">{t(entry.labelKey)}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[10px] leading-relaxed text-slate-500">{t('phone.phoneNote')}</p>
              </div>
            )}

            {app !== 'home' && (
              <button type="button" className="mb-2 text-[11px] text-brand-400" onClick={() => setApp('home')}>
                {t('phone.home')}
              </button>
            )}

            {loading && <Spinner label={t('common.loading')} />}

            {app === 'bank' && !loading && (
              <div className="space-y-2">
                <div className="rounded-lg border border-white/10 bg-ink-900/60 p-2">
                  <Row label={t('phone.cash')} value={money(wallet?.cash ?? 0)} />
                  <Row label={t('phone.bank')} value={money(wallet?.bank ?? 0)} />
                  <Row label={t('phone.loan')} value={money(wallet?.loanRemaining ?? 0)} tone={wallet?.loanRemaining ? 'warn' : undefined} />
                </div>
                <input className="input" type="number" placeholder={t('phone.amount')} value={amount} onChange={(e) => setAmount(e.target.value)} />
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn py-1 text-xs" disabled={busy} onClick={() => { const v = parseAmount(); if (v) void action(() => api.economy.deposit(v), t('phone.deposited')); }}>
                    {t('phone.deposit')}
                  </button>
                  <button type="button" className="btn py-1 text-xs" disabled={busy} onClick={() => { const v = parseAmount(); if (v) void action(() => api.economy.withdraw(v), t('phone.withdrawn')); }}>
                    {t('phone.withdraw')}
                  </button>
                </div>
                <input className="input" placeholder={t('phone.recipient')} value={transferTo} onChange={(e) => setTransferTo(e.target.value)} />
                <button
                  type="button"
                  className="btn w-full py-1 text-xs"
                  disabled={busy || !transferTo}
                  onClick={() => {
                    const v = parseAmount();
                    if (v) void action(() => api.economy.transfer(transferTo, v), t('phone.transferDone', { amount: money(v), name: transferTo }));
                  }}
                >
                  {t('phone.transfer')}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className="btn py-1 text-xs" disabled={busy} onClick={() => void action(() => api.economy.loan(5000), t('phone.loanApproved'))}>
                    {t('phone.borrow')}
                  </button>
                  <button type="button" className="btn py-1 text-xs" disabled={busy} onClick={() => void action(() => api.economy.repay(5000), t('phone.loanRepaid'))}>
                    {t('phone.repay')}
                  </button>
                </div>
                <div className="mt-1 space-y-1">
                  <p className="text-[10px] uppercase tracking-widest text-slate-500">{t('phone.recent')}</p>
                  {transactions.slice(0, 8).map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">{tx.type.replace(/_/g, ' ')}</span>
                      <span className={tx.type.includes('OUT') || tx.type === 'WITHDRAW' || tx.type === 'PURCHASE' ? 'text-danger' : 'text-ok'}>
                        {money(tx.amount)}
                      </span>
                    </div>
                  ))}
                  {transactions.length === 0 && <p className="text-[11px] text-slate-500">{t('phone.noTransactions')}</p>}
                </div>
              </div>
            )}

            {app === 'messages' && !loading && (
              <div className="space-y-2">
                <div className="space-y-1">
                  {messages.length === 0 && <Empty>{t('phone.noMessages')}</Empty>}
                  {messages.slice(0, 20).map((msg) => (
                    <div key={msg.id} className={`rounded-lg border p-2 text-[11px] ${msg.incoming ? 'border-white/10 bg-ink-900/70' : 'border-brand-400/30 bg-brand-500/10'}`}>
                      <div className="flex justify-between">
                        <span className="font-semibold text-white">{msg.incoming ? msg.senderName : `→ ${msg.recipientName}`}</span>
                        <span className="text-[9px] text-slate-500">{timeAgo(msg.createdAt)}</span>
                      </div>
                      <p className="text-slate-300">{msg.body}</p>
                    </div>
                  ))}
                </div>
                <input className="input" placeholder={t('phone.toPlayer')} value={smsTo} onChange={(e) => setSmsTo(e.target.value)} />
                <textarea className="input h-16 resize-none" placeholder={t('phone.message')} value={smsBody} onChange={(e) => setSmsBody(e.target.value)} />
                <button
                  type="button"
                  className="btn btn-primary w-full py-1 text-xs"
                  disabled={busy || !smsTo || !smsBody}
                  onClick={() =>
                    void action(async () => {
                      await api.social.sendMessage(smsTo, smsBody);
                      setSmsBody('');
                      setMessages(await api.social.messages());
                    }, t('phone.sent'))
                  }
                >
                  {t('phone.send')}
                </button>
              </div>
            )}

            {app === 'contacts' && !loading && (
              <div className="space-y-1">
                {contacts.length === 0 && <Empty>{t('phone.noContacts')}</Empty>}
                {contacts.map((contact) => (
                  <div key={contact.name} className="flex items-center justify-between rounded border border-white/10 bg-ink-900/60 px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 rounded-full ${contact.online ? 'bg-ok' : 'bg-slate-600'}`} />
                      <span className="text-xs text-white">{contact.name}</span>
                    </div>
                    <button type="button" className="btn px-1.5 py-0.5 text-[10px]" onClick={() => { setApp('messages'); setSmsTo(contact.name); }}>
                      SMS
                    </button>
                  </div>
                ))}
              </div>
            )}

            {app === 'map' && (
              <div className="space-y-2">
                <Minimap size={300} />
                <div className="text-[11px] text-slate-400">{t('phone.mapNote', { count: netState.players.length })}</div>
                <button type="button" className="btn w-full py-1 text-xs" onClick={() => setPanel('map')}>
                  {t('phone.openFullMap')}
                </button>
              </div>
            )}

            {app === 'vehicles' && (
              <div className="space-y-2">
                {owned.length === 0 && <Empty>{t('phone.noVehicles')}</Empty>}
                {owned.map((vehicle: VehicleDto) => (
                  <div key={vehicle.id} className="rounded border border-white/10 bg-ink-900/60 p-2 text-[11px]">
                    <div className="flex justify-between">
                      <span className="font-semibold text-white">{vehicle.modelName}</span>
                      <span className="text-slate-500">{vehicle.plate}</span>
                    </div>
                    <p className="text-slate-400">
                      {t('phone.vehicleLine', {
                        fuel: vehicle.fuel,
                        condition: vehicle.condition,
                        lock: vehicle.locked ? t('vehicles.locked') : t('vehicles.unlocked'),
                      })}
                    </p>
                  </div>
                ))}
                <button type="button" className="btn w-full py-1 text-xs" onClick={() => setPanel('vehicles')}>
                  {t('phone.openGarage')}
                </button>
              </div>
            )}

            {app === 'property' && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">{t('phone.propertyNote')}</p>
                <button type="button" className="btn w-full py-1 text-xs" onClick={() => setPanel('properties')}>
                  {t('phone.openRealEstate')}
                </button>
              </div>
            )}

            {app === 'jobs' && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">{t('phone.jobsNote')}</p>
                <button type="button" className="btn w-full py-1 text-xs" onClick={() => setPanel('jobs')}>
                  {t('phone.openEmployment')}
                </button>
              </div>
            )}

            {app === 'news' && !loading && (
              <div className="space-y-2">
                {announcements.length === 0 && <Empty>{t('phone.noNews')}</Empty>}
                {announcements.map((news) => (
                  <div key={news.id} className="rounded-lg border border-white/10 bg-ink-900/60 p-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-white">{news.title}</p>
                      <span className={`chip ${news.level === 'URGENT' ? 'border-danger/40 text-danger' : news.level === 'MAINTENANCE' ? 'border-warn/40 text-warn' : ''}`}>{news.level}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{news.body}</p>
                    <p className="mt-1 text-[9px] uppercase tracking-widest text-slate-600">{timeAgo(news.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}

            {app === 'settings' && (
              <div className="space-y-2 text-[11px] text-slate-300">
                <div className="flex items-center justify-between rounded border border-white/10 bg-ink-900/60 px-2 py-1.5">
                  <span>{t('lang.label')}</span>
                  <LanguageSwitch />
                </div>
                <Field label={t('settings.master')}>
                  <input type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => settings.set({ masterVolume: Number(e.target.value) })} className="w-full" />
                </Field>
                <Field label={t('settings.effects')}>
                  <input type="range" min={0} max={1} step={0.05} value={settings.sfxVolume} onChange={(e) => settings.set({ sfxVolume: Number(e.target.value) })} className="w-full" />
                </Field>
                <button type="button" className="btn w-full py-1 text-xs" onClick={() => setPanel('settings')}>
                  {t('phone.graphics')}
                </button>
                <button
                  type="button"
                  className="btn w-full py-1 text-xs"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await realtime.chat('GLOBAL', t('phone.checkin'));
                      toast(t('phone.connected'), 'success');
                    } catch {
                      toast(t('phone.notConnected'), 'error');
                    }
                    setBusy(false);
                  }}
                >
                  {t('phone.testConnection')}
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-white/10 p-2 text-center">
            <button type="button" className="btn w-full py-1 text-xs" onClick={close}>
              {t('phone.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
