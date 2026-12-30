import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, ClipboardCheck, HardHat } from 'lucide-react';
import { apiFetch, formatShortDate, riskTextColor } from '../lib/api';
import { CivicMap } from '../components/CivicMap';
import type { IncidentItem, PageRoute } from '../types';

export const FieldOfficerPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Inspection form
  const [obs, setObs] = useState('');
  const [verifiedSev, setVerifiedSev] = useState('High');
  const [safetyHazard, setSafetyHazard] = useState(false);
  const [inspPhoto, setInspPhoto] = useState<File | null>(null);

  // Repair form
  const [actionTaken, setActionTaken] = useState('');
  const [materials, setMaterials] = useState('');
  const [cost, setCost] = useState('');
  const [qualityStatus, setQualityStatus] = useState('Permanent Fix');
  const [beforePhoto, setBeforePhoto] = useState<File | null>(null);
  const [afterPhoto, setAfterPhoto] = useState<File | null>(null);
  const [markResolved, setMarkResolved] = useState(true);

  const load = () => {
    setLoading(true);
    apiFetch('/api/incidents?scope=assigned&limit=40')
      .then((d) => setIncidents(d.items || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const selectIncident = async (id: number) => {
    setMsg('');
    setErr('');
    const d = await apiFetch(`/api/incidents/${id}`);
    setSelected(d);
    setVerifiedSev(d.incident.severity);
  };

  const submitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setErr('');
    setMsg('');
    try {
      const form = new FormData();
      form.append('observations', obs);
      form.append('verifiedSeverity', verifiedSev);
      form.append('safetyHazard', String(safetyHazard));
      if (inspPhoto) form.append('photo', inspPhoto);
      await apiFetch(`/api/incidents/${selected.incident.id}/inspections`, { method: 'POST', body: form });
      setObs('');
      setInspPhoto(null);
      setMsg('Inspection observations recorded and saved to database.');
      await selectIncident(selected.incident.id);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const submitRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setErr('');
    setMsg('');
    try {
      const form = new FormData();
      form.append('actionTaken', actionTaken);
      form.append('materialsUsed', materials);
      form.append('estimatedCostInr', cost || '0');
      form.append('qualityStatus', qualityStatus === 'Temporary Patch' ? 'Temporary Patch' : 'Pending Review');
      form.append('markResolved', String(markResolved));
      if (beforePhoto) form.append('beforePhoto', beforePhoto);
      if (afterPhoto) form.append('afterPhoto', afterPhoto);
      await apiFetch(`/api/incidents/${selected.incident.id}/repairs`, { method: 'POST', body: form });
      setActionTaken('');
      setMaterials('');
      setCost('');
      setBeforePhoto(null);
      setAfterPhoto(null);
      setMsg(markResolved ? 'Repair completed and submitted for citizen confirmation.' : 'Repair progress saved.');
      await selectIncident(selected.incident.id);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Assignment queue */}
        <div className="lg:col-span-5 bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base text-slate-100 flex items-center gap-2">
              <HardHat className="w-4 h-4 text-cyan-400" /> Assigned Queue ({incidents.length})
            </h2>
          </div>

          {loading ? (
            <div className="text-xs text-slate-400 py-6">Loading assignments...</div>
          ) : incidents.length === 0 ? (
            <div className="text-xs text-slate-400 py-6">No incidents currently assigned.</div>
          ) : (
            <div className="space-y-2 max-h-[540px] overflow-y-auto">
              {incidents.map((inc) => (
                <button
                  key={inc.id}
                  onClick={() => selectIncident(inc.id)}
                  className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    selected?.incident?.id === inc.id
                      ? 'bg-blue-600/15 border-blue-500/40'
                      : 'bg-[#070D1A]/70 border-slate-800/70 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-cyan-400">{inc.tracking_code}</span>
                    <span className={riskTextColor(inc.risk_tier)}>{inc.risk_tier} ({inc.risk_score})</span>
                  </div>
                  <div className="text-sm font-medium text-slate-100 mt-1">{inc.title}</div>
                  <div className="text-[11px] text-slate-400 mt-1">
                    {inc.status} · {inc.location_name}
                    {inc.is_escalated ? ' · Overdue Escalation' : ''}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Map + Selected work panel */}
        <div className="lg:col-span-7 space-y-5">
          <CivicMap
            incidents={incidents.map((i) => ({ ...i }))}
            showZones={false}
            heightClass="h-[260px]"
            onSelectIncident={(id) => selectIncident(id)}
          />

          {msg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> {msg}
            </div>
          )}
          {err && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">{err}</div>
          )}

          {selected ? (
            <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="text-xs font-mono text-cyan-400">{selected.incident.tracking_code} · {selected.incident.status}</div>
                  <h3 className="font-display text-xl font-semibold text-slate-100 mt-1">{selected.incident.title}</h3>
                  <p className="text-xs text-slate-400 mt-1">{selected.incident.description}</p>
                </div>
                <button
                  onClick={() => onNavigate('investigate', selected.incident.id)}
                  className="px-3 py-1.5 text-xs text-cyan-300 border border-slate-700 rounded-lg cursor-pointer"
                >
                  Open Investigation
                </button>
              </div>

              {/* Record Field Inspection */}
              <form onSubmit={submitInspection} className="space-y-3 border-b border-slate-800 pb-6">
                <div className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-cyan-400" /> Record Field Inspection
                </div>
                <textarea
                  required
                  rows={2}
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  placeholder="Enter on-site measurements, drainage observations, or safety concerns..."
                  className="w-full px-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
                />
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <select
                    value={verifiedSev}
                    onChange={(e) => setVerifiedSev(e.target.value)}
                    className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
                  >
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-slate-300">
                    <input type="checkbox" checked={safetyHazard} onChange={(e) => setSafetyHazard(e.target.checked)} />
                    Immediate safety hazard
                  </label>
                  <label className="flex items-center gap-1.5 text-cyan-400 cursor-pointer ml-auto">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{inspPhoto ? inspPhoto.name : 'Attach photo'}</span>
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setInspPhoto(e.target.files?.[0] || null)} />
                  </label>
                </div>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 rounded-lg cursor-pointer">
                  Save Inspection Observation
                </button>
              </form>

              {/* Record Repair Evidence */}
              <form onSubmit={submitRepair} className="space-y-3">
                <div className="text-sm font-semibold text-slate-100">Update Repair Progress & Evidence</div>
                <textarea
                  required
                  rows={2}
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="Describe repair work completed (e.g., sub-base compaction, culvert clearing, asphalt overlay)..."
                  className="w-full px-3 py-2 text-xs bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <input
                    value={materials}
                    onChange={(e) => setMaterials(e.target.value)}
                    placeholder="Materials used"
                    className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
                  />
                  <input
                    type="number"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    placeholder="Est. cost (INR)"
                    className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100"
                  />
                  <select
                    value={qualityStatus}
                    onChange={(e) => setQualityStatus(e.target.value)}
                    className="px-3 py-2 bg-[#070D1A] border border-slate-700 rounded-lg text-slate-200"
                  >
                    <option value="Permanent Fix">Permanent Fix</option>
                    <option value="Temporary Patch">Temporary Patch</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <label className="cursor-pointer text-cyan-400">
                    Before Photo: {beforePhoto ? beforePhoto.name : 'Upload'}
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setBeforePhoto(e.target.files?.[0] || null)} />
                  </label>
                  <label className="cursor-pointer text-cyan-400">
                    After Photo: {afterPhoto ? afterPhoto.name : 'Upload'}
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setAfterPhoto(e.target.files?.[0] || null)} />
                  </label>
                  <label className="flex items-center gap-1.5 ml-auto">
                    <input type="checkbox" checked={markResolved} onChange={(e) => setMarkResolved(e.target.checked)} />
                    Mark resolved for citizen confirmation
                  </label>
                </div>
                <button type="submit" className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer">
                  Submit Repair Record
                </button>
              </form>

              {selected.repairs?.length > 0 && (
                <div className="pt-4 border-t border-slate-800 space-y-2 text-xs">
                  <div className="font-medium text-slate-300">Repair Log</div>
                  {selected.repairs.map((r: any) => (
                    <div key={r.id} className="text-slate-400 flex justify-between">
                      <span>{r.action_taken} ({r.quality_status})</span>
                      <span className="font-mono">{formatShortDate(r.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-8 text-center text-xs text-slate-400">
              Select an assigned incident from the queue or click a pin on the map to record inspection observations and repair evidence.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
