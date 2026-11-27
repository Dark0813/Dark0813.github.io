import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { TimeSeriesPoint } from '@city/shared';
import { compact } from '../lib/format';

export function useApi<T>(fetcher: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error, reload, setData };
}

export function StatCard({ label, value, hint, tone = 'default' }: { label: string; value: ReactNode; hint?: string; tone?: 'default' | 'good' | 'warn' | 'bad' }) {
  const color = { default: 'text-white', good: 'text-emerald-400', warn: 'text-amber-400', bad: 'text-red-400' }[tone];
  return (
    <div className="rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-transparent p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className={`mt-1 font-display text-2xl font-semibold tabular-nums ${color}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function LineChart({ data, accent = '#2aa8f2', height = 180 }: { data: TimeSeriesPoint[]; accent?: string; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const points = data.map((d, i) => ({ x: (i / Math.max(1, data.length - 1)) * 100, y: 100 - (d.value / max) * 86 - 4 }));
  const path = points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const id = `grad-${accent.replace('#', '')}`;

  return (
    <div style={{ height }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.35" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((y) => (
          <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="rgba(255,255,255,0.06)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        ))}
        <polygon points={`0,100 ${path} 100,100`} fill={`url(#${id})`} />
        <polyline points={path} fill="none" stroke={accent} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="0.9" fill={accent} />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[9px] text-slate-600">
        {data.map((d, i) => (
          <span key={i} className={data.length > 16 && i % 2 === 1 ? 'hidden sm:inline' : ''}>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BarList({ items }: { items: Array<{ label: string; value: number; max?: number; hint?: string }> }) {
  return (
    <div className="space-y-2">
      {items.map((item) => {
        const max = item.max ?? Math.max(1, ...items.map((i) => i.value));
        return (
          <div key={item.label}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-slate-300">{item.label}</span>
              <span className="font-mono text-slate-400">{compact(item.value)}{item.hint ? ` · ${item.hint}` : ''}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} />
            </div>
          </div>
        );
      })}
      {items.length === 0 && <p className="text-xs text-slate-500">No data.</p>}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  onRowClick,
  empty = 'Nothing to show',
  loading,
}: {
  columns: Column<T>[];
  rows: T[];
  onRowClick?: (row: T) => void;
  empty?: string;
  loading?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="min-w-full divide-y divide-white/5 text-left text-xs">
        <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={`px-3 py-2 font-semibold ${column.className ?? ''}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {loading && (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">
                Loading…
              </td>
            </tr>
          )}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500">
                {empty}
              </td>
            </tr>
          )}
          {!loading &&
            rows.map((row, index) => (
              <tr
                key={index}
                className={`transition hover:bg-white/[0.04] ${onRowClick ? 'cursor-pointer' : ''}`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((column) => (
                  <td key={column.key} className={`px-3 py-2 text-slate-300 ${column.className ?? ''}`}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
      <span>
        {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className="btn px-2 py-1 text-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Prev
        </button>
        <span className="px-2 font-mono">
          {page}/{pages}
        </span>
        <button type="button" className="btn px-2 py-1 text-xs" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'ok' | 'warn' | 'bad' | 'info' }) {
  const styles = {
    default: 'border-white/15 bg-white/5 text-slate-300',
    ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    warn: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    bad: 'border-red-500/40 bg-red-500/10 text-red-300',
    info: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  }[tone];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${styles}`}>{children}</span>;
}

export function Section({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="animate-fadeIn">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-semibold uppercase tracking-wide text-white">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </header>
      {children}
    </section>
  );
}

export function AdminModal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className={`w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} animate-fadeIn rounded-xl border border-white/10 bg-ink-800 shadow-hud`}>
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="font-display text-base font-semibold uppercase tracking-wide text-white">{title}</h3>
          <button type="button" className="btn btn-ghost px-2 py-1" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="scroll-thin max-h-[70vh] overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-white/10 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[10px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
        checked ? 'border-brand-400/40 bg-brand-500/10 text-white' : 'border-white/10 bg-white/[0.02] text-slate-400'
      }`}
    >
      {label}
      <span className={`h-4 w-8 rounded-full p-0.5 transition ${checked ? 'bg-brand-500' : 'bg-slate-600'}`}>
        <span className={`block h-3 w-3 rounded-full bg-white transition ${checked ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}
