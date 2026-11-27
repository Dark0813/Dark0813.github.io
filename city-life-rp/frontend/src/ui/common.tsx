import type { ReactNode } from 'react';
import { t } from '../i18n';

export function Panel({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const width = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size];
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`panel w-full ${width} max-h-[86vh] animate-fadeIn overflow-hidden`}>
        <div className="panel-header">
          <div>
            <h2 className="font-display text-lg font-semibold uppercase tracking-wide text-white">{title}</h2>
            {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost px-2 py-1" onClick={onClose} aria-label={t('common.close')}>
            ✕
          </button>
        </div>
        <div className="scroll-thin max-h-[64vh] overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-white/10 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function Bar({ value, max = 100, tone = 'brand' }: { value: number; max?: number; tone?: 'brand' | 'ok' | 'warn' | 'danger' }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const color = { brand: 'bg-brand-500', ok: 'bg-ok', warn: 'bg-warn', danger: 'bg-danger' }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ key: T; label: string }>; value: T; onChange: (key: T) => void }) {
  return (
    <div className="mb-3 flex flex-wrap gap-1 rounded-lg bg-ink-900/70 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
            value === tab.key ? 'bg-brand-500 text-ink-900' : 'text-slate-400 hover:text-white'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-500">{children}</div>;
}

export function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: 'ok' | 'warn' | 'danger' }) {
  const color = tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'danger' ? 'text-danger' : 'text-slate-200';
  return (
    <div className="flex items-center justify-between border-b border-white/5 py-2 text-sm last:border-0">
      <span className="text-slate-400">{label}</span>
      <span className={`font-medium tabular-nums ${color}`}>{value}</span>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand-400 border-t-transparent" />
      {label ?? t('common.loading')}
    </div>
  );
}

export function Modal({
  title,
  children,
  onClose,
  footer,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="panel w-full max-w-lg animate-fadeIn">
        <div className="panel-header">
          <h3 className="font-display text-base font-semibold uppercase tracking-wide">{title}</h3>
          <button type="button" className="btn btn-ghost px-2 py-1" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="space-y-3 p-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-white/10 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
