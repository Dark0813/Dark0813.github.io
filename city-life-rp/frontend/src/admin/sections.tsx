import { useMemo, useState } from 'react';
import type { AdminOverview, TimeSeriesPoint } from '@city/shared';
import { api } from '../services/api';
import { dateTime, money, timeAgo } from '../lib/format';
import { AdminModal, Badge, BarList, DataTable, Field, LineChart, Pagination, Section, StatCard, Toggle, useApi, type Column } from './components';

type Row = Record<string, any>;

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

function statusTone(status: string): 'ok' | 'warn' | 'bad' | 'info' | 'default' {
  if (status === 'ACTIVE' || status === 'ONLINE' || status === 'RESOLVED' || status === 'ACCEPTED') return 'ok';
  if (status === 'SUSPENDED' || status === 'MAINTENANCE' || status === 'PENDING' || status === 'REVIEWING') return 'warn';
  if (status === 'BANNED' || status === 'OFFLINE' || status === 'REJECTED') return 'bad';
  if (status === 'OPEN') return 'info';
  return 'default';
}

// ---------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------

export function DashboardSection() {
  const [metric, setMetric] = useState<'registrations' | 'logins' | 'transactions'>('registrations');
  const [days, setDays] = useState(14);
  const overview = useApi<AdminOverview>(() => api.admin.overview(), []);
  const series = useApi<TimeSeriesPoint[]>(() => api.admin.timeseries(metric, days), [metric, days]);
  const reports = useApi<{ rows: Row[] }>(() => api.admin.reports('OPEN', 1), []);
  const audit = useApi<{ rows: Row[] }>(() => api.admin.audit('', 1), []);

  const data = overview.data;

  return (
    <Section
      title="City overview"
      subtitle="Live counters straight from PostgreSQL and the running game rooms"
      actions={
        <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => void overview.reload()}>
          Refresh
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total accounts" value={data?.totalUsers ?? '—'} hint={`${data?.registeredToday ?? 0} registered today`} />
        <StatCard label="Online now" value={data?.onlineNow ?? '—'} hint={`${data?.activeToday ?? 0} active today`} tone="good" />
        <StatCard label="Active servers" value={data?.activeServers ?? '—'} hint={`${data?.playersPerServer.length ?? 0} configured`} />
        <StatCard label="Banned / suspended" value={data?.bannedAccounts ?? '—'} hint={`${data?.openReports ?? 0} open reports`} tone={data && data.bannedAccounts > 0 ? 'warn' : 'default'} />
        <StatCard label="Money in circulation" value={money(data?.totalMoney ?? 0)} hint="cash + bank across all accounts" />
        <StatCard label="Volume today" value={money(data?.transactionVolumeToday ?? 0)} hint="sum of ledger entries" />
        <StatCard label="Vehicles owned" value={data?.totalVehicles ?? '—'} hint="registered in the database" />
        <StatCard label="Properties" value={data?.totalProperties ?? '—'} hint="listings and owned homes" />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Time series</p>
              <h3 className="text-sm font-semibold text-white">
                {metric === 'registrations' ? 'New accounts' : metric === 'logins' ? 'Sign-ins' : 'Economic volume'}
              </h3>
            </div>
            <div className="flex gap-1">
              {(['registrations', 'logins', 'transactions'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMetric(key)}
                  className={`btn px-2 py-1 text-[10px] uppercase ${metric === key ? 'btn-primary' : ''}`}
                >
                  {key === 'registrations' ? 'Signups' : key === 'logins' ? 'Logins' : 'Volume'}
                </button>
              ))}
              {[7, 14, 30].map((value) => (
                <button key={value} type="button" onClick={() => setDays(value)} className={`btn px-2 py-1 text-[10px] ${days === value ? 'btn-primary' : ''}`}>
                  {value}d
                </button>
              ))}
            </div>
          </div>
          {series.data ? <LineChart data={series.data} accent={metric === 'transactions' ? '#f1c40f' : '#2aa8f2'} /> : <p className="text-xs text-slate-500">Loading chart…</p>}
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Players per server</p>
          <BarList
            items={(data?.playersPerServer ?? []).map((server) => ({
              label: server.name,
              value: server.players,
              max: server.maxPlayers,
              hint: `${server.players}/${server.maxPlayers} · ${server.status}`,
            }))}
          />
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Open reports</p>
            <span className="text-[10px] text-slate-500">{reports.data?.rows.length ?? 0} pending</span>
          </div>
          <DataTable
            loading={reports.loading}
            rows={reports.data?.rows ?? []}
            empty="No open reports"
            columns={[
              { key: 'target', header: 'Target', render: (row) => <span className="text-white">{row.targetName}</span> },
              { key: 'category', header: 'Category', render: (row) => row.category },
              { key: 'when', header: 'Filed', render: (row) => timeAgo(row.createdAt) },
            ]}
          />
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Recent admin activity</p>
          <DataTable
            loading={audit.loading}
            rows={(audit.data?.rows ?? []).slice(0, 8)}
            empty="No admin actions yet"
            columns={[
              { key: 'admin', header: 'Admin', render: (row) => <span className="text-white">{row.adminNickname}</span> },
              { key: 'action', header: 'Action', render: (row) => <code className="text-[10px] text-brand-300">{row.action}</code> },
              { key: 'when', header: 'When', render: (row) => timeAgo(row.createdAt) },
            ]}
          />
        </div>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------
// Players
// ---------------------------------------------------------------

export function PlayersSection() {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<string | null>(null);
  const players = useApi<{ rows: Row[]; total: number; pageSize: number }>(() => api.admin.players(query, page, status), [query, page, status]);

  const columns: Column<Row>[] = [
    {
      key: 'player',
      header: 'Citizen',
      render: (row) => (
        <div>
          <p className="font-medium text-white">{row.characterName ?? row.nickname}</p>
          <p className="text-[10px] text-slate-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <Badge tone={row.role === 'PLAYER' ? 'default' : 'warn'}>{row.role}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex items-center gap-1">
          <Badge tone={statusTone(row.status)}>{row.status}</Badge>
          {row.online && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="online" />}
        </div>
      ),
    },
    { key: 'cash', header: 'Cash', render: (row) => <span className="font-mono">{money(row.cash)}</span> },
    { key: 'bank', header: 'Bank', render: (row) => <span className="font-mono">{money(row.bank)}</span> },
    { key: 'job', header: 'Job', render: (row) => row.jobName ?? <span className="text-slate-600">—</span> },
    { key: 'created', header: 'Joined', render: (row) => dateTime(row.createdAt) },
    { key: 'login', header: 'Last login', render: (row) => (row.lastLoginAt ? timeAgo(row.lastLoginAt) : 'never') },
  ];

  return (
    <Section
      title="Player management"
      subtitle="Search, inspect and moderate accounts. Every action is written to the audit log."
      actions={
        <>
          <input className="input w-56 py-1.5 text-xs" placeholder="Nickname, email, id…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
          <select className="input w-32 py-1.5 text-xs" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
            <option value="">All status</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="BANNED">Banned</option>
          </select>
        </>
      }
    >
      <DataTable columns={columns} rows={players.data?.rows ?? []} loading={players.loading} onRowClick={(row) => setDetailId(row.id)} />
      <Pagination page={page} pageSize={players.data?.pageSize ?? 20} total={players.data?.total ?? 0} onPage={setPage} />

      {detailId && <PlayerDetail id={detailId} onClose={() => setDetailId(null)} onChanged={() => void players.reload()} />}
    </Section>
  );
}

function PlayerDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const detail = useApi<Row>(() => api.admin.player(id), [id]);
  const action = useAction();
  const [modal, setModal] = useState<null | 'ban' | 'unban' | 'kick' | 'edit'>(null);
  const [form, setForm] = useState({ type: 'TEMPORARY', hours: 24, reason: '', nickname: '', characterName: '', adminNote: '' });

  const player = detail.data?.player;
  const character = detail.data?.character;

  const run = async (fn: () => Promise<unknown>) => {
    const ok = await action.run(fn);
    if (ok) {
      setModal(null);
      await detail.reload();
      onChanged();
    }
  };

  return (
    <AdminModal title={`Player · ${player?.characterName ?? player?.nickname ?? id}`} onClose={onClose} wide>
      {detail.loading && <p className="text-xs text-slate-500">Loading…</p>}
      {detail.error && <p className="text-xs text-red-300">{detail.error}</p>}
      {player && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-4">
            <StatCard label="Cash" value={money(player.cash)} />
            <StatCard label="Bank" value={money(player.bank)} />
            <StatCard label="Status" value={player.status} tone={player.status === 'ACTIVE' ? 'good' : 'bad'} />
            <StatCard label="Online" value={player.online ? 'yes' : 'no'} tone={player.online ? 'good' : 'default'} />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs">
              <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Account</p>
              <p className="text-slate-300">{player.email}</p>
              <p className="text-slate-500">role {player.role} · joined {dateTime(player.createdAt)}</p>
              <p className="text-slate-500">last login {player.lastLoginAt ? dateTime(player.lastLoginAt) : 'never'}</p>
              <p className="text-slate-500">id {player.id}</p>
              <p className="text-slate-500">account {player.accountId ?? '—'}</p>
              {detail.data?.adminNote && <p className="mt-1 rounded bg-amber-500/10 p-1 text-amber-200">note: {detail.data.adminNote}</p>}
            </div>
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs">
              <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Character</p>
              {character ? (
                <>
                  <p className="text-slate-300">{character.name} · level {character.level}</p>
                  <p className="text-slate-500">job {character.job?.name ?? 'unemployed'}</p>
                  <p className="text-slate-500">position {character.position.x.toFixed(1)}, {character.position.z.toFixed(1)}</p>
                  <p className="text-slate-500">missions {character.stats?.missionsCompleted ?? 0} · earned {money(character.stats?.moneyEarned ?? 0)}</p>
                  <p className="text-slate-500">health {character.health}%</p>
                </>
              ) : (
                <p className="text-slate-500">No character created.</p>
              )}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Vehicles ({detail.data?.vehicles?.length ?? 0})</p>
              <div className="space-y-1">
                {(detail.data?.vehicles ?? []).map((vehicle: Row) => (
                  <div key={vehicle.id} className="flex justify-between rounded border border-white/5 px-2 py-1 text-xs">
                    <span className="text-slate-300">{vehicle.modelName}</span>
                    <span className="text-slate-500">{vehicle.plate}</span>
                  </div>
                ))}
                {(detail.data?.vehicles ?? []).length === 0 && <p className="text-xs text-slate-600">None</p>}
              </div>
            </div>
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Properties ({detail.data?.properties?.length ?? 0})</p>
              <div className="space-y-1">
                {(detail.data?.properties ?? []).map((property: Row) => (
                  <div key={property.id} className="flex justify-between rounded border border-white/5 px-2 py-1 text-xs">
                    <span className="text-slate-300">{property.name}</span>
                    <span className="text-slate-500">{property.type}</span>
                  </div>
                ))}
                {(detail.data?.properties ?? []).length === 0 && <p className="text-xs text-slate-600">None</p>}
              </div>
            </div>
          </div>

          <div>
            <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Recent transactions</p>
            <DataTable<Row>
              rows={(detail.data?.transactions ?? []).slice(0, 8)}
              empty="No transactions"
              columns={[
                { key: 'type', header: 'Type', render: (row) => row.type },
                { key: 'amount', header: 'Amount', render: (row) => <span className="font-mono">{money(row.amount)}</span> },
                { key: 'after', header: 'Balance after', render: (row) => <span className="font-mono">{money(row.balanceAfter)}</span> },
                { key: 'when', header: 'When', render: (row) => dateTime(row.createdAt) },
              ]}
            />
          </div>

          <div>
            <p className="mb-1 text-[10px] uppercase tracking-widest text-slate-500">Moderation history</p>
            <DataTable<Row>
              rows={detail.data?.bans ?? []}
              empty="No bans on record"
              columns={[
                { key: 'type', header: 'Type', render: (row) => <Badge tone={row.type === 'PERMANENT' ? 'bad' : 'warn'}>{row.type}</Badge> },
                { key: 'reason', header: 'Reason', render: (row) => row.reason },
                { key: 'created', header: 'Issued', render: (row) => dateTime(row.createdAt) },
                { key: 'lifted', header: 'Lifted', render: (row) => (row.liftedAt ? dateTime(row.liftedAt) : '—') },
              ]}
            />
          </div>

          {action.error && <p className="rounded border border-red-500/40 bg-red-500/10 px-2 py-1 text-xs text-red-200">{action.error}</p>}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-danger px-3 py-1.5 text-xs" onClick={() => setModal('ban')}>
              Ban / suspend
            </button>
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => setModal('unban')}>
              Lift restriction
            </button>
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => setModal('kick')}>
              Kick from server
            </button>
            <button
              type="button"
              className="btn px-3 py-1.5 text-xs"
              onClick={() => void run(() => api.admin.forceLogout(player.id))}
            >
              Force logout
            </button>
            <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => setModal('edit')}>
              Rename / note
            </button>
          </div>
        </div>
      )}

      {modal === 'ban' && player && (
        <AdminModal
          title="Restrict account"
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={action.busy || form.reason.trim().length < 3}
                onClick={() =>
                  void run(async () => {
                    await api.admin.ban(player.id, {
                      type: form.type as 'TEMPORARY' | 'PERMANENT',
                      reason: form.reason,
                      hours: form.type === 'TEMPORARY' ? Number(form.hours) : undefined,
                    });
                  })
                }
              >
                Apply restriction
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Restriction type">
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="TEMPORARY">Temporary suspension</option>
                <option value="PERMANENT">Permanent ban</option>
              </select>
            </Field>
            {form.type === 'TEMPORARY' && (
              <Field label="Duration (hours)">
                <input className="input" type="number" min={1} max={8760} value={form.hours} onChange={(e) => setForm({ ...form, hours: Number(e.target.value) })} />
              </Field>
            )}
            <Field label="Reason (stored in the audit log)">
              <textarea className="input h-20 resize-none" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            <p className="text-[11px] text-slate-500">Active sessions are revoked and the player is disconnected immediately.</p>
          </div>
        </AdminModal>
      )}

      {modal === 'unban' && player && (
        <AdminModal
          title="Lift restriction"
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={action.busy || form.reason.trim().length < 3} onClick={() => void run(() => api.admin.unban(player.id, form.reason))}>
                Restore access
              </button>
            </>
          }
        >
          <Field label="Reason">
            <textarea className="input h-20 resize-none" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
        </AdminModal>
      )}

      {modal === 'kick' && player && (
        <AdminModal
          title="Kick from server"
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" disabled={action.busy || form.reason.trim().length < 3} onClick={() => void run(() => api.admin.kick(player.id, form.reason))}>
                Kick
              </button>
            </>
          }
        >
          <Field label="Reason shown to the player">
            <textarea className="input h-20 resize-none" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
        </AdminModal>
      )}

      {modal === 'edit' && player && (
        <AdminModal
          title="Rename / note"
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3}
                onClick={() =>
                  void run(() =>
                    api.admin.updatePlayer(player.id, {
                      nickname: form.nickname || undefined,
                      characterName: form.characterName || undefined,
                      adminNote: form.adminNote || undefined,
                      reason: form.reason,
                    }),
                  )
                }
              >
                Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Account nickname">
              <input className="input" value={form.nickname} placeholder={player.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
            </Field>
            <Field label="Character name">
              <input className="input" value={form.characterName} placeholder={player.characterName ?? ''} onChange={(e) => setForm({ ...form, characterName: e.target.value })} />
            </Field>
            <Field label="Admin note">
              <textarea className="input h-20 resize-none" value={form.adminNote} onChange={(e) => setForm({ ...form, adminNote: e.target.value })} />
            </Field>
            <Field label="Reason (required)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
          </div>
        </AdminModal>
      )}
    </AdminModal>
  );
}

// ---------------------------------------------------------------
// Economy
// ---------------------------------------------------------------

export function EconomySection() {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const ledger = useApi<{ rows: Row[]; total: number; pageSize: number }>(() => api.admin.transactions(query, page), [query, page]);
  const suspicious = useApi<Row[]>(() => api.admin.suspicious(), []);
  const overview = useApi<AdminOverview>(() => api.admin.overview(), []);
  const action = useAction();
  const [form, setForm] = useState({ accountId: '', target: 'cash' as 'cash' | 'bank', amount: 1000, reason: '' });

  const rows = useMemo(() => (ledger.data?.rows ?? []).filter((row) => (type ? row.type === type : true)), [ledger.data, type]);

  const accountId = form.accountId.trim();
  const reason = form.reason.trim();
  const amount = Number(form.amount);
  const accountIdValid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId);
  const amountValid = Number.isInteger(amount) && amount !== 0 && Math.abs(amount) <= 2_000_000;
  const reasonValid = reason.length >= 3 && reason.length <= 300;
  const canAdjust = accountIdValid && amountValid && reasonValid;
  const touchable = form.accountId.length > 0 || form.reason.length > 0 || form.amount !== 1000;
  const adjustHint = !accountIdValid
    ? 'Account id must be the account UUID from the player detail.'
    : !amountValid
      ? 'Amount must be a non-zero whole number between -2,000,000 and 2,000,000.'
      : !reasonValid
        ? 'Reason must be 3–300 characters.'
        : null;

  return (
    <Section
      title="Economy"
      subtitle="Ledger, anomaly checks and audited balance adjustments"
      actions={
        <>
          <input className="input w-56 py-1.5 text-xs" placeholder="Account id or memo…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
          <select className="input w-40 py-1.5 text-xs" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {['DEPOSIT', 'WITHDRAW', 'TRANSFER_IN', 'TRANSFER_OUT', 'SALARY', 'MISSION_REWARD', 'PURCHASE', 'SALE', 'LOAN_DISBURSE', 'LOAN_REPAY', 'ADMIN_ADJUST'].map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Money in circulation" value={money(overview.data?.totalMoney ?? 0)} />
        <StatCard label="Volume today" value={money(overview.data?.transactionVolumeToday ?? 0)} />
        <StatCard label="Ledger entries returned" value={ledger.data?.total ?? '—'} hint="filtered" />
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] p-4">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Manual adjustment (audited)</p>
        <div className="grid gap-2 md:grid-cols-4">
          <Field label="Account id">
            <input className="input" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })} placeholder="uuid from player detail" />
          </Field>
          <Field label="Wallet">
            <select className="input" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value as 'cash' | 'bank' })}>
              <option value="cash">Cash</option>
              <option value="bank">Bank</option>
            </select>
          </Field>
          <Field label="Amount (negative removes)">
            <input className="input" type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
          </Field>
          <Field label="Reason">
            <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </Field>
        </div>
        <div className="mt-2 flex items-center justify-between">
          <p className="text-[11px] text-slate-500">Records before/after balances, the admin id, reason and timestamp. Cannot be deleted from the UI.</p>
          <button
            type="button"
            className="btn btn-primary px-3 py-1.5 text-xs"
            disabled={action.busy || !canAdjust}
            onClick={async () => {
              const ok = await action.run(() => api.admin.adjust({ accountId, target: form.target, amount, reason }));
              if (ok) {
                await Promise.all([ledger.reload(), overview.reload()]);
                setForm({ ...form, reason: '' });
              }
            }}
          >
            Apply adjustment
          </button>
        </div>
        {action.error && <p className="mt-1 text-[11px] text-red-300">{action.error}</p>}
        {!action.error && adjustHint && touchable && <p className="mt-1 text-[11px] text-amber-300/90">{adjustHint}</p>}
      </div>

      <div className="mt-4">
        <DataTable
          loading={ledger.loading}
          rows={rows}
          empty="No transactions"
          columns={[
            { key: 'when', header: 'When', render: (row) => dateTime(row.createdAt) },
            { key: 'type', header: 'Type', render: (row) => <code className="text-[10px] text-brand-300">{row.type}</code> },
            { key: 'amount', header: 'Amount', render: (row) => <span className="font-mono">{money(row.amount)}</span> },
            { key: 'before', header: 'Before', render: (row) => <span className="font-mono text-slate-500">{money(row.balanceBefore)}</span> },
            { key: 'after', header: 'After', render: (row) => <span className="font-mono">{money(row.balanceAfter)}</span> },
            { key: 'currency', header: 'Wallet', render: (row) => row.currency },
            { key: 'memo', header: 'Memo', render: (row) => <span className="text-slate-400">{row.memo ?? '—'}</span> },
            { key: 'account', header: 'Account', render: (row) => <span className="font-mono text-[10px] text-slate-500">{String(row.accountId).slice(0, 8)}…</span> },
          ]}
        />
        <Pagination page={page} pageSize={ledger.data?.pageSize ?? 20} total={ledger.data?.total ?? 0} onPage={setPage} />
      </div>

      <div className="mt-6">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Anomaly watchlist · last 7 days</p>
        <DataTable
          loading={suspicious.loading}
          rows={suspicious.data ?? []}
          empty="No large or manual movements"
          columns={[
            { key: 'when', header: 'When', render: (row) => dateTime(row.createdAt) },
            { key: 'amount', header: 'Amount', render: (row) => <span className="font-mono">{money(row.amount)}</span> },
            { key: 'type', header: 'Type', render: (row) => row.type },
            { key: 'reason', header: 'Flag', render: (row) => <Badge tone="warn">{row.reason}</Badge> },
            { key: 'memo', header: 'Memo', render: (row) => row.memo ?? '—' },
          ]}
        />
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------
// Servers
// ---------------------------------------------------------------

export function ServersSection() {
  const servers = useApi<Row[]>(() => api.admin.servers(), []);
  const action = useAction();
  const [modal, setModal] = useState<null | { kind: 'edit' | 'restart' | 'broadcast'; server: Row }>(null);
  const [form, setForm] = useState({ maxPlayers: 30, status: 'ONLINE', motd: '', message: '', reason: '' });

  const open = (kind: 'edit' | 'restart' | 'broadcast', server: Row) => {
    setForm({ maxPlayers: server.maxPlayers, status: server.status, motd: server.motd ?? '', message: '', reason: '' });
    setModal({ kind, server });
  };

  return (
    <Section
      title="Server management"
      subtitle="Live rooms, capacity and broadcasts. Commands hit the real game rooms."
      actions={
        <button type="button" className="btn px-3 py-1.5 text-xs" onClick={() => void servers.reload()}>
          Refresh
        </button>
      }
    >
      <DataTable
        loading={servers.loading}
        rows={servers.data ?? []}
        empty="No servers configured"
        columns={[
          {
            key: 'name',
            header: 'Server',
            render: (row) => (
              <div>
                <p className="font-medium text-white">{row.name}</p>
                <p className="text-[10px] text-slate-500">{row.description}</p>
              </div>
            ),
          },
          { key: 'region', header: 'Region', render: (row) => row.region },
          { key: 'status', header: 'Status', render: (row) => <Badge tone={statusTone(row.status)}>{row.status}</Badge> },
          {
            key: 'players',
            header: 'Players',
            render: (row) => (
              <div className="w-32">
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>{row.players}</span>
                  <span>{row.maxPlayers}</span>
                </div>
                <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-brand-500" style={{ width: `${Math.min(100, (row.players / Math.max(1, row.maxPlayers)) * 100)}%` }} />
                </div>
              </div>
            ),
          },
          { key: 'motd', header: 'MOTD', render: (row) => <span className="text-slate-400">{row.motd ?? '—'}</span> },
          {
            key: 'actions',
            header: 'Actions',
            render: (row) => (
              <div className="flex flex-wrap gap-1">
                <button type="button" className="btn px-2 py-0.5 text-[10px]" onClick={(e) => { e.stopPropagation(); open('edit', row); }}>
                  Edit
                </button>
                <button type="button" className="btn px-2 py-0.5 text-[10px]" onClick={(e) => { e.stopPropagation(); open('broadcast', row); }}>
                  Broadcast
                </button>
                <button type="button" className="btn btn-danger px-2 py-0.5 text-[10px]" onClick={(e) => { e.stopPropagation(); open('restart', row); }}>
                  Restart
                </button>
              </div>
            ),
          },
        ]}
      />

      {modal && (
        <AdminModal
          title={modal.kind === 'edit' ? `Edit ${modal.server.name}` : modal.kind === 'restart' ? `Restart ${modal.server.name}` : `Broadcast to ${modal.server.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3}
                onClick={async () => {
                  const ok = await action.run(async () => {
                    if (modal.kind === 'edit') {
                      await api.admin.updateServer(modal.server.id, {
                        maxPlayers: Number(form.maxPlayers),
                        status: form.status,
                        motd: form.motd || null,
                        reason: form.reason,
                      });
                    } else if (modal.kind === 'restart') {
                      await api.admin.restartServer(modal.server.id, form.reason);
                    } else {
                      await api.admin.broadcast(modal.server.id, form.message, form.reason);
                    }
                  });
                  if (ok) {
                    setModal(null);
                    await servers.reload();
                  }
                }}
              >
                Confirm
              </button>
            </>
          }
        >
          <div className="space-y-3">
            {modal.kind === 'edit' && (
              <>
                <Field label="Max players">
                  <input className="input" type="number" min={2} max={200} value={form.maxPlayers} onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) })} />
                </Field>
                <Field label="Status">
                  <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                    <option value="ONLINE">Online</option>
                    <option value="MAINTENANCE">Maintenance</option>
                    <option value="OFFLINE">Offline</option>
                  </select>
                </Field>
                <Field label="Message of the day">
                  <input className="input" value={form.motd} onChange={(e) => setForm({ ...form, motd: e.target.value })} />
                </Field>
              </>
            )}
            {modal.kind === 'broadcast' && (
              <Field label="Message">
                <input className="input" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
              </Field>
            )}
            {modal.kind === 'restart' && <p className="text-xs text-slate-400">All {modal.server.players} connected players will be disconnected. They can rejoin immediately.</p>}
            <Field label="Reason (audit log)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            {action.error && <p className="text-[11px] text-red-300">{action.error}</p>}
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------

export function VehiclesSection() {
  const [tab, setTab] = useState<'models' | 'instances'>('models');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const models = useApi<Row[]>(() => api.admin.vehicleModels(), []);
  const vehicles = useApi<{ rows: Row[]; total: number; pageSize: number }>(() => api.admin.vehicles(query, page), [query, page]);
  const action = useAction();
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({ price: 0, enabled: true, name: '', reason: '' });

  return (
    <Section
      title="Vehicle management"
      subtitle="Showroom catalogue prices, availability and player-owned vehicles"
      actions={
        <>
          <button type="button" className={`btn px-3 py-1.5 text-xs ${tab === 'models' ? 'btn-primary' : ''}`} onClick={() => setTab('models')}>
            Catalogue
          </button>
          <button type="button" className={`btn px-3 py-1.5 text-xs ${tab === 'instances' ? 'btn-primary' : ''}`} onClick={() => setTab('instances')}>
            Owned vehicles
          </button>
        </>
      }
    >
      {tab === 'models' && (
        <DataTable
          loading={models.loading}
          rows={models.data ?? []}
          columns={[
            { key: 'name', header: 'Model', render: (row) => <span className="text-white">{row.name}</span> },
            { key: 'key', header: 'Key', render: (row) => <code className="text-[10px] text-slate-500">{row.key}</code> },
            { key: 'category', header: 'Category', render: (row) => row.category },
            { key: 'price', header: 'Price', render: (row) => <span className="font-mono">{money(row.price)}</span> },
            { key: 'speed', header: 'Top speed', render: (row) => `${Math.round(row.topSpeed * 3.6)} km/h` },
            { key: 'seats', header: 'Seats', render: (row) => row.seats },
            { key: 'enabled', header: 'State', render: (row) => <Badge tone={row.enabled ? 'ok' : 'bad'}>{row.enabled ? 'enabled' : 'disabled'}</Badge> },
            {
              key: 'actions',
              header: '',
              render: (row) => (
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[10px]"
                  onClick={() => {
                    setEditing(row);
                    setForm({ price: row.price, enabled: row.enabled, name: row.name, reason: '' });
                  }}
                >
                  Edit
                </button>
              ),
            },
          ]}
        />
      )}

      {tab === 'instances' && (
        <>
          <input className="input mb-2 w-64 py-1.5 text-xs" placeholder="Plate or model…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
          <DataTable
            loading={vehicles.loading}
            rows={vehicles.data?.rows ?? []}
            empty="No vehicles owned"
            columns={[
              { key: 'plate', header: 'Plate', render: (row) => <span className="font-mono text-white">{row.plate}</span> },
              { key: 'model', header: 'Model', render: (row) => row.modelName },
              { key: 'owner', header: 'Owner', render: (row) => row.ownerName ?? <span className="text-slate-600">unowned</span> },
              { key: 'condition', header: 'Condition', render: (row) => `${row.condition}%` },
              { key: 'fuel', header: 'Fuel', render: (row) => `${row.fuel}%` },
              {
                key: 'actions',
                header: '',
                render: (row) => (
                  <button
                    type="button"
                    className="btn btn-danger px-2 py-0.5 text-[10px]"
                    onClick={async () => {
                      const reason = window.prompt(`Remove ${row.plate}? Reason for the audit log:`);
                      if (!reason || reason.trim().length < 3) return;
                      const ok = await action.run(() => api.admin.removeVehicle(row.id, reason));
                      if (ok) await vehicles.reload();
                    }}
                  >
                    Remove
                  </button>
                ),
              },
            ]}
          />
          <Pagination page={page} pageSize={vehicles.data?.pageSize ?? 20} total={vehicles.data?.total ?? 0} onPage={setPage} />
        </>
      )}

      {editing && (
        <AdminModal
          title={`Edit ${editing.name}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3}
                onClick={async () => {
                  const ok = await action.run(() =>
                    api.admin.updateVehicleModel(editing.key, { price: Number(form.price), enabled: form.enabled, name: form.name, reason: form.reason }),
                  );
                  if (ok) {
                    setEditing(null);
                    await models.reload();
                  }
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Display name">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Price">
              <input className="input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
            </Field>
            <Toggle checked={form.enabled} onChange={(value) => setForm({ ...form, enabled: value })} label="Available in the showroom" />
            <Field label="Reason (audit log)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Jobs
// ---------------------------------------------------------------

export function JobsSection() {
  const jobs = useApi<Row[]>(() => api.admin.jobs(), []);
  const action = useAction();
  const [modal, setModal] = useState<null | Row | 'new'>(null);
  const [form, setForm] = useState({ key: '', name: '', category: 'GENERAL', description: '', basePay: 100, maxSlots: 10, missionType: 'DELIVERY', enabled: true, reason: '' });

  return (
    <Section
      title="Job management"
      subtitle="Pay, capacity and mission type per profession"
      actions={
        <button
          type="button"
          className="btn btn-primary px-3 py-1.5 text-xs"
          onClick={() => {
            setForm({ key: '', name: '', category: 'GENERAL', description: '', basePay: 100, maxSlots: 10, missionType: 'DELIVERY', enabled: true, reason: '' });
            setModal('new');
          }}
        >
          New job
        </button>
      }
    >
      <DataTable
        loading={jobs.loading}
        rows={jobs.data ?? []}
        columns={[
          { key: 'name', header: 'Job', render: (row) => <span className="text-white">{row.name}</span> },
          { key: 'key', header: 'Key', render: (row) => <code className="text-[10px] text-slate-500">{row.key}</code> },
          { key: 'category', header: 'Type', render: (row) => <Badge tone={row.category === 'PUBLIC' ? 'warn' : 'default'}>{row.category}</Badge> },
          { key: 'pay', header: 'Base pay', render: (row) => <span className="font-mono">{money(row.basePay)}</span> },
          { key: 'slots', header: 'Staff', render: (row) => `${row.employees}/${row.maxSlots}` },
          { key: 'mission', header: 'Mission', render: (row) => row.missionType },
          { key: 'enabled', header: 'State', render: (row) => <Badge tone={row.enabled ? 'ok' : 'bad'}>{row.enabled ? 'open' : 'closed'}</Badge> },
          {
            key: 'actions',
            header: '',
            render: (row) => (
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[10px]"
                  onClick={() => {
                    setForm({
                      key: row.key,
                      name: row.name,
                      category: row.category,
                      description: row.description,
                      basePay: row.basePay,
                      maxSlots: row.maxSlots,
                      missionType: row.missionType,
                      enabled: row.enabled,
                      reason: '',
                    });
                    setModal(row);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger px-2 py-0.5 text-[10px]"
                  onClick={async () => {
                    const reason = window.prompt('Reason for deleting this job?');
                    if (!reason || reason.trim().length < 3) return;
                    const ok = await action.run(() => api.admin.deleteJob(row.id, reason));
                    if (ok) await jobs.reload();
                  }}
                >
                  Delete
                </button>
              </div>
            ),
          },
        ]}
      />

      {modal && (
        <AdminModal
          title={modal === 'new' ? 'Create job' : `Edit ${form.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3 || !form.name}
                onClick={async () => {
                  const ok = await action.run(async () => {
                    if (modal === 'new') {
                      await api.admin.createJob({
                        key: form.key.toUpperCase(),
                        name: form.name,
                        category: form.category,
                        description: form.description,
                        basePay: Number(form.basePay),
                        maxSlots: Number(form.maxSlots),
                        missionType: form.missionType,
                        reason: form.reason,
                      });
                    } else {
                      await api.admin.updateJob(modal.id, {
                        name: form.name,
                        description: form.description,
                        basePay: Number(form.basePay),
                        maxSlots: Number(form.maxSlots),
                        enabled: form.enabled,
                        reason: form.reason,
                      });
                    }
                  });
                  if (ok) {
                    setModal(null);
                    await jobs.reload();
                  }
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            {modal === 'new' && (
              <Field label="Key (UPPER_SNAKE)">
                <input className="input" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} placeholder="PIZZA_COURIER" />
              </Field>
            )}
            <Field label="Name">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description">
              <textarea className="input h-16 resize-none" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Base pay">
                <input className="input" type="number" value={form.basePay} onChange={(e) => setForm({ ...form, basePay: Number(e.target.value) })} />
              </Field>
              <Field label="Max slots">
                <input className="input" type="number" value={form.maxSlots} onChange={(e) => setForm({ ...form, maxSlots: Number(e.target.value) })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Category">
                <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  <option value="GENERAL">General</option>
                  <option value="PUBLIC">Public service</option>
                </select>
              </Field>
              <Field label="Mission type">
                <select className="input" value={form.missionType} onChange={(e) => setForm({ ...form, missionType: e.target.value })}>
                  {['TAXI', 'DELIVERY', 'TRUCK', 'COURIER', 'MECHANIC', 'CONSTRUCTION', 'SHOP', 'POLICE', 'FIRE', 'PARAMEDIC'].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {modal !== 'new' && <Toggle checked={form.enabled} onChange={(value) => setForm({ ...form, enabled: value })} label="Accepting applications" />}
            <Field label="Reason (audit log)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            {action.error && <p className="text-[11px] text-red-300">{action.error}</p>}
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Properties
// ---------------------------------------------------------------

export function PropertiesSection() {
  const properties = useApi<Row[]>(() => api.admin.properties(), []);
  const action = useAction();
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({ price: 0, rentPrice: 0, forSale: true, forRent: false, reason: '' });

  return (
    <Section title="Property management" subtitle="Listings, pricing and ownership overview">
      <DataTable
        loading={properties.loading}
        rows={properties.data ?? []}
        columns={[
          { key: 'name', header: 'Property', render: (row) => <span className="text-white">{row.name}</span> },
          { key: 'type', header: 'Type', render: (row) => row.type },
          { key: 'district', header: 'District', render: (row) => row.district },
          { key: 'price', header: 'Price', render: (row) => <span className="font-mono">{money(row.price)}</span> },
          { key: 'rent', header: 'Rent', render: (row) => <span className="font-mono">{money(row.rentPrice)}</span> },
          { key: 'owner', header: 'Owner', render: (row) => row.ownerName ?? <span className="text-slate-600">unowned</span> },
          {
            key: 'flags',
            header: 'Flags',
            render: (row) => (
              <div className="flex gap-1">
                {row.forSale && <Badge tone="info">sale</Badge>}
                {row.forRent && <Badge tone="ok">rent</Badge>}
              </div>
            ),
          },
          {
            key: 'actions',
            header: '',
            render: (row) => (
              <button
                type="button"
                className="btn px-2 py-0.5 text-[10px]"
                onClick={() => {
                  setEditing(row);
                  setForm({ price: row.price, rentPrice: row.rentPrice, forSale: row.forSale, forRent: row.forRent, reason: '' });
                }}
              >
                Edit
              </button>
            ),
          },
        ]}
      />

      {editing && (
        <AdminModal
          title={`Edit ${editing.name}`}
          onClose={() => setEditing(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3}
                onClick={async () => {
                  const ok = await action.run(() =>
                    api.admin.updateProperty(editing.id, {
                      price: Number(form.price),
                      rentPrice: Number(form.rentPrice),
                      forSale: form.forSale,
                      forRent: form.forRent,
                      reason: form.reason,
                    }),
                  );
                  if (ok) {
                    setEditing(null);
                    await properties.reload();
                  }
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Sale price">
                <input className="input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
              </Field>
              <Field label="Rent price">
                <input className="input" type="number" value={form.rentPrice} onChange={(e) => setForm({ ...form, rentPrice: Number(e.target.value) })} />
              </Field>
            </div>
            <Toggle checked={form.forSale} onChange={(value) => setForm({ ...form, forSale: value })} label="Listed for sale" />
            <Toggle checked={form.forRent} onChange={(value) => setForm({ ...form, forRent: value })} label="Available to rent" />
            <Field label="Reason (audit log)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Items
// ---------------------------------------------------------------

export function ItemsSection() {
  const items = useApi<Row[]>(() => api.admin.items(), []);
  const action = useAction();
  const [modal, setModal] = useState<null | Row | 'new'>(null);
  const [form, setForm] = useState({ key: '', name: '', category: 'MISC', price: 10, description: '', enabled: true, reason: '' });

  return (
    <Section
      title="Item management"
      subtitle="City market catalogue used by the in-game store"
      actions={
        <button
          type="button"
          className="btn btn-primary px-3 py-1.5 text-xs"
          onClick={() => {
            setForm({ key: '', name: '', category: 'MISC', price: 10, description: '', enabled: true, reason: '' });
            setModal('new');
          }}
        >
          New item
        </button>
      }
    >
      <DataTable
        loading={items.loading}
        rows={items.data ?? []}
        columns={[
          { key: 'name', header: 'Item', render: (row) => <span className="text-white">{row.name}</span> },
          { key: 'key', header: 'Key', render: (row) => <code className="text-[10px] text-slate-500">{row.key}</code> },
          { key: 'category', header: 'Category', render: (row) => row.category },
          { key: 'price', header: 'Price', render: (row) => <span className="font-mono">{money(row.price)}</span> },
          { key: 'description', header: 'Description', render: (row) => <span className="text-slate-400">{row.description}</span> },
          { key: 'enabled', header: 'State', render: (row) => <Badge tone={row.enabled ? 'ok' : 'bad'}>{row.enabled ? 'live' : 'hidden'}</Badge> },
          {
            key: 'actions',
            header: '',
            render: (row) => (
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[10px]"
                  onClick={() => {
                    setForm({ key: row.key, name: row.name, category: row.category, price: row.price, description: row.description, enabled: row.enabled, reason: '' });
                    setModal(row);
                  }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger px-2 py-0.5 text-[10px]"
                  onClick={async () => {
                    const reason = window.prompt('Reason for removing this item?');
                    if (!reason || reason.trim().length < 3) return;
                    const ok = await action.run(() => api.admin.deleteItem(row.id, reason));
                    if (ok) await items.reload();
                  }}
                >
                  Remove
                </button>
              </div>
            ),
          },
        ]}
      />

      {modal && (
        <AdminModal
          title={modal === 'new' ? 'Create item' : `Edit ${form.name}`}
          onClose={() => setModal(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.reason.trim().length < 3 || !form.name}
                onClick={async () => {
                  const ok = await action.run(async () => {
                    if (modal === 'new') {
                      await api.admin.createItem({
                        key: form.key,
                        name: form.name,
                        category: form.category,
                        price: Number(form.price),
                        description: form.description,
                        stackable: true,
                        enabled: true,
                        reason: form.reason,
                      });
                    } else {
                      await api.admin.updateItem(modal.id, {
                        name: form.name,
                        category: form.category,
                        price: Number(form.price),
                        description: form.description,
                        enabled: form.enabled,
                        reason: form.reason,
                      });
                    }
                  });
                  if (ok) {
                    setModal(null);
                    await items.reload();
                  }
                }}
              >
                Save
              </button>
            </>
          }
        >
          <div className="space-y-3">
            {modal === 'new' && (
              <Field label="Key">
                <input className="input" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
              </Field>
            )}
            <Field label="Name">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Category">
                <input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </Field>
              <Field label="Price">
                <input className="input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label="Description">
              <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            {modal !== 'new' && <Toggle checked={form.enabled} onChange={(value) => setForm({ ...form, enabled: value })} label="Visible in the market" />}
            <Field label="Reason (audit log)">
              <input className="input" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            {action.error && <p className="text-[11px] text-red-300">{action.error}</p>}
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Reports
// ---------------------------------------------------------------

export function ReportsSection() {
  const [status, setStatus] = useState('OPEN');
  const [page, setPage] = useState(1);
  const reports = useApi<{ rows: Row[]; total: number; pageSize: number }>(() => api.admin.reports(status, page), [status, page]);
  const action = useAction();
  const [selected, setSelected] = useState<Row | null>(null);
  const [resolution, setResolution] = useState('');
  const [newStatus, setNewStatus] = useState<'REVIEWING' | 'RESOLVED' | 'REJECTED'>('RESOLVED');

  return (
    <Section
      title="Reports & moderation"
      subtitle="Player reports, chat reports and cheat flags"
      actions={
        <select className="input w-40 py-1.5 text-xs" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All</option>
          <option value="OPEN">Open</option>
          <option value="REVIEWING">Reviewing</option>
          <option value="RESOLVED">Resolved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      }
    >
      <DataTable
        loading={reports.loading}
        rows={reports.data?.rows ?? []}
        empty="No reports"
        onRowClick={(row) => {
          setSelected(row);
          setResolution(row.resolution ?? '');
          setNewStatus('RESOLVED');
        }}
        columns={[
          { key: 'target', header: 'Target', render: (row) => <span className="text-white">{row.targetName}</span> },
          { key: 'reporter', header: 'Reporter', render: (row) => row.reporterName },
          { key: 'category', header: 'Category', render: (row) => <Badge tone="info">{row.category}</Badge> },
          { key: 'reason', header: 'Reason', render: (row) => <span className="line-clamp-2 max-w-xs text-slate-400">{row.reason}</span> },
          { key: 'status', header: 'Status', render: (row) => <Badge tone={statusTone(row.status)}>{row.status}</Badge> },
          { key: 'when', header: 'Filed', render: (row) => timeAgo(row.createdAt) },
        ]}
      />
      <Pagination page={page} pageSize={reports.data?.pageSize ?? 20} total={reports.data?.total ?? 0} onPage={setPage} />

      {selected && (
        <AdminModal
          title={`Report #${String(selected.id).slice(0, 8)}`}
          onClose={() => setSelected(null)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setSelected(null)}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || resolution.trim().length < 3}
                onClick={async () => {
                  const ok = await action.run(() => api.admin.resolveReport(selected.id, newStatus, resolution));
                  if (ok) {
                    setSelected(null);
                    await reports.reload();
                  }
                }}
              >
                Save decision
              </button>
            </>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-white/10 p-2">
                <p className="text-[10px] uppercase tracking-widest text-slate-500">Target</p>
                <p className="text-white">{selected.targetName}</p>
              </div>
              <div className="rounded border border-white/10 p-2">
                <p className="text-[10px] uppercase tracking-widest text-slate-500">Reporter</p>
                <p className="text-white">{selected.reporterName}</p>
              </div>
            </div>
            <div className="rounded border border-white/10 p-2">
              <p className="text-[10px] uppercase tracking-widest text-slate-500">Reason</p>
              <p className="whitespace-pre-line text-slate-300">{selected.reason}</p>
              {selected.chatLog && <pre className="mt-1 max-h-32 overflow-auto rounded bg-black/40 p-2 text-[10px] text-slate-400">{selected.chatLog}</pre>}
            </div>
            <Field label="Decision">
              <select className="input" value={newStatus} onChange={(e) => setNewStatus(e.target.value as typeof newStatus)}>
                <option value="REVIEWING">Mark reviewing</option>
                <option value="RESOLVED">Resolved</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </Field>
            <Field label="Resolution note">
              <textarea className="input h-20 resize-none" value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </Field>
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------

export function AnnouncementsSection() {
  const announcements = useApi<Row[]>(() => api.admin.announcements(), []);
  const action = useAction();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', level: 'INFO' });

  return (
    <Section
      title="Announcements"
      subtitle="Published notices show in-game and in the phone News app. Publishing broadcasts live."
      actions={
        <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" onClick={() => setCreating(true)}>
          New announcement
        </button>
      }
    >
      <DataTable
        loading={announcements.loading}
        rows={announcements.data ?? []}
        empty="No announcements"
        columns={[
          { key: 'title', header: 'Title', render: (row) => <span className="text-white">{row.title}</span> },
          { key: 'level', header: 'Level', render: (row) => <Badge tone={row.level === 'URGENT' ? 'bad' : row.level === 'MAINTENANCE' ? 'warn' : 'info'}>{row.level}</Badge> },
          { key: 'active', header: 'Active', render: (row) => <Badge tone={row.active ? 'ok' : 'default'}>{row.active ? 'live' : 'hidden'}</Badge> },
          { key: 'created', header: 'Created', render: (row) => dateTime(row.createdAt) },
          {
            key: 'actions',
            header: '',
            render: (row) => (
              <div className="flex gap-1">
                <button
                  type="button"
                  className="btn px-2 py-0.5 text-[10px]"
                  onClick={async () => {
                    const ok = await action.run(() => api.admin.updateAnnouncement(row.id, { active: !row.active }));
                    if (ok) await announcements.reload();
                  }}
                >
                  {row.active ? 'Hide' : 'Publish'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger px-2 py-0.5 text-[10px]"
                  onClick={async () => {
                    const ok = await action.run(() => api.admin.deleteAnnouncement(row.id));
                    if (ok) await announcements.reload();
                  }}
                >
                  Delete
                </button>
              </div>
            ),
          },
        ]}
      />

      {creating && (
        <AdminModal
          title="Publish announcement"
          onClose={() => setCreating(false)}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.busy || form.title.trim().length < 3 || form.body.trim().length < 3}
                onClick={async () => {
                  const ok = await action.run(() => api.admin.createAnnouncement(form));
                  if (ok) {
                    setCreating(false);
                    setForm({ title: '', body: '', level: 'INFO' });
                    await announcements.reload();
                  }
                }}
              >
                Publish & broadcast
              </button>
            </>
          }
        >
          <div className="space-y-3">
            <Field label="Title">
              <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
            <Field label="Body">
              <textarea className="input h-32 resize-none" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
            </Field>
            <Field label="Level">
              <select className="input" value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                <option value="INFO">Info</option>
                <option value="URGENT">Urgent</option>
                <option value="MAINTENANCE">Maintenance</option>
              </select>
            </Field>
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Audit
// ---------------------------------------------------------------

export function AuditSection() {
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const audit = useApi<{ rows: Row[]; total: number; pageSize: number }>(() => api.admin.audit(query, page, action), [query, page, action]);
  const [payload, setPayload] = useState<Row | null>(null);

  return (
    <Section
      title="Administrator audit log"
      subtitle="Append-only record of privileged actions. No delete or edit endpoint exists."
      actions={
        <>
          <input className="input w-52 py-1.5 text-xs" placeholder="Admin, target, reason…" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} />
          <select className="input w-52 py-1.5 text-xs" value={action} onChange={(e) => { setPage(1); setAction(e.target.value); }}>
            <option value="">All actions</option>
            {['ECONOMY_ADJUST', 'PLAYER_BAN', 'PLAYER_UNBAN', 'PLAYER_KICK', 'PLAYER_FORCE_LOGOUT', 'PLAYER_RENAME', 'PLAYER_NOTE', 'SERVER_UPDATE', 'SERVER_RESTART', 'SERVER_BROADCAST', 'SETTINGS_MANAGE', 'REPORT_RESOLVE', 'ANNOUNCEMENT_MANAGE', 'VEHICLE_UPDATE', 'JOB_MANAGE', 'PROPERTY_MANAGE', 'ITEM_MANAGE'].map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </>
      }
    >
      <DataTable
        loading={audit.loading}
        rows={audit.data?.rows ?? []}
        empty="No audit entries"
        onRowClick={(row) => setPayload(row)}
        columns={[
          { key: 'when', header: 'When', render: (row) => dateTime(row.createdAt) },
          { key: 'admin', header: 'Admin', render: (row) => <span className="text-white">{row.adminNickname}</span> },
          { key: 'role', header: 'Role', render: (row) => <Badge tone="warn">{row.adminRole}</Badge> },
          { key: 'action', header: 'Action', render: (row) => <code className="text-[10px] text-brand-300">{row.action}</code> },
          { key: 'target', header: 'Target', render: (row) => <span className="font-mono text-[10px] text-slate-500">{row.targetType ?? '—'} {row.targetId ? String(row.targetId).slice(0, 8) : ''}</span> },
          { key: 'reason', header: 'Reason', render: (row) => <span className="text-slate-400">{row.reason ?? '—'}</span> },
          { key: 'success', header: 'Result', render: (row) => <Badge tone={row.success ? 'ok' : 'bad'}>{row.success ? 'ok' : 'failed'}</Badge> },
        ]}
      />
      <Pagination page={page} pageSize={audit.data?.pageSize ?? 20} total={audit.data?.total ?? 0} onPage={setPage} />

      {payload && (
        <AdminModal title={`${payload.action} · ${payload.adminNickname}`} onClose={() => setPayload(null)}>
          <div className="space-y-2 text-xs">
            <p className="text-slate-400">Reason: <span className="text-slate-200">{payload.reason ?? '—'}</span></p>
            <p className="text-slate-400">IP: <span className="font-mono text-slate-300">{payload.ip ?? '—'}</span></p>
            <pre className="max-h-72 overflow-auto rounded bg-black/50 p-3 text-[10px] leading-relaxed text-slate-300">{JSON.stringify(payload.payload ?? {}, null, 2)}</pre>
          </div>
        </AdminModal>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------

export function SettingsSection() {
  const settings = useApi<Row>(() => api.admin.settings(), []);
  const action = useAction();
  const [form, setForm] = useState<Row | null>(null);
  const [reason, setReason] = useState('');

  const value = form ?? settings.data;

  return (
    <Section title="Game settings" subtitle="These values are read by the live server on the next action (settings are cached for 15s).">
      {settings.loading && <p className="text-xs text-slate-500">Loading…</p>}
      {value && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <Field label="Default max players per server">
              <input className="input" type="number" value={value.maxPlayersDefault} onChange={(e) => setForm({ ...value, maxPlayersDefault: Number(e.target.value) })} />
            </Field>
            <Field label="Starting cash">
              <input className="input" type="number" value={value.startingCash} onChange={(e) => setForm({ ...value, startingCash: Number(e.target.value) })} />
            </Field>
            <Field label="Starting bank balance">
              <input className="input" type="number" value={value.startingBank} onChange={(e) => setForm({ ...value, startingBank: Number(e.target.value) })} />
            </Field>
            <Field label="Salary multiplier">
              <input className="input" type="number" step={0.05} value={value.baseSalaryMultiplier} onChange={(e) => setForm({ ...value, baseSalaryMultiplier: Number(e.target.value) })} />
            </Field>
            <Field label="Tax rate">
              <input className="input" type="number" step={0.01} value={value.taxRate} onChange={(e) => setForm({ ...value, taxRate: Number(e.target.value) })} />
            </Field>
            <Field label="Event banner">
              <input className="input" value={value.eventBanner ?? ''} onChange={(e) => setForm({ ...value, eventBanner: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <Toggle checked={value.registrationOpen} onChange={(checked) => setForm({ ...value, registrationOpen: checked })} label="Registration open" />
            <Toggle checked={value.maintenanceMode} onChange={(checked) => setForm({ ...value, maintenanceMode: checked })} label="Maintenance mode (blocks player logins)" />
            <Toggle checked={value.economyEnabled} onChange={(checked) => setForm({ ...value, economyEnabled: checked })} label="Economy enabled" />
            <Toggle checked={value.pvpEnabled} onChange={(checked) => setForm({ ...value, pvpEnabled: checked })} label="PvP enabled" />
            <Field label="Reason (audit log)">
              <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <button
              type="button"
              className="btn btn-primary w-full"
              disabled={action.busy || reason.trim().length < 3}
              onClick={async () => {
                const { updatedAt: _updatedAt, ...rest } = value as Row;
                const payload = { ...rest, reason };
                const ok = await action.run(() => api.admin.updateSettings(payload));
                if (ok) {
                  setReason('');
                  setForm(null);
                  await settings.reload();
                }
              }}
            >
              Save settings
            </button>
            {action.error && <p className="text-[11px] text-red-300">{action.error}</p>}
            <p className="text-[11px] leading-relaxed text-slate-500">
              Maintenance mode blocks new player logins immediately and announces the change to connected players. Toggling it is
              recorded in the audit log.
            </p>
          </div>
        </div>
      )}
    </Section>
  );
}
