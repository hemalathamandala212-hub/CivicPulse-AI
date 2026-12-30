import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Wrench } from 'lucide-react';
import { apiFetch, formatDateTime, riskTextColor } from '../lib/api';
import { RiskBreakdownPanel } from '../components/RiskBreakdown';
import type { LocationItem, PageRoute } from '../types';

export const MemoryTimelinePage: React.FC<{
  initialLocationId?: number | null;
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ initialLocationId, onNavigate }) => {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialLocationId ?? null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/memory/locations')
      .then((d) => {
        const list = d.locations || [];
        setLocations(list);
        if (!selectedId && list.length > 0) {
          setSelectedId(list[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    apiFetch(`/api/memory/locations/${selectedId}`)
      .then((d) => setData(d))
      .finally(() => setLoading(false));
  }, [selectedId]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Location Index */}
      <div className="lg:col-span-4 bg-[#0C1527] border border-slate-800/80 rounded-xl p-4 space-y-2">
        <div className="text-xs font-medium text-slate-400 px-2 pb-1">Monitored Infrastructure Corridors</div>
        <div className="space-y-1.5 max-h-[680px] overflow-y-auto">
          {locations.map((loc) => {
            const active = loc.id === selectedId;
            const tier =
              (loc.max_risk_score ?? 0) >= 75
                ? 'Critical'
                : (loc.max_risk_score ?? 0) >= 55
                  ? 'High'
                  : (loc.max_risk_score ?? 0) >= 30
                    ? 'Moderate'
                    : 'Low';
            return (
              <button
                key={loc.id}
                onClick={() => setSelectedId(loc.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600/15 border-blue-500/40'
                    : 'bg-[#070D1A]/60 border-slate-800/70 hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium text-slate-100 leading-snug">{loc.name}</span>
                  <span className={`font-mono text-xs tabular-nums shrink-0 ${riskTextColor(tier)}`}>
                    {loc.max_risk_score ?? 0}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {loc.ward} · {loc.incident_count ?? 0} incident(s) · {loc.recurring_count ?? 0} recurring
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Longitudinal Memory View */}
      <div className="lg:col-span-8 space-y-6">
        {loading && !data ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading corridor memory...</div>
        ) : data ? (
          <>
            <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-2">
              <div className="text-xs text-cyan-400 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" /> {data.location.ward} · {data.location.zone} · {data.location.asset_type}
              </div>
              <h2 className="font-display text-2xl font-semibold text-slate-50">{data.location.name}</h2>
              <p className="text-xs text-slate-400">
                {data.location.address} · Coordinates:{' '}
                <span className="font-mono tabular-nums">
                  {Number(data.location.latitude).toFixed(4)}, {Number(data.location.longitude).toFixed(4)}
                </span>
              </p>
            </div>

            {data.risk && (
              <RiskBreakdownPanel
                score={data.risk.score}
                tier={data.risk.tier}
                factors={data.risk.factors}
                methodologyNote={data.risk.methodology_note}
              />
            )}

            {/* Preventive Recommendations */}
            {data.recommendations?.length > 0 && (
              <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-3">
                <div className="text-sm font-display font-semibold text-slate-100 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-cyan-400" /> Preventive Maintenance Recommendations
                </div>
                {data.recommendations.map((rec: any) => (
                  <div key={rec.id} className="pt-3 border-t border-slate-800 first:border-0 first:pt-0 space-y-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="font-medium text-slate-100">{rec.title}</span>
                      <span className={riskTextColor(rec.priority)}>{rec.priority} · {rec.status}</span>
                    </div>
                    <p className="text-xs text-slate-300">{rec.recommended_action}</p>
                    <p className="text-[11px] text-slate-500">{rec.rationale}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Chronological Memory Timeline */}
            <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-lg text-slate-100 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-cyan-400" /> Historical Memory Timeline
                </h3>
                <span className="text-xs text-slate-500 font-mono">{data.timeline.length} events</span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {data.timeline.map((ev: any) => (
                  <div key={ev.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-medium text-slate-100">{ev.title}</div>
                      <p className="text-xs text-slate-400 leading-relaxed">{ev.details}</p>
                      <div className="text-[11px] text-slate-500">
                        {ev.actor_name} · {ev.event_type.replace(/_/g, ' ')}
                        {ev.incident_id && (
                          <>
                            {' · '}
                            <button
                              onClick={() => onNavigate('investigate', ev.incident_id)}
                              className="text-cyan-400 hover:text-cyan-300 cursor-pointer"
                            >
                              Inspect incident
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                      {formatDateTime(ev.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
