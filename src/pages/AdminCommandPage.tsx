import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSearch, Shield } from 'lucide-react';
import { apiFetch, formatDateTime, riskTextColor } from '../lib/api';
import type { IncidentItem, PageRoute } from '../types';

export const AdminCommandPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [overview, setOverview] = useState<any>(null);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<IncidentItem | null>(null);
  const [deptId, setDeptId] = useState('');
  const [officerId, setOfficerId] = useState('');
  const [deadlineDays, setDeadlineDays] = useState(3);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => {
    Promise.all([
      apiFetch('/api/admin/overview'),
      apiFetch(`/api/incidents?scope=all&limit=50${statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : ''}`),
    ]).then(([ov, inc]) => {
      setOverview(ov);
      setIncidents(inc.items || []);
    });
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const verify = async (id: number) => {
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/incidents/${id}/verify`, { method: 'POST', body: JSON.stringify({}) });
      setMsg('Incident verified.');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const assign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/incidents/${selected.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          departmentId: Number(deptId),
          officerId: officerId ? Number(officerId) : null,
          deadlineDays,
        }),
      });
      setMsg(`Assigned ${selected.tracking_code} with ${deadlineDays}-day SLA.`);
      setSelected(null);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const escalate = async (id: number) => {
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/incidents/${id}/escalate`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Escalated by municipal administrator for SLA/recurrence review.' }),
      });
      setMsg('Incident escalated and risk index updated.');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const approveClose = async (id: number) => {
    setErr('');
    setMsg('');
    try {
      await apiFetch(`/api/incidents/${id}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ confirmed: true, feedback: 'Repair approved by municipal administration.' }),
      });
      setMsg('Incident approved and closed.');
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const c = overview?.counts || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Total Incidents</div>
          <div className="font-mono text-2xl font-semibold tabular-nums mt-1">{c.total ?? 0}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Awaiting Verify</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-cyan-400 mt-1">{c.awaiting_verify ?? 0}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Recurring Failures</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-amber-400 mt-1">{c.recurring ?? 0}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Escalated Open</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-rose-400 mt-1">{c.escalated ?? 0}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
          <div className="text-xs text-slate-400">Resolved / Closed</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-emerald-400 mt-1">{c.resolved ?? 0}</div>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {err}
        </div>
      )}

      {/* Assignment Modal Panel */}
      {selected && overview && (
        <form onSubmit={assign} className="bg-[#0C1527] border border-cyan-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold text-slate-100">
              Assign {selected.tracking_code} — {selected.title}
            </div>
            <button type="button" onClick={() => setSelected(null)} className="text-xs text-slate-400 hover:text-white cursor-pointer">
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <select required value={deptId} onChange={(e) => setDeptId(e.target.value)} className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200">
              <option value="">Select Department</option>
              {overview.departments.map((d: any) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <select value={officerId} onChange={(e) => setOfficerId(e.target.value)} className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200">
              <option value="">Select Field Officer</option>
              {overview.officers.map((o: any) => (
                <option key={o.id} value={o.id}>{o.full_name} ({o.department_name || 'General'} · {o.active_load} active)</option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={60}
              value={deadlineDays}
              onChange={(e) => setDeadlineDays(Number(e.target.value))}
              className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
              placeholder="Deadline (days)"
            />
          </div>
          <button type="submit" className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer">
            Confirm Assignment
          </button>
        </form>
      )}

      {/* Operations Queue */}
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display font-semibold text-base text-slate-100">Incident Operations Queue</h2>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="AI Analyzed">AI Analyzed</option>
            <option value="Verified">Verified</option>
            <option value="Assigned">Assigned</option>
            <option value="Inspection">Inspection</option>
            <option value="Repair in Progress">Repair in Progress</option>
            <option value="Citizen Confirmation">Citizen Confirmation</option>
            <option value="Closed">Closed</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Incident / Location</th>
                <th className="px-4 py-3 font-medium">Dept / Officer</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Risk</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {incidents.map((inc) => (
                <tr key={inc.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-mono text-cyan-400 whitespace-nowrap">
                    {inc.tracking_code}
                    {inc.is_escalated ? <div className="text-[10px] text-rose-400">Escalated</div> : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-100 font-medium">{inc.title}</div>
                    <div className="text-slate-500">
                      {inc.location_name} · {inc.category}
                      {inc.is_recurrence ? ' · Recurring' : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    <div>{inc.department_name || '—'}</div>
                    <div className="text-slate-500">{inc.officer_name || 'Unassigned'}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{inc.status}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap ${riskTextColor(inc.risk_tier)}`}>
                    {inc.risk_score} / 100
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    {['Submitted', 'AI Analyzed'].includes(inc.status) && (
                      <button onClick={() => verify(inc.id)} className="px-2 py-1 text-[11px] border border-cyan-500/40 text-cyan-300 rounded cursor-pointer">
                        Verify
                      </button>
                    )}
                    {inc.status !== 'Closed' && (
                      <button
                        onClick={() => {
                          setSelected(inc);
                          setDeptId(String(inc.department_id || ''));
                          setOfficerId(String(inc.assigned_officer_id || ''));
                        }}
                        className="px-2 py-1 text-[11px] border border-slate-700 text-slate-200 rounded cursor-pointer"
                      >
                        Assign
                      </button>
                    )}
                    {!inc.is_escalated && inc.status !== 'Closed' && (
                      <button onClick={() => escalate(inc.id)} className="px-2 py-1 text-[11px] border border-rose-500/40 text-rose-300 rounded cursor-pointer">
                        Escalate
                      </button>
                    )}
                    {['Resolved', 'Citizen Confirmation'].includes(inc.status) && (
                      <button onClick={() => approveClose(inc.id)} className="px-2 py-1 text-[11px] bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 rounded cursor-pointer">
                        Approve
                      </button>
                    )}
                    <button onClick={() => onNavigate('investigate', inc.id)} className="p-1 text-slate-300 hover:text-cyan-300 cursor-pointer" title="Investigate">
                      <FileSearch className="w-3.5 h-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Log */}
      {overview?.auditLogs && (
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-3">
          <div className="text-sm font-display font-semibold text-slate-100 flex items-center gap-2">
            <Shield className="w-4 h-4 text-cyan-400" /> Governance & Audit Trail
          </div>
          <div className="divide-y divide-slate-800/70 max-h-64 overflow-y-auto text-xs">
            {overview.auditLogs.map((log: any) => (
              <div key={log.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-cyan-400">{log.action}</span>
                  <span className="text-slate-400"> · {log.details}</span>
                  <span className="text-slate-500"> ({log.actor_email})</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 whitespace-nowrap">{formatDateTime(log.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
