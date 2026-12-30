import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { CivicMap, type MapIncidentPoint, type MapZonePoint } from '../components/CivicMap';
import type { PageRoute } from '../types';

export const SmartCityMapPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [incidents, setIncidents] = useState<MapIncidentPoint[]>([]);
  const [zones, setZones] = useState<MapZonePoint[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [riskTier, setRiskTier] = useState('');
  const [status, setStatus] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showZones, setShowZones] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showClusters, setShowClusters] = useState(false);
  const [tileStyle, setTileStyle] = useState<'dark' | 'street'>('dark');
  const [monthOffset, setMonthOffset] = useState(0);
  const [center, setCenter] = useState<[number, number]>([17.436, 78.445]);
  const [zoom, setZoom] = useState(12);

  useEffect(() => {
    apiFetch('/api/reference/meta').then((d) => setCategories(d.categories || []));
  }, []);

  const beforeDate = useMemo(() => {
    if (monthOffset === 0) return '';
    const d = new Date();
    d.setMonth(d.getMonth() - monthOffset);
    return d.toISOString().slice(0, 10);
  }, [monthOffset]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (riskTier) params.set('riskTier', riskTier);
    if (status) params.set('status', status);
    if (beforeDate) params.set('beforeDate', beforeDate);
    apiFetch(`/api/map/data?${params}`).then((d) => {
      setIncidents(d.incidents || []);
      setZones(d.zones || []);
    });
  }, [category, riskTier, status, beforeDate]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const term = searchTerm.trim().toLowerCase();
    if (!term) return;
    const matchZone = zones.find(
      (z) => z.name.toLowerCase().includes(term) || z.ward.toLowerCase().includes(term)
    );
    if (matchZone) {
      setCenter([matchZone.latitude, matchZone.longitude]);
      setZoom(15);
      return;
    }
    const matchInc = incidents.find(
      (i) => i.title.toLowerCase().includes(term) || i.tracking_code.toLowerCase().includes(term)
    );
    if (matchInc) {
      setCenter([matchInc.latitude, matchInc.longitude]);
      setZoom(15);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleSearch} className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search corridor, ward, or tracking ID (e.g., Begumpet)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
            />
          </form>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={riskTier}
            onChange={(e) => setRiskTier(e.target.value)}
            className="px-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
          >
            <option value="">All Risk Levels</option>
            <option value="Critical">Critical Risk</option>
            <option value="High">High Risk</option>
            <option value="Moderate">Moderate Risk</option>
            <option value="Low">Low Risk</option>
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
          >
            <option value="">All Incidents</option>
            <option value="unresolved">Unresolved Only</option>
            <option value="recurring">Recurring Failures Only</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Layers className="w-3.5 h-3.5 text-cyan-400 mr-1" />
            {[
              ['Risk Zones', showZones, () => setShowZones((v) => !v)],
              ['Heatmap', showHeatmap, () => setShowHeatmap((v) => !v)],
              ['Clusters', showClusters, () => setShowClusters((v) => !v)],
            ].map(([label, active, fn]) => (
              <button
                key={label as string}
                type="button"
                onClick={fn as () => void}
                className={`px-3 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-[#070D1A] border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label as string}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTileStyle((s) => (s === 'dark' ? 'street' : 'dark'))}
              className="px-3 py-1.5 rounded-lg border border-slate-700 bg-[#070D1A] text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Basemap: {tileStyle === 'dark' ? 'Midnight' : 'Street'}
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <label htmlFor="historyRange" className="whitespace-nowrap">
              Historical view: <strong className="text-slate-200 font-mono">{beforeDate || 'Present'}</strong>
            </label>
            <input
              id="historyRange"
              type="range"
              min={0}
              max={6}
              value={monthOffset}
              onChange={(e) => setMonthOffset(Number(e.target.value))}
              className="w-28 accent-cyan-400"
            />
          </div>
        </div>
      </div>

      <CivicMap
        incidents={incidents}
        zones={zones}
        showZones={showZones}
        showHeatmap={showHeatmap}
        showClusters={showClusters}
        tileStyle={tileStyle}
        center={center}
        zoom={zoom}
        heightClass="h-[560px]"
        onSelectIncident={(id) => onNavigate('investigate', id)}
        onSelectLocation={(locId) => onNavigate('memory', locId)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400 px-1">
        <div className="flex flex-wrap items-center gap-4">
          <span>Showing <strong className="font-mono text-slate-200">{incidents.length}</strong> sample incident(s)</span>
          <span>·</span>
          <span className="text-rose-400">Critical (75–100)</span>
          <span className="text-amber-400">High (55–74)</span>
          <span className="text-cyan-400">Moderate (30–54)</span>
          <span className="text-emerald-400">Low (0–29)</span>
        </div>
        <span className="text-slate-500">Deccan Civic Sector sample dataset overlaid on real OpenStreetMap coordinates</span>
      </div>
    </div>
  );
};
