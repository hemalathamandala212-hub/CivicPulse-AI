import React, { useEffect, useState } from 'react';
import { ArrowRight, Brain, Clock, FileSearch, Map as MapIcon, ShieldCheck } from 'lucide-react';
import { apiFetch, SAMPLE_IMAGES } from '../lib/api';
import type { PageRoute, User } from '../types';

interface LandingProps {
  user: User | null;
  onNavigate: (route: PageRoute, param?: number | null) => void;
}

export const LandingPage: React.FC<LandingProps> = ({ user, onNavigate }) => {
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/transparency')
      .then((d) => setStats(d))
      .catch(() => null);
  }, []);

  const primaryAction = () => {
    if (!user) return onNavigate('auth');
    if (user.role === 'admin') return onNavigate('admin');
    if (user.role === 'field_officer') return onNavigate('officer');
    return onNavigate('citizen');
  };

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070D1A]/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            onClick={() => onNavigate('landing')}
            className="font-display font-bold text-lg tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            CivicPulse AI
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <a href="#innovations" className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
              Memory Engine
            </a>
            <button
              onClick={() => onNavigate('map')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              City Map
            </button>
            <button
              onClick={() => onNavigate('analytics')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Analytics
            </button>
            <button
              onClick={() => onNavigate('transparency')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Transparency
            </button>
          </nav>

          <button
            onClick={primaryAction}
            className="px-4 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? 'Open Workspace' : 'Sign in'}
          </button>
        </div>
      </header>

      {/* Hero Split */}
      <section className="relative border-b border-slate-800/70">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium text-cyan-400 tracking-wide">
              IBM SkillsBuild & Magic Bus India Foundation Innovation Project
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-semibold leading-[1.08] tracking-tight text-slate-50 [text-wrap:balance]">
              Don't just report city problems. Predict them. Prevent them.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              CivicPulse AI connects citizen reports, historical repair logs, and geospatial correlation rules inside the Infrastructure Memory Engine so municipalities stop patching the same road failure twice.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                onClick={primaryAction}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {user ? 'Go to Dashboard' : 'Launch Demo Workspace'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Explore City Map
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full min-h-[300px] lg:h-full rounded-2xl overflow-hidden border border-slate-800/80 bg-[#0C1527]">
              <img
                src={SAMPLE_IMAGES.hero}
                alt="Aerial view of modern metropolitan flyover and road network at twilight"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070D1A]/85 via-[#070D1A]/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-col gap-1">
                <span className="text-xs text-cyan-300 font-medium">Deccan Civic Sector · Sample Demonstration Dataset</span>
                <span className="text-sm text-slate-100">
                  Flagship Corridor: Begumpet Flyover Service Road (Ward 149) — 4 linked recurring incidents tracked
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column proof strip */}
        <div className="border-t border-slate-800/70 bg-[#0A1120]">
          <div className="max-w-7xl mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-slate-100">
                {stats?.totals?.total_incidents ?? 18}
              </div>
              <div className="text-xs text-slate-400 mt-1">Tracked sample incidents across 8 wards</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-cyan-400">
                {stats?.totals?.recurring_incidents ?? 6}
              </div>
              <div className="text-xs text-slate-400 mt-1">Recurring failures flagged by Memory Engine</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-slate-100">
                {stats?.resolutionRate ?? 56}%
              </div>
              <div className="text-xs text-slate-400 mt-1">Historical resolution rate (sample period)</div>
            </div>
            <div>
              <div className="font-mono text-3xl font-semibold tabular-nums text-amber-400">
                {stats?.totals?.high_risk_incidents ?? 5}
              </div>
              <div className="text-xs text-slate-400 mt-1">High or critical risk zones prioritized</div>
            </div>
          </div>
        </div>
      </section>

      {/* Five Core Innovations */}
      <section id="innovations" className="max-w-7xl mx-auto px-6 py-20 space-y-12">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-medium text-cyan-400">Core Engineering Architecture</p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-50 [text-wrap:balance]">
            Five capabilities built beyond complaint logging
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            Every submitted report triggers persistent relational storage, spatial recurrence matching, explainable risk scoring, and AI-assisted human review.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#0C1527] border border-slate-800/80 rounded-xl p-7 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="text-xs text-slate-400">01 · Core Module</div>
              <h3 className="font-display text-xl font-semibold text-slate-100">Infrastructure Memory Engine (IME)</h3>
              <p className="text-sm text-slate-400 leading-relaxed max-w-2xl">
                Maintains longitudinal memory for every city corridor—connecting past citizen reports, field inspections, temporary patches, and post-repair recurrences into one auditable timeline.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-xs text-slate-300 border-t border-slate-800/80 pt-4">
              <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-cyan-400" /> Corridor Timeline</span>
              <span className="flex items-center gap-1.5"><FileSearch className="w-3.5 h-3.5 text-cyan-400" /> Post-Repair Detection</span>
              <span className="flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-cyan-400" /> Cross-Category Correlations</span>
            </div>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-7 space-y-3">
            <div className="text-xs text-slate-400">02 · Spatial Layer</div>
            <h3 className="font-display text-xl font-semibold text-slate-100">Geointelligence Map</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Interactive Leaflet mapping with risk zones, incident clustering, heatmap density overlays, category filters, and historical timeline exploration.
            </p>
            <button onClick={() => onNavigate('map')} className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 pt-2 cursor-pointer">
              Open Smart City Map <MapIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-7 space-y-3">
            <div className="text-xs text-slate-400">03 · Responsible AI</div>
            <h3 className="font-display text-xl font-semibold text-slate-100">Explainable Risk Index</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Every 0–100 score discloses its five weighted drivers: recurrence frequency, severity, unresolved SLA duration, post-repair failures, and cluster density.
            </p>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-7 space-y-3">
            <div className="text-xs text-slate-400">04 · Investigation Desk</div>
            <h3 className="font-display text-xl font-semibold text-slate-100">AI Infrastructure Investigation</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Select any incident to answer seven core engineering questions using historical evidence, then export a structured Investigation PDF.
            </p>
          </div>

          <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-7 space-y-3">
            <div className="text-xs text-slate-400">05 · Modular Pipeline</div>
            <h3 className="font-display text-xl font-semibold text-slate-100">AI & Preventive Actions</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Server-side Gemini classification with optional IBM watsonx adapter hooks and an honest, clearly labeled rule-based fallback when keys are unset.
            </p>
            <button onClick={() => onNavigate('ai-center')} className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-400 hover:text-cyan-300 pt-2 cursor-pointer">
              Inspect AI Center <Brain className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Flagship Case Study */}
      <section className="border-y border-slate-800/70 bg-[#0A1120]">
        <div className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-800/80 h-full min-h-[280px]">
              <img
                src={SAMPLE_IMAGES.corridor}
                alt="Municipal engineer reviewing urban drainage and road conditions on a tablet"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <div className="text-xs font-medium text-amber-400">Demonstration Scenario · Sample Data</div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
              Begumpet Flyover Service Road (Ward 149)
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Over six months in our sample dataset, a pothole near Pillar 114 received two temporary asphalt patches while an adjacent storm drain inlet repeatedly clogged. When CP-2026-0142 was reported at the same corridor, the Infrastructure Memory Engine automatically linked all four events, elevated the Risk Index, flagged possible cross-category correlation with the drainage inlet, and recommended a joint sub-base inspection.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                onClick={() => onNavigate('investigate')}
                className="px-4 py-2.5 text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-colors cursor-pointer"
              >
                Open Investigation Workspace
              </button>
              <button
                onClick={() => onNavigate('memory')}
                className="px-4 py-2.5 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 rounded-lg transition-colors cursor-pointer"
              >
                Explore Corridor Timeline
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <div>CivicPulse AI · Sample demonstration data overlaid on Deccan Metro coordinates</div>
        <div className="flex items-center gap-6">
          <button onClick={() => onNavigate('transparency')} className="hover:text-slate-300 cursor-pointer">
            Public Transparency
          </button>
          <button onClick={() => onNavigate('analytics')} className="hover:text-slate-300 cursor-pointer">
            Predictive Analytics
          </button>
          <button onClick={() => onNavigate('auth')} className="hover:text-slate-300 cursor-pointer">
            Portal Login
          </button>
        </div>
      </footer>
    </div>
  );
};
