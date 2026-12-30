import React, { useEffect, useState } from 'react';
import { Download, FileSearch, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiFetch, formatDateTime, riskTextColor } from '../lib/api';
import { exportInvestigationPdf } from '../lib/exportPdf';
import { RiskBreakdownPanel } from '../components/RiskBreakdown';
import type { IncidentItem, PageRoute } from '../types';

export const InvestigationPage: React.FC<{
  initialIncidentId?: number | null;
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ initialIncidentId, onNavigate }) => {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialIncidentId ?? null);
  const [brief, setBrief] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/incidents?scope=all_summary&limit=50')
      .then((d) => {
        const list = d.items || [];
        setIncidents(list);
        if (!selectedId && list.length > 0) {
          const flagship = list.find((x: IncidentItem) => x.tracking_code === 'CP-2026-0142') || list[0];
          setSelectedId(flagship.id);
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  const loadBrief = (id: number, includeLiveAI = false) => {
    setLoading(true);
    setError('');
    apiFetch(`/api/investigations/${id}${includeLiveAI ? '?ai=true' : ''}`)
      .then((d) => setBrief(d))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (selectedId) loadBrief(selectedId, false);
  }, [selectedId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#0C1527] border border-slate-800/80 rounded-xl p-4">
        <div className="flex items-center gap-3 flex-1 min-w-[260px]">
          <FileSearch className="w-4 h-4 text-cyan-400 shrink-0" />
          <select
            value={selectedId ?? ''}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="w-full max-w-lg px-3 py-2 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
          >
            {incidents.map((i) => (
              <option key={i.id} value={i.id}>
                {i.tracking_code} — {i.title} ({i.risk_tier}: {i.risk_score}/100)
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {selectedId && (
            <button
              onClick={() => loadBrief(selectedId, true)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-cyan-200 border border-cyan-500/40 hover:border-cyan-400 rounded-lg cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Enhance with AI
            </button>
          )}
          <button
            disabled={!brief}
            onClick={() => brief && exportInvestigationPdf(brief)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">{error}</div>
      )}

      {loading && (
        <div className="py-12 text-center text-sm text-slate-400">
          Synthesizing historical memory, repair records, and spatial correlations...
        </div>
      )}

      {brief && !loading && (
        <div className="space-y-6">
          {/* Executive Brief */}
          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-mono text-cyan-400">
                  {brief.incident.tracking_code} · {brief.incident.category} · {brief.incident.location_name} ({brief.incident.ward})
                </div>
                <h2 className="font-display text-2xl font-semibold text-slate-50">{brief.incident.title}</h2>
              </div>
              <div className="text-right">
                <div className={`font-display text-lg font-semibold ${riskTextColor(brief.incident.risk_tier)}`}>
                  {brief.incident.risk_tier} Risk ({brief.incident.risk_score}/100)
                </div>
                <div className="text-xs text-slate-400">
                  Narrative source: {brief.provider === 'gemini' ? 'Gemini AI (Live)' : 'Rule-Based Evidence Summary'}
                </div>
              </div>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{brief.executiveSummary}</p>
            <div className="flex flex-wrap gap-3 text-xs text-slate-400 pt-2 border-t border-slate-800">
              <span>Status: {brief.incident.status}</span>
              <span>·</span>
              <span>Severity: {brief.incident.severity}</span>
              <span>·</span>
              <span>Corridor Incidents: {brief.locationIncidents.length}</span>
              <span>·</span>
              <span>Prior Repairs: {brief.repairs.length}</span>
              <span>·</span>
              <button
                onClick={() => onNavigate('memory', brief.incident.location_id)}
                className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                Open Location Memory Timeline →
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* 7 Investigation Questions */}
            <div className="lg:col-span-7 bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <h3 className="font-display font-semibold text-lg text-slate-100">Investigation Findings</h3>
              <div className="divide-y divide-slate-800/70">
                {brief.answers.map((item: any, idx: number) => (
                  <div key={item.question} className="py-3.5 space-y-1">
                    <div className="text-xs font-semibold text-cyan-300">
                      {idx + 1}. {item.question}
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">{item.answer}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Risk Breakdown */}
            <div className="lg:col-span-5 space-y-6">
              <RiskBreakdownPanel
                score={brief.incident.risk_score}
                tier={brief.incident.risk_tier}
                factors={brief.riskFactors}
                methodologyNote={brief.methodologyNote}
              />

              <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                  <ShieldAlert className="w-4 h-4" /> Responsible AI & Evidence Notice
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{brief.disclaimer}</p>
              </div>
            </div>
          </div>

          {/* Related Geographic Incidents */}
          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4 overflow-x-auto">
            <h3 className="font-display font-semibold text-lg text-slate-100">
              Geographic & Historical Relationships ({brief.relatedIncidents.length})
            </h3>
            {brief.relatedIncidents.length === 0 ? (
              <p className="text-xs text-slate-400">No related incidents within 350m corridor.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Related ID</th>
                    <th className="py-2.5 pr-4 font-medium">Relationship</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Distance</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Confidence</th>
                    <th className="py-2.5 font-medium">Correlation Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {brief.relatedIncidents.map((r: any) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-4 font-mono text-cyan-400 whitespace-nowrap">
                        <button onClick={() => setSelectedId(r.related_incident_id)} className="hover:underline cursor-pointer">
                          {r.tracking_code}
                        </button>
                      </td>
                      <td className="py-3 pr-4 text-slate-200 whitespace-nowrap">{r.relationship_type.replace(/_/g, ' ')}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300">{Math.round(r.distance_meters)}m</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300">{Math.round(r.confidence * 100)}%</td>
                      <td className="py-3 text-slate-400">{r.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Prior Repairs */}
          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-3">
            <h3 className="font-display font-semibold text-lg text-slate-100">
              Corridor Repair Records ({brief.repairs.length})
            </h3>
            {brief.repairs.length === 0 ? (
              <p className="text-xs text-slate-400">No completed repairs logged for this corridor yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {brief.repairs.map((rp: any) => (
                  <div key={rp.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="text-slate-100 font-medium">{rp.action_taken}</div>
                      <div className="text-slate-500 mt-0.5">
                        {rp.materials_used || 'Standard materials'} · Officer: {rp.officer_name || 'Assigned'} · {rp.quality_status}
                      </div>
                    </div>
                    <div className="font-mono text-slate-400 whitespace-nowrap">{formatDateTime(rp.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
