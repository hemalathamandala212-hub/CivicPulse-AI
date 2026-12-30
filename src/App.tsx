import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './lib/api';
import { AppShell } from './components/Shell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { CitizenDashboard, MyIncidentsPage, ReportIncidentPage } from './pages/CitizenPages';
import { InvestigationPage } from './pages/InvestigationPage';
import { MemoryTimelinePage } from './pages/MemoryTimelinePage';
import { SmartCityMapPage } from './pages/SmartCityMapPage';
import { FieldOfficerPage } from './pages/FieldOfficerPage';
import { AdminCommandPage } from './pages/AdminCommandPage';
import { AICenterPage, AnalyticsPage, TransparencyPage } from './pages/IntelligencePages';
import { NotificationsPage, SettingsPage } from './pages/UtilityPages';
import type { PageRoute, User } from './types';

const PAGE_META: Record<PageRoute, { title: string; subtitle?: string }> = {
  landing: { title: 'CivicPulse AI' },
  auth: { title: 'Sign in' },
  citizen: {
    title: 'Citizen Dashboard',
    subtitle: 'Track your submitted reports, confirm completed repairs, and stay informed on corridor alerts.',
  },
  report: {
    title: 'Report Infrastructure Incident',
    subtitle: 'Pin the exact corridor location to preview historical recurrences before running AI & Infrastructure Memory analysis.',
  },
  'my-incidents': {
    title: 'My Incidents',
    subtitle: 'Search, track full 9-stage resolution status history, and confirm or reopen completed repairs.',
  },
  investigate: {
    title: 'AI Infrastructure Investigation',
    subtitle: 'Evidence-backed investigation answering seven core questions with historical repair logs and PDF export.',
  },
  memory: {
    title: 'Infrastructure Memory Timeline',
    subtitle: 'Longitudinal record of reported incidents, inspections, temporary patches, and post-repair recurrences by corridor.',
  },
  map: {
    title: 'Smart City Geointelligence Map',
    subtitle: 'Interactive corridor map displaying risk zones, density heatmaps, clusters, and historical timelines (sample dataset).',
  },
  officer: {
    title: 'Field Officer Dashboard',
    subtitle: 'Inspect assigned sites, record structural observations, and upload before/after repair evidence.',
  },
  admin: {
    title: 'Municipal Command Center',
    subtitle: 'Verify reports, assign departments and field officers, manage SLA escalations, and inspect audit logs.',
  },
  'ai-center': {
    title: 'AI Intelligence Center',
    subtitle: 'Inspect active model adapters, re-run classification pipelines, and manage preventive maintenance recommendations.',
  },
  analytics: {
    title: 'Predictive Analytics',
    subtitle: 'Historical trends, statistical projections with uncertainty intervals, department performance, and data limitations.',
  },
  transparency: {
    title: 'Public Transparency Portal',
    subtitle: 'Anonymized infrastructure performance metrics and geographic risk zones protecting citizen privacy.',
  },
  notifications: {
    title: 'Notification Center',
    subtitle: 'Alerts for AI analysis, recurrence detections, assignments, escalations, and confirmation requests.',
  },
  settings: {
    title: 'Profile & Settings',
    subtitle: 'Manage your contact details, notification preferences, and review demonstration environment disclosures.',
  },
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [route, setRoute] = useState<PageRoute>('landing');
  const [routeParam, setRouteParam] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [booting, setBooting] = useState(true);

  const refreshUnread = () => {
    apiFetch('/api/notifications')
      .then((d) => setUnreadCount(d.unreadCount ?? 0))
      .catch(() => setUnreadCount(0));
  };

  useEffect(() => {
    apiFetch<{ user: User }>('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        refreshUnread();
      })
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, []);

  const navigate = (target: PageRoute, param: number | null = null) => {
    setRoute(target);
    setRouteParam(param);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = (signedInUser: User) => {
    setUser(signedInUser);
    refreshUnread();
    if (signedInUser.role === 'admin') navigate('admin');
    else if (signedInUser.role === 'field_officer') navigate('officer');
    else navigate('citizen');
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setAuthToken(null);
    setUser(null);
    setUnreadCount(0);
    navigate('landing');
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#070D1A] flex items-center justify-center text-sm text-slate-400">
        Loading CivicPulse AI...
      </div>
    );
  }

  if (route === 'landing') {
    return <LandingPage user={user} onNavigate={navigate} />;
  }

  if (route === 'auth') {
    return <AuthPage onSuccess={handleAuthSuccess} onNavigate={navigate} />;
  }

  const meta = PAGE_META[route];
  const requiresLogin = ['citizen', 'report', 'my-incidents', 'investigate', 'officer', 'admin', 'notifications', 'settings'].includes(route);

  const renderContent = () => {
    if (requiresLogin && !user) {
      return (
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-300">Please sign in to access {meta.title}.</p>
          <button
            onClick={() => navigate('auth')}
            className="px-5 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
          >
            Go to Sign in
          </button>
        </div>
      );
    }

    switch (route) {
      case 'citizen':
        return <CitizenDashboard user={user!} onNavigate={navigate} />;
      case 'report':
        return <ReportIncidentPage onNavigate={navigate} />;
      case 'my-incidents':
        return <MyIncidentsPage onNavigate={navigate} />;
      case 'investigate':
        return <InvestigationPage initialIncidentId={routeParam} onNavigate={navigate} />;
      case 'memory':
        return <MemoryTimelinePage initialLocationId={routeParam} onNavigate={navigate} />;
      case 'map':
        return <SmartCityMapPage onNavigate={navigate} />;
      case 'officer':
        if (user && !['field_officer', 'admin'].includes(user.role)) {
          return <div className="p-8 bg-[#0C1527] border border-slate-800 rounded-xl text-sm text-slate-300">Field Officer or Administrator role required for this portal.</div>;
        }
        return <FieldOfficerPage onNavigate={navigate} />;
      case 'admin':
        if (user && user.role !== 'admin') {
          return <div className="p-8 bg-[#0C1527] border border-slate-800 rounded-xl text-sm text-slate-300">Municipal Administrator role required for this portal.</div>;
        }
        return <AdminCommandPage onNavigate={navigate} />;
      case 'ai-center':
        return <AICenterPage user={user} onNavigate={navigate} />;
      case 'analytics':
        return <AnalyticsPage onNavigate={navigate} />;
      case 'transparency':
        return <TransparencyPage onNavigate={navigate} />;
      case 'notifications':
        return <NotificationsPage onNavigate={navigate} onRefreshUnread={refreshUnread} />;
      case 'settings':
        return <SettingsPage user={user!} onUserUpdated={setUser} onLogout={handleLogout} />;
      default:
        return <SmartCityMapPage onNavigate={navigate} />;
    }
  };

  return (
    <AppShell
      user={user}
      activeRoute={route}
      unreadCount={unreadCount}
      onNavigate={navigate}
      onLogout={handleLogout}
      pageTitle={meta.title}
      pageSubtitle={meta.subtitle}
      headerAction={
        user && route !== 'report' ? (
          <button
            onClick={() => navigate('report')}
            className="px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Report Incident
          </button>
        ) : undefined
      }
    >
      {renderContent()}
    </AppShell>
  );
}
