import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  MapPin,
  PlusCircle,
  Search,
  Upload,
} from 'lucide-react';
import { apiFetch, formatShortDate, riskTextColor } from '../lib/api';
import { CivicMap } from '../components/CivicMap';
import { RiskBreakdownPanel, WorkflowProgress } from '../components/RiskBreakdown';
import type { IncidentItem, LocationItem, PageRoute, User } from '../types';

export const CitizenDashboard: React.FC<{
  user: User;
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ user, onNavigate }) => {
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/incidents?scope=mine&limit=20'),
      apiFetch('/api/notifications'),
    ])
      .then(([incRes, notifRes]) => {
        setIncidents(incRes.items || []);
        setNotifications(notifRes.notifications || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const awaitingConfirm = incidents.filter((i) => i.status === 'Citizen Confirmation');
  const openCount = incidents.filter((i) => i.status !== 'Closed').length;
  const recurringCount = incidents.filter((i) => i.is_recurrence === 1).length;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Your Submitted Reports</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-slate-100 mt-1">{incidents.length}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Active / In Progress</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-cyan-400 mt-1">{openCount}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Awaiting Confirmation</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-amber-400 mt-1">{awaitingConfirm.length}</div>
        </div>
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5">
          <div className="text-xs text-slate-400">Recurring Alerts</div>
          <div className="font-mono text-3xl font-semibold tabular-nums text-rose-400 mt-1">{recurringCount}</div>
        </div>
      </div>

      {awaitingConfirm.length > 0 && (
        <div className="bg-[#0C1527] border border-amber-500/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display font-semibold text-base text-amber-300">
                Action needed: confirm completed repair
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Field teams completed repair work on the report(s) below. Verify on site before closure.
              </p>
            </div>
            <button
              onClick={() => onNavigate('my-incidents')}
              className="px-4 py-2 text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Review & Confirm
            </button>
          </div>
          {awaitingConfirm.map((inc) => (
            <div key={inc.id} className="text-xs text-slate-300 pt-2 border-t border-slate-800 flex items-center justify-between gap-4">
              <span>
                <span className="font-mono text-amber-300">{inc.tracking_code}</span> · {inc.title} ({inc.location_name})
              </span>
              <span className="text-slate-500">{formatShortDate(inc.updated_at || inc.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-lg text-slate-100">Recent Reports</h2>
            <button
              onClick={() => onNavigate('report')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" /> Report New Issue
            </button>
          </div>

          {loading ? (
            <div className="text-xs text-slate-400 py-8 text-center">Loading your reports...</div>
          ) : incidents.length === 0 ? (
            <div className="text-xs text-slate-400 py-8 text-center">
              You have not submitted any reports yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {incidents.slice(0, 6).map((inc) => (
                <div key={inc.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-cyan-400">{inc.tracking_code}</span>
                      <span>·</span>
                      <span>{inc.category}</span>
                      <span>·</span>
                      <span className={riskTextColor(inc.risk_tier)}>{inc.risk_tier} ({inc.risk_score}/100)</span>
                    </div>
                    <div className="text-sm font-medium text-slate-100 mt-1 truncate">{inc.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{inc.location_name} · {inc.status}</div>
                  </div>
                  <button
                    onClick={() => onNavigate('investigate', inc.id)}
                    className="px-3 py-1.5 text-xs text-slate-200 border border-slate-700 hover:border-cyan-400/50 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Investigate
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-lg text-slate-100">Updates</h2>
            <button onClick={() => onNavigate('notifications')} className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer">
              View all
            </button>
          </div>
          <div className="divide-y divide-slate-800/80">
            {notifications.slice(0, 5).map((n) => (
              <div key={n.id} className="py-3 space-y-1">
                <div className="text-xs font-medium text-slate-200">{n.title}</div>
                <div className="text-[11px] text-slate-400 leading-relaxed">{n.message}</div>
              </div>
            ))}
            {notifications.length === 0 && <p className="text-xs text-slate-500 py-6">No notifications yet.</p>}
          </div>
          <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
            Signed in as {user.full_name} · {user.ward}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ReportIncidentPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [categories, setCategories] = useState<string[]>([
    'Road Damage & Potholes',
    'Water Pipeline Leakage',
    'Drainage Blockage',
    'Streetlight Failure',
    'Public Infrastructure Damage',
    'Repeated Maintenance Failure',
  ]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Road Damage & Potholes');
  const [locationId, setLocationId] = useState<string>('');
  const [locationName, setLocationName] = useState('');
  const [ward, setWard] = useState('Ward 149');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({ lat: 17.44484, lng: 78.46343 });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [nearbyPreview, setNearbyPreview] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/reference/meta').then((d) => {
      setLocations(d.locations || []);
      if (d.categories?.length) setCategories(d.categories);
      if (d.locations?.length) {
        const bg = d.locations.find((l: LocationItem) => l.name.includes('Begumpet')) || d.locations[0];
        setLocationId(String(bg.id));
        setLocationName(bg.name);
        setWard(bg.ward);
        setCoords({ lat: bg.latitude, lng: bg.longitude });
      }
    });
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      apiFetch('/api/ime/check-preview', {
        method: 'POST',
        body: JSON.stringify({
          latitude: coords.lat,
          longitude: coords.lng,
          category,
          title,
          description,
          locationId: locationId ? Number(locationId) : undefined,
        }),
      })
        .then((d) => setNearbyPreview(d.nearby || []))
        .catch(() => setNearbyPreview([]));
    }, 350);
    return () => clearTimeout(timer);
  }, [coords.lat, coords.lng, category, locationId]);

  const handleSelectLocation = (val: string) => {
    setLocationId(val);
    const match = locations.find((l) => String(l.id) === val);
    if (match) {
      setLocationName(match.name);
      setWard(match.ward);
      setCoords({ lat: match.latitude, lng: match.longitude });
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const useBrowserLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setCoords({ lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }),
      () => setError('Unable to read browser location. Pick a point on the map instead.')
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('title', title);
      form.append('description', description);
      form.append('category', category);
      form.append('latitude', String(coords.lat));
      form.append('longitude', String(coords.lng));
      if (locationId) form.append('locationId', locationId);
      form.append('locationName', locationName);
      form.append('ward', ward);
      if (photo) form.append('photo', photo);

      const data = await apiFetch('/api/incidents', { method: 'POST', body: form });
      setResult(data);
    } catch (err: any) {
      setError(err.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    const { incident, aiAnalysis, risk, relatedIncidents } = result;
    return (
      <div className="space-y-6">
        <div className="bg-[#0C1527] border border-cyan-500/40 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-cyan-300 text-xs font-medium">
            <CheckCircle2 className="w-4 h-4" /> Incident Persisted · {incident.tracking_code}
          </div>
          <h2 className="font-display text-2xl font-semibold text-slate-50">{incident.title}</h2>
          <p className="text-sm text-slate-300">{aiAnalysis.summary}</p>
          <div className="text-xs text-slate-400 flex flex-wrap gap-x-4 gap-y-1 pt-2 border-t border-slate-800">
            <span>
              Analysis Provider:{' '}
              <strong className={aiAnalysis.provider === 'gemini' ? 'text-emerald-400' : 'text-amber-300'}>
                {aiAnalysis.provider === 'gemini' ? 'Gemini AI (Live)' : 'Rule-Based Fallback (Labeled)'}
              </strong>
            </span>
            <span>Predicted Category: {aiAnalysis.predictedCategory} ({Math.round(aiAnalysis.categoryConfidence * 100)}%)</span>
            <span>Severity: {aiAnalysis.predictedSeverity} ({Math.round(aiAnalysis.severityConfidence * 100)}%)</span>
            <span>Recommended Dept: {aiAnalysis.recommendedDepartment}</span>
          </div>
          {aiAnalysis.fallbackReason && (
            <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-lg p-3">
              Fallback Note: {aiAnalysis.fallbackReason}
            </p>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              onClick={() => onNavigate('investigate', incident.id)}
              className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer"
            >
              Open Investigation Report
            </button>
            <button
              onClick={() => { setResult(null); setTitle(''); setDescription(''); setPhoto(null); setPhotoPreview(null); }}
              className="px-4 py-2 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg cursor-pointer"
            >
              Submit Another Report
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <RiskBreakdownPanel
            score={risk.score}
            tier={risk.tier}
            factors={risk.factors}
            methodologyNote={risk.methodologyNote}
          />

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-4">
            <h3 className="font-display font-semibold text-base text-slate-100">
              Infrastructure Memory Matches ({relatedIncidents.length})
            </h3>
            {relatedIncidents.length === 0 ? (
              <p className="text-xs text-slate-400">No nearby historical matches found within 350m corridor.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {relatedIncidents.map((r: any) => (
                  <div key={r.relatedIncidentId} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-cyan-400">{r.trackingCode}</span>
                      <span className="text-slate-400 font-mono tabular-nums">{r.distanceMeters}m · {Math.round(r.confidence * 100)}%</span>
                    </div>
                    <div className="text-xs font-medium text-slate-200">{r.title}</div>
                    <div className="text-[11px] text-slate-400">{r.explanation}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="text-xs text-slate-300 pt-3 border-t border-slate-800">
              Recommended Next Action: <span className="text-cyan-300">{aiAnalysis.nextAction}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-[#0C1527] border border-slate-800/80 rounded-xl p-6 space-y-5">
        {error && (
          <div className="p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Incident Headline</label>
          <input
            required
            minLength={4}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Recurring asphalt pothole near metro pillar"
            className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Infrastructure Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Known Corridor (Demo Presets)</label>
            <select
              value={locationId}
              onChange={(e) => handleSelectLocation(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
            >
              <option value="">Custom Map Coordinates</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name} ({l.ward})</option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Detailed Description</label>
          <textarea
            required
            rows={4}
            minLength={10}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe severity, duration, whether a previous repair failed, or nearby water/drainage issues..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">Upload Photograph (optional · JPEG/PNG/WebP, max 5MB)</label>
          <label className="flex flex-col items-center justify-center border border-dashed border-slate-700 hover:border-cyan-400/60 rounded-xl p-5 cursor-pointer bg-[#070D1A] transition-colors">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoChange} className="sr-only" />
            {photoPreview ? (
              <img src={photoPreview} alt="Preview" className="max-h-40 rounded-lg object-cover" />
            ) : (
              <div className="flex flex-col items-center text-xs text-slate-400 gap-1.5">
                <Upload className="w-5 h-5 text-cyan-400" />
                <span>Click to attach site photo for vision analysis & audit record</span>
              </div>
            )}
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 px-4 text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
        >
          {submitting ? 'Analyzing with IME & AI Engine...' : 'Submit Report & Run AI Analysis'}
        </button>
      </div>

      <div className="lg:col-span-5 space-y-5">
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" /> Click map to pin location
            </span>
            <button
              type="button"
              onClick={useBrowserLocation}
              className="text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              Use my GPS
            </button>
          </div>
          <CivicMap
            pickerMode
            showZones={false}
            pickedCoords={coords}
            center={[coords.lat, coords.lng]}
            zoom={14}
            heightClass="h-[260px]"
            onPickCoords={(lat, lng) => {
              setCoords({ lat, lng });
              setLocationId('');
            }}
          />
          <div className="text-[11px] font-mono tabular-nums text-slate-400">
            Lat: {coords.lat.toFixed(6)} · Lng: {coords.lng.toFixed(6)}
          </div>
        </div>

        {/* Live IME Proximity Preview */}
        <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5" /> Live Infrastructure Memory Check
          </div>
          {nearbyPreview.length === 0 ? (
            <p className="text-xs text-slate-400">No historical incidents within 350m of selected coordinates.</p>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-300">
                {nearbyPreview.length} nearby incident(s) detected in this corridor. Submitting here will automatically check for recurrence and generate risk factors.
              </p>
              {nearbyPreview.slice(0, 3).map((n) => (
                <div key={n.relatedIncidentId} className="text-[11px] border-t border-slate-800 pt-2">
                  <div className="flex justify-between">
                    <span className="font-mono text-cyan-400">{n.trackingCode}</span>
                    <span className="text-slate-500 font-mono">{n.distanceMeters}m</span>
                  </div>
                  <div className="text-slate-200">{n.title}</div>
                  <div className="text-slate-500">{n.category} · {n.status}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </form>
  );
};

export const MyIncidentsPage: React.FC<{
  onNavigate: (route: PageRoute, param?: number | null) => void;
}> = ({ onNavigate }) => {
  const [items, setItems] = useState<IncidentItem[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ scope: 'mine', limit: '50' });
    if (q) params.set('q', q);
    if (statusFilter) params.set('status', statusFilter);
    apiFetch(`/api/incidents?${params}`)
      .then((d) => setItems(d.items || []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const openDetail = async (id: number) => {
    const data = await apiFetch(`/api/incidents/${id}`);
    setSelected(data);
    setFeedback('');
    setActionMsg('');
  };

  const confirmResolution = async (id: number, confirmed: boolean) => {
    await apiFetch(`/api/incidents/${id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ confirmed, feedback }),
    });
    setActionMsg(confirmed ? 'Confirmed resolved and closed.' : 'Reopened and returned to repair team.');
    await openDetail(id);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search by tracking ID, title, or location..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#0C1527] border border-slate-800 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-[#0C1527] border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="">All Statuses</option>
          <option value="Submitted">Submitted</option>
          <option value="AI Analyzed">AI Analyzed</option>
          <option value="Verified">Verified</option>
          <option value="Assigned">Assigned</option>
          <option value="Citizen Confirmation">Awaiting Confirmation</option>
          <option value="Closed">Closed</option>
        </select>
        <button onClick={load} className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg cursor-pointer">
          Apply
        </button>
      </div>

      <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Incident</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Risk</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {loading && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading incidents...</td></tr>
            )}
            {!loading && items.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No matching incidents found.</td></tr>
            )}
            {items.map((inc) => (
              <tr key={inc.id} className="hover:bg-slate-800/30 transition-colors">
                <td className="px-4 py-3 font-mono text-cyan-400 whitespace-nowrap">{inc.tracking_code}</td>
                <td className="px-4 py-3">
                  <div className="text-slate-100 font-medium">{inc.title}</div>
                  <div className="text-slate-500">{inc.location_name} · {formatShortDate(inc.created_at)}</div>
                </td>
                <td className="px-4 py-3 text-slate-300">{inc.category}</td>
                <td className="px-4 py-3 text-slate-300">{inc.status}</td>
                <td className={`px-4 py-3 font-mono tabular-nums text-right ${riskTextColor(inc.risk_tier)}`}>
                  {inc.risk_score} / 100
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                  <button
                    onClick={() => openDetail(inc.id)}
                    className="px-2.5 py-1 text-slate-200 border border-slate-700 hover:border-cyan-400/50 rounded cursor-pointer"
                  >
                    Track
                  </button>
                  <button
                    onClick={() => onNavigate('investigate', inc.id)}
                    className="px-2.5 py-1 text-cyan-300 hover:text-cyan-200 cursor-pointer"
                  >
                    <FileSearch className="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="bg-[#0C1527] border border-cyan-500/30 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-mono text-cyan-400">{selected.incident.tracking_code} · {selected.incident.status}</div>
              <h3 className="font-display text-xl font-semibold text-slate-100 mt-1">{selected.incident.title}</h3>
              <p className="text-xs text-slate-400 mt-1">{selected.incident.description}</p>
            </div>
            <button onClick={() => setSelected(null)} className="text-xs text-slate-400 hover:text-white cursor-pointer">
              Close panel
            </button>
          </div>

          <WorkflowProgress currentStatus={selected.incident.status} />

          {actionMsg && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">{actionMsg}</div>
          )}

          {selected.incident.status === 'Citizen Confirmation' && (
            <div className="bg-[#070D1A] border border-amber-500/40 rounded-lg p-4 space-y-3">
              <div className="text-xs font-medium text-amber-300">Confirm resolution status</div>
              <input
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Optional note on repair quality..."
                className="w-full px-3 py-2 text-xs bg-[#0C1527] border border-slate-700 rounded-lg text-slate-100"
              />
              <div className="flex gap-3">
                <button
                  onClick={() => confirmResolution(selected.incident.id, true)}
                  className="px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                >
                  Yes, Resolved — Close Issue
                </button>
                <button
                  onClick={() => confirmResolution(selected.incident.id, false)}
                  className="px-4 py-2 text-xs font-medium bg-rose-600/20 hover:bg-rose-600/30 text-rose-200 border border-rose-500/40 rounded-lg cursor-pointer"
                >
                  Not Resolved — Reopen
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 border-t border-slate-800 pt-4">
            <div className="text-xs font-medium text-slate-300">Status History</div>
            {selected.history.map((h: any) => (
              <div key={h.id} className="flex items-start justify-between gap-4 text-xs py-1.5 border-b border-slate-800/50">
                <div>
                  <span className="text-slate-100 font-medium">{h.title}</span>
                  <span className="text-slate-500"> · {h.details}</span>
                </div>
                <span className="text-slate-500 font-mono whitespace-nowrap">{formatShortDate(h.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
