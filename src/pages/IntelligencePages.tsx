import React, { useEffect, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Brain, RefreshCw, Wrench } from 'lucide-react';
import { apiFetch, riskTextColor } from '../lib/api';
import type { PageRoute, User } from '../types';

export const AICenterPage: React.FC<{
  user: User | null;
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ user, onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    apiFetch('/api/ai/overview')
      .then((d) => setData(d))
      .catch(() => null);
  };

  useEffect(() => {
    if (user) load();
  }, [user]);

  const reanalyze = async (incidentId: number) => {
    setRunningId(incidentId);
    setMsg('');
    try {
      const res = await apiFetch(`/api/ai/reanalyze/${incidentId}`, { method: 'POST' });
      setMsg(
        `Re-analyzed via ${
          res.aiAnalysis.provider === 'gemini' ? 'Gemini AI (Live)' : 'Rule-Based Fallback (Labeled)'
        }: Risk ${res.risk.score}/100 (${res.risk.tier}).`
      );
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setRunningId(null);
    }
  };

  const updateRec = async (id: number, status: string) => {
    await apiFetch(`/api/recommendations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    load();
  };

  if (!user) {
    return (
      <div className="bg-[#0C1527] border border-slate-800 rounded-xl p-10 text-center space-y-3">
        <p className="text-sm text-slate-300">Sign in to inspect AI adapter status, re-run classification, and manage preventive recommendations.</p>
        <button onClick={() => onNavigate('auth')} className="px-4 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg cursor-pointer">
          Sign in
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Honest Adapter Status */}
      {data?.status && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-1.5">
            <div className="text-xs text-slate-400">Primary Model Adapter</div>
            <div className="font-display font-semibold text-base text-slate-100">Gemini Interactions API</div>
            <div className={`text-xs font-medium ${data.status.gemini.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {data.status.gemini.mode}
            </div>
            <div className="text-[11px] font-mono text-slate-500">Model: {data.status.gemini.model}</div>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-1.5">
            <div className="text-xs text-slate-400">Enterprise Optional Adapter</div>
            <div className="font-display font-semibold text-base text-slate-100">IBM watsonx.ai</div>
            <div className={`text-xs font-medium ${data.status.watsonx.configured ? 'text-cyan-400' : 'text-slate-400'}`}>
              {data.status.watsonx.mode}
            </div>
            <div className="text-[11px] text-slate-500">Modular server connector ready for env keys</div>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-1.5">
            <div className="text-xs text-slate-400">Transparency Safeguard</div>
            <div className="font-display font-semibold text-base text-slate-100">Rule-Based Fallback</div>
            <div className="text-xs text-cyan-300">
              {data.status.fallback.activeByDefault ? 'Active (clearly labeled)' : 'Standby safety net'}
            </div>
            <div className="text-[11px] text-slate-500">Never displays fallback results as live AI output</div>
          </div>
        </div>
      )}

      {msg && (
        <div className="p-3 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-200 text-xs">{msg}</div>
      )}

      {/* Preventive Maintenance Recommendations */}
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
        <h2 className="font-display font-semibold text-lg text-slate-100 flex items-center gap-2">
          <Wrench className="w-4 h-4 text-cyan-400" /> Preventive Maintenance Recommendations
        </h2>
        <div className="divide-y divide-slate-800/70">
          {(data?.recommendations || []).map((rec: any) => (
            <div key={rec.id} className="py-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`font-semibold ${riskTextColor(rec.priority)}`}>{rec.priority} Priority</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-300">{rec.location_name} ({rec.ward})</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">Evidence count: {rec.evidence_count}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-cyan-400">{rec.status}</span>
                </div>
                <div className="text-sm font-medium text-slate-100">{rec.title}</div>
                <p className="text-xs text-slate-300">{rec.recommended_action}</p>
                <p className="text-[11px] text-slate-500">{rec.rationale}</p>
              </div>
              {['admin', 'field_officer'].includes(user.role) && rec.status === 'Proposed' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => updateRec(rec.id, 'Scheduled')}
                    className="px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
                  >
                    Schedule
                  </button>
                  <button
                    onClick={() => updateRec(rec.id, 'Dismissed')}
                    className="px-3 py-1.5 text-xs text-slate-300 border border-slate-700 rounded-lg cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Recent AI Analyses */}
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="font-display font-semibold text-base text-slate-100 flex items-center gap-2">
            <Brain className="w-4 h-4 text-cyan-400" /> Recent Incident Analyses
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="px-4 py-3 font-medium">Incident</th>
                <th className="px-4 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Classification</th>
                <th className="px-4 py-3 font-medium text-right">Confidence</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(data?.recentAnalyses || []).slice(0, 10).map((a: any) => (
                <tr key={a.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <span className="font-mono text-cyan-400">{a.tracking_code}</span>
                    <div className="text-slate-300 truncate max-w-[260px]">{a.title}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={a.provider === 'gemini' ? 'text-emerald-400' : 'text-amber-300'}>
                      {a.provider === 'gemini' ? 'Gemini AI (Live)' : 'Rule-Based Fallback'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {a.predicted_category} · {a.predicted_severity}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-200">
                    {Math.round(a.category_confidence * 100)}%
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      disabled={runningId === a.incident_id}
                      onClick={() => reanalyze(a.incident_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] border border-slate-700 hover:border-cyan-400/50 text-slate-200 rounded cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${runningId === a.incident_id ? 'animate-spin' : ''}`} />
                      Re-analyze
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const AnalyticsPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/analytics/predictive').then((d) => setData(d));
  }, []);

  if (!data) return <div className="py-12 text-center text-sm text-slate-400">Computing historical trend & forecast model...</div>;

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl bg-[#0C1527] border border-amber-500/30 flex items-start gap-3 text-xs text-slate-300">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-medium text-amber-300">Model Scope & Uncertainty Disclosure</div>
          <p>{data.modelType}. {data.confidenceNote}</p>
          <ul className="list-disc pl-4 text-slate-400 space-y-0.5">
            {data.dataLimitations.map((l: string) => <li key={l}>{l}</li>)}
          </ul>
        </div>
      </div>

      {/* Trend & 3-Month Forecast Chart */}
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-semibold text-lg text-slate-100">Incident Trend & 3-Month Statistical Projection</h2>
            <p className="text-xs text-slate-400">
              Solid cyan = recorded incidents · Dashed amber = projected trend · Shaded band = uncertainty range
            </p>
          </div>
          <span className="font-mono text-xs text-slate-400">
            Trend slope: {data.slopePerMonth > 0 ? `+${data.slopePerMonth}` : data.slopePerMonth} / month
          </span>
        </div>

        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.forecastSeries} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} />
              <Tooltip
                contentStyle={{ background: '#0c1527', border: '1px solid #334155', fontSize: 12, color: '#e2e8f0' }}
              />
              <Area type="monotone" dataKey="upperBound" name="Upper Bound" stroke="none" fill="#fbbf24" fillOpacity={0.14} />
              <Area type="monotone" dataKey="lowerBound" name="Lower Bound" stroke="none" fill="#0c1527" fillOpacity={1} />
              <Line type="monotone" dataKey="actual" name="Recorded Incidents" stroke="#22d3ee" strokeWidth={2.5} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="recurring" name="Recurring Flagged" stroke="#fb7185" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="predicted" name="Projected Trend" stroke="#fbbf24" strokeDasharray="5 5" strokeWidth={2} dot={{ r: 4 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <h3 className="font-display font-semibold text-base text-slate-100">Recurrence by Category</h3>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryBreakdown} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                <YAxis type="category" dataKey="category" stroke="#94a3b8" fontSize={10} width={140} />
                <Tooltip contentStyle={{ background: '#0c1527', border: '1px solid #334155', fontSize: 12 }} />
                <Bar dataKey="total" name="Total" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                <Bar dataKey="recurring" name="Recurring" fill="#fbbf24" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <h3 className="font-display font-semibold text-base text-slate-100">Emerging Risk Hotspots</h3>
          <div className="divide-y divide-slate-800/70">
            {data.hotspots.map((h: any) => (
              <div key={h.locationId} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <button
                    onClick={() => onNavigate('memory', h.locationId)}
                    className="text-slate-100 font-medium hover:text-cyan-300 cursor-pointer"
                  >
                    {h.name}
                  </button>
                  <div className="text-slate-500">{h.ward} · {h.total} incident(s) · {h.recurring} recurring</div>
                </div>
                <span className={`font-mono tabular-nums ${riskTextColor(h.maxRisk >= 75 ? 'Critical' : h.maxRisk >= 55 ? 'High' : 'Moderate')}`}>
                  Peak {h.maxRisk}/100
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Department Performance */}
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 overflow-x-auto">
        <h3 className="font-display font-semibold text-base text-slate-100 mb-4">Department Resolution Performance</h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2.5 pr-4 font-medium">Department</th>
              <th className="py-2.5 px-3 font-medium text-right">Assigned</th>
              <th className="py-2.5 px-3 font-medium text-right">Resolved</th>
              <th className="py-2.5 px-3 font-medium text-right">Target SLA</th>
              <th className="py-2.5 px-3 font-medium text-right">Avg Hours</th>
              <th className="py-2.5 pl-3 font-medium text-right">Recurrence %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data.departmentPerformance.map((d: any) => (
              <tr key={d.department}>
                <td className="py-3 pr-4 text-slate-200 font-medium">{d.department}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">{d.total}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-400">{d.resolved}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-400">{d.slaHours}h</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-300">{d.avgResolutionHours || '—'}</td>
                <td className="py-3 pl-3 text-right font-mono tabular-nums text-amber-400">{d.recurringRate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const TransparencyPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/transparency').then((d) => setData(d));
  }, []);

  if (!data) return <div className="py-12 text-center text-sm text-slate-400">Loading anonymized public records...</div>;

  return (
    <div className="space-y-6">
      <div className="text-xs text-slate-400 bg-[#0C1527] border border-slate-800 rounded-xl px-4 py-3">
        Public Transparency View · Citizen names, emails, and phone numbers are removed. Values represent Deccan Civic Sector sample demonstration data.
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Total Logged</div>
          <div className="font-mono text-3xl font-semibold tabular-nums mt-1">{data.totals.total_incidents}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Resolution Rate</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-emerald-400 mt-1">{data.resolutionRate}%</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Recurring Hotspots</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-amber-400 mt-1">{data.totals.recurring_incidents}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">High/Critical Zones</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-rose-400 mt-1">{data.totals.high_risk_incidents}</div>
        </div>
      </div>

      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 overflow-x-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-semibold text-lg text-slate-100">Geographic Risk Zones</h2>
          <button onClick={() => onNavigate('map')} className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer">
            View on interactive map →
          </button>
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2.5 pr-4 font-medium">Corridor</th>
              <th className="py-2.5 px-3 font-medium">Ward / Zone</th>
              <th className="py-2.5 px-3 font-medium text-right">Incidents</th>
              <th className="py-2.5 px-3 font-medium text-right">Recurring</th>
              <th className="py-2.5 pl-3 font-medium text-right">Peak Risk</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data.riskZones.map((z: any) => (
              <tr key={z.id}>
                <td className="py-3 pr-4">
                  <button onClick={() => onNavigate('memory', z.id)} className="text-slate-100 font-medium hover:text-cyan-300 cursor-pointer">
                    {z.name}
                  </button>
                </td>
                <td className="py-3 px-3 text-slate-400">{z.ward} · {z.zone}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">{z.incident_count}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-400">{z.recurring_count || 0}</td>
                <td className={`py-3 pl-3 text-right font-mono tabular-nums ${riskTextColor((z.max_risk_score || 0) >= 75 ? 'Critical' : (z.max_risk_score || 0) >= 55 ? 'High' : 'Moderate')}`}>
                  {z.max_risk_score || 0} / 100
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
