import React, { useState } from 'react';
import {
  Activity,
  Bell,
  Brain,
  ChevronRight,
  Clock,
  Eye,
  FileSearch,
  FileText,
  HardHat,
  Home,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PageRoute, User } from '../types';

interface ShellProps {
  user: User | null;
  activeRoute: PageRoute;
  unreadCount: number;
  onNavigate: (route: PageRoute, param?: number | null) => void;
  onLogout: () => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

interface NavGroup {
  label: string;
  items: Array<{ route: PageRoute; label: string; icon: React.ComponentType<{ className?: string }>; roles?: string[] }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Intelligence',
    items: [
      { route: 'map', label: 'Smart City Map', icon: MapIcon },
      { route: 'memory', label: 'Memory Timeline', icon: Clock },
      { route: 'investigate', label: 'Investigation', icon: FileSearch },
      { route: 'ai-center', label: 'AI Center', icon: Brain },
      { route: 'analytics', label: 'Predictive Analytics', icon: TrendingUp },
    ],
  },
  {
    label: 'Citizen Services',
    items: [
      { route: 'citizen', label: 'Citizen Overview', icon: Home },
      { route: 'report', label: 'Report Incident', icon: PlusCircle },
      { route: 'my-incidents', label: 'My Incidents', icon: FileText },
    ],
  },
  {
    label: 'Municipal Ops',
    items: [
      { route: 'officer', label: 'Field Officer', icon: HardHat, roles: ['field_officer', 'admin'] },
      { route: 'admin', label: 'Command Center', icon: LayoutDashboard, roles: ['admin'] },
      { route: 'transparency', label: 'Transparency Portal', icon: Eye },
    ],
  },
  {
    label: 'Account',
    items: [
      { route: 'notifications', label: 'Notifications', icon: Bell },
      { route: 'settings', label: 'Profile & Settings', icon: Settings },
    ],
  },
];

export const AppShell: React.FC<ShellProps> = ({
  user,
  activeRoute,
  unreadCount,
  onNavigate,
  onLogout,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => {
      if (!item.roles) return true;
      if (!user) return false;
      return item.roles.includes(user.role);
    }),
  })).filter((g) => g.items.length > 0);

  const handleNav = (route: PageRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#0A1120] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-800/70">
          <button
            onClick={() => handleNav('landing')}
            className="flex items-center gap-2.5 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-cyan-400/30 flex items-center justify-center text-cyan-400">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-display font-semibold text-base tracking-tight text-slate-100 whitespace-nowrap">
              CivicPulse AI
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              <div className="px-3 mb-2 text-[11px] font-medium text-slate-500 tracking-wide">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeRoute === item.route;
                  return (
                    <button
                      key={item.route}
                      onClick={() => handleNav(item.route)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-blue-600/20 text-cyan-300 font-medium border border-blue-500/30'
                          : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.route === 'notifications' && unreadCount > 0 && (
                        <span className="text-xs font-mono tabular-nums text-cyan-300">{unreadCount}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800/70">
          {user ? (
            <div className="space-y-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-100 truncate">{user.full_name}</div>
                <div className="text-xs text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                  <Shield className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span className="truncate">{user.role_label}</span>
                </div>
              </div>
              <button
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white border border-slate-700/80 hover:border-slate-600 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <button
              onClick={() => handleNav('auth')}
              className="w-full py-2 px-3 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer"
            >
              Sign in to Workspace
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#0A1120] border-r border-slate-800 flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="font-display font-semibold text-base text-slate-100">CivicPulse AI</span>
              <button onClick={() => setMobileOpen(false)} className="p-1.5 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {visibleGroups.map((group) => (
                <div key={group.label}>
                  <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-500">{group.label}</div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeRoute === item.route;
                    return (
                      <button
                        key={item.route}
                        onClick={() => handleNav(item.route)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm ${
                          active ? 'bg-blue-600/20 text-cyan-300 font-medium' : 'text-slate-300 hover:bg-slate-800/60'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4" />
                          {item.label}
                        </span>
                        {item.route === 'notifications' && unreadCount > 0 && (
                          <span className="text-xs font-mono text-cyan-300">{unreadCount}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-800">
              {user ? (
                <button
                  onClick={onLogout}
                  className="w-full py-2.5 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg"
                >
                  Sign out ({user.full_name})
                </button>
              ) : (
                <button
                  onClick={() => handleNav('auth')}
                  className="w-full py-2.5 text-xs font-medium bg-blue-600 text-white rounded-lg"
                >
                  Sign in
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-slate-800/80 bg-[#070D1A]/90 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-400 hover:text-white rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <button
                onClick={() => onNavigate('landing')}
                className="text-slate-500 hover:text-slate-300 hidden sm:inline whitespace-nowrap shrink-0 cursor-pointer"
              >
                CivicPulse AI
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 hidden sm:inline shrink-0" />
              <h1 className="font-display font-semibold text-base lg:text-lg text-slate-100 truncate">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}
            {!user && (
              <button
                onClick={() => onNavigate('auth')}
                className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {pageSubtitle && (
            <p className="text-sm text-slate-400 mb-6 max-w-3xl leading-relaxed">{pageSubtitle}</p>
          )}
          {children}
        </main>
      </div>
    </div>
  );
};
