import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, CheckCircle2 } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { PageRoute, User } from '../types';

export const NotificationsPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
  onRefreshUnread: () => void;
}> = ({ onNavigate, onRefreshUnread }) => {
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const load = () => {
    apiFetch('/api/notifications').then((d) => {
      setItems(d.notifications || []);
      onRefreshUnread();
    });
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    load();
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    load();
  };

  const filtered = filter === 'unread' ? items.filter((i) => !i.is_read) : items;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0C1527] border border-slate-800 rounded-lg">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs rounded-md cursor-pointer ${filter === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
          >
            All ({items.length})
          </button>
          <button
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 text-xs rounded-md cursor-pointer ${filter === 'unread' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
          >
            Unread ({items.filter((i) => !i.is_read).length})
          </button>
        </div>

        <button
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-slate-300 border border-slate-700 hover:border-slate-500 rounded-lg cursor-pointer"
        >
          <CheckCheck className="w-3.5 h-3.5" /> Mark all read
        </button>
      </div>

      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl divide-y divide-slate-800/70">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <Bell className="w-5 h-5 text-slate-600" />
            <span>No notifications in this view.</span>
          </div>
        ) : (
          filtered.map((n) => (
            <div key={n.id} className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${!n.is_read ? 'bg-blue-600/5' : ''}`}>
              <div className="space-y-1">
                <div className="text-sm font-medium text-slate-100">
                  {n.title}
                  {!n.is_read && <span className="ml-2 text-[11px] font-mono text-cyan-400">New</span>}
                </div>
                <p className="text-xs text-slate-400">{n.message}</p>
                <div className="text-[11px] font-mono text-slate-500">{formatDateTime(n.created_at)}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {n.incident_id && (
                  <button
                    onClick={() => onNavigate('investigate', n.incident_id)}
                    className="px-3 py-1.5 text-xs text-cyan-300 border border-slate-700 rounded-lg cursor-pointer"
                  >
                    Open
                  </button>
                )}
                {!n.is_read && (
                  <button
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 text-xs text-slate-300 border border-slate-700 rounded-lg cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const SettingsPage: React.FC<{
  user: User;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
}> = ({ user, onUserUpdated, onLogout }) => {
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [ward, setWard] = useState(user.ward || '');
  const [emailNotifications, setEmailNotifications] = useState(Boolean(user.email_notifications));
  const [highRiskAlerts, setHighRiskAlerts] = useState(Boolean(user.high_risk_alerts));
  const [saved, setSaved] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const data = await apiFetch<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ fullName, phone, ward, emailNotifications, highRiskAlerts }),
    });
    onUserUpdated(data.user);
    setSaved(true);
  };

  return (
    <div className="max-w-2xl space-y-6">
      <form onSubmit={save} className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display font-semibold text-lg text-slate-100">Profile Details</h2>
          <p className="text-xs text-slate-400 mt-0.5">{user.email} · {user.role_label}</p>
        </div>

        {saved && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> Profile preferences saved to server database.
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Ward / Sector</label>
            <input
              value={ward}
              onChange={(e) => setWard(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-800 text-xs text-slate-300">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={emailNotifications} onChange={(e) => setEmailNotifications(e.target.checked)} />
            Receive status transition notifications
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={highRiskAlerts} onChange={(e) => setHighRiskAlerts(e.target.checked)} />
            Receive recurring corridor & high-risk alerts
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button type="submit" className="px-5 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer">
            Save Preferences
          </button>
          <button type="button" onClick={onLogout} className="px-4 py-2.5 text-xs text-rose-300 border border-rose-500/30 rounded-lg cursor-pointer">
            Sign out
          </button>
        </div>
      </form>

      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 text-xs text-slate-400 space-y-1.5 leading-relaxed">
        <div className="font-medium text-slate-200">Demonstration Environment Disclosure</div>
        <p>
          CivicPulse AI runs on a persistent server-side relational SQLite database initialized with sample demonstration records from the fictional Deccan Civic Sector (overlaid on realistic Hyderabad coordinates). Live Gemini AI classification is enabled automatically when a server API key is configured; otherwise, every analysis transparently displays a Rule-Based Fallback label.
        </p>
      </div>
    </div>
  );
};
