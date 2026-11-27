import { useMemo, useState } from 'react';
import { useAuth } from '../stores/authStore';
import { api } from '../services/api';
import LoginPage from '../pages/LoginPage';
import {
  AnnouncementsSection,
  AuditSection,
  DashboardSection,
  EconomySection,
  ItemsSection,
  JobsSection,
  PlayersSection,
  PropertiesSection,
  ReportsSection,
  ServersSection,
  SettingsSection,
  VehiclesSection,
} from './sections';

const NAV = [
  { key: 'dashboard', label: 'Overview', icon: '▤' },
  { key: 'players', label: 'Players', icon: '☰' },
  { key: 'economy', label: 'Economy', icon: '$' },
  { key: 'servers', label: 'Servers', icon: '◉' },
  { key: 'vehicles', label: 'Vehicles', icon: '⛟' },
  { key: 'jobs', label: 'Jobs', icon: '✎' },
  { key: 'properties', label: 'Properties', icon: '⌂' },
  { key: 'items', label: 'Items', icon: '◇' },
  { key: 'reports', label: 'Reports', icon: '!' },
  { key: 'announcements', label: 'Announcements', icon: '📣' },
  { key: 'audit', label: 'Audit log', icon: '⎋' },
  { key: 'settings', label: 'Settings', icon: '⚙' },
] as const;

type NavKey = (typeof NAV)[number]['key'];

export default function AdminApp() {
  const { bootstrapped, user, logout } = useAuth();
  const [section, setSection] = useState<NavKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const allowed = useMemo(() => Boolean(user && user.role !== 'PLAYER'), [user]);

  if (!bootstrapped) {
    return (
      <div className="flex h-screen items-center justify-center bg-ink-900 text-sm text-slate-400">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-ink-900">
        <div className="border-b border-white/10 bg-black/40 px-6 py-2 text-center text-[11px] uppercase tracking-widest text-amber-300">
          Administrator sign-in required
        </div>
        <LoginPage />
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ink-900 p-6">
        <div className="panel max-w-md p-6 text-center">
          <h1 className="font-display text-xl font-semibold uppercase tracking-wide text-white">Access denied</h1>
          <p className="mt-2 text-sm text-slate-400">
            Your account ({user.email}) does not have an administrator role. This page is protected by server-side role checks; the
            navigation is not the security boundary.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <a className="btn" href="/">
              Back to the game
            </a>
            <button type="button" className="btn" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const roleLabel = user.role.replace('_', ' ');

  return (
    <div className="flex h-screen overflow-hidden bg-[#05080d] text-slate-200">
      <aside className={`${sidebarOpen ? 'w-60' : 'w-16'} flex shrink-0 flex-col border-r border-white/10 bg-[#080c12] transition-all`}>
        <div className="flex items-center gap-2 border-b border-white/10 px-3 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500/20 font-display text-sm font-bold text-brand-400">CL</div>
          {sidebarOpen && (
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-semibold uppercase tracking-wide text-white">City Life RP</p>
              <p className="text-[10px] uppercase tracking-widest text-brand-400">Admin console</p>
            </div>
          )}
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {NAV.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSection(item.key)}
              className={`nav-item ${section === item.key ? 'nav-item-active' : ''} ${sidebarOpen ? '' : 'justify-center px-0'}`}
              title={item.label}
            >
              <span className="w-4 text-center text-xs">{item.icon}</span>
              {sidebarOpen && <span className="truncate">{item.label}</span>}
            </button>
          ))}
        </nav>
        <div className="border-t border-white/10 p-2">
          <button type="button" className="nav-item w-full" onClick={() => setSidebarOpen((v) => !v)}>
            <span className="w-4 text-center">{sidebarOpen ? '«' : '»'}</span>
            {sidebarOpen && <span>Collapse</span>}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-white/10 bg-[#070b11]/90 px-5 py-3 backdrop-blur">
          <div>
            <p className="text-[10px] uppercase tracking-[0.3em] text-slate-500">Administration</p>
            <h2 className="font-display text-sm font-semibold uppercase tracking-wide text-white">{NAV.find((n) => n.key === section)?.label}</h2>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              {roleLabel}
            </span>
            <div className="text-right">
              <p className="font-semibold text-white">{user.nickname}</p>
              <p className="text-[10px] text-slate-500">{user.email}</p>
            </div>
            <a className="btn px-2 py-1 text-[11px]" href="/">
              Game
            </a>
            <button
              type="button"
              className="btn px-2 py-1 text-[11px]"
              onClick={async () => {
                await api.auth.logout().catch(() => undefined);
                await logout();
              }}
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="scroll-thin flex-1 overflow-y-auto p-5">
          {section === 'dashboard' && <DashboardSection />}
          {section === 'players' && <PlayersSection />}
          {section === 'economy' && <EconomySection />}
          {section === 'servers' && <ServersSection />}
          {section === 'vehicles' && <VehiclesSection />}
          {section === 'jobs' && <JobsSection />}
          {section === 'properties' && <PropertiesSection />}
          {section === 'items' && <ItemsSection />}
          {section === 'reports' && <ReportsSection />}
          {section === 'announcements' && <AnnouncementsSection />}
          {section === 'audit' && <AuditSection />}
          {section === 'settings' && <SettingsSection />}
        </main>
      </div>
    </div>
  );
}
