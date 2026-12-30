import React from 'react';
import { Check } from 'lucide-react';
import { riskTextColor, WORKFLOW_STEPS } from '../lib/api';
import type { RiskFactor } from '../types';

export const RiskBreakdownPanel: React.FC<{
  score: number;
  tier: string;
  factors: RiskFactor[];
  methodologyNote?: string;
}> = ({ score, tier, factors, methodologyNote }) => {
  const barColor =
    tier === 'Critical'
      ? 'bg-rose-500'
      : tier === 'High'
        ? 'bg-amber-500'
        : tier === 'Moderate'
          ? 'bg-cyan-500'
          : 'bg-emerald-500';

  return (
    <div className="bg-[#0C1527] border border-slate-800/80 rounded-xl p-5 space-y-4">
      <div className="flex items-end justify-between gap-4 border-b border-slate-800/70 pb-4">
        <div>
          <div className="text-xs text-slate-400">Explainable Infrastructure Risk Index</div>
          <div className={`text-2xl font-display font-semibold mt-1 ${riskTextColor(tier)}`}>
            {tier} Risk
          </div>
        </div>
        <div className="text-right">
          <span className="font-mono text-3xl font-semibold tabular-nums text-slate-100">{score}</span>
          <span className="font-mono text-sm text-slate-500"> / 100</span>
        </div>
      </div>

      <div className="space-y-3.5">
        {factors.map((f) => {
          const pct = Math.min(100, Math.round((f.score / Math.max(1, f.maxScore)) * 100));
          return (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-slate-200">{f.label}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {f.score} / {f.maxScore} pts
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${barColor} transition-all duration-300`} style={{ width: `${pct}%` }} />
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{f.explanation}</p>
            </div>
          );
        })}
      </div>

      {methodologyNote && (
        <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-800/70 leading-relaxed">
          {methodologyNote}
        </p>
      )}
    </div>
  );
};

export const WorkflowProgress: React.FC<{ currentStatus: string }> = ({ currentStatus }) => {
  const activeIdx = Math.max(0, WORKFLOW_STEPS.indexOf(currentStatus));
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex items-center gap-1 min-w-[720px]">
        {WORKFLOW_STEPS.map((step, idx) => {
          const done = idx < activeIdx;
          const active = idx === activeIdx;
          return (
            <React.Fragment key={step}>
              <div className="flex items-center gap-1.5 shrink-0">
                <div
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono border ${
                    done
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                      : active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 font-semibold'
                        : 'bg-slate-900 border-slate-700 text-slate-500'
                  }`}
                >
                  {done ? <Check className="w-3 h-3" /> : idx + 1}
                </div>
                <span
                  className={`text-[11px] whitespace-nowrap ${
                    active ? 'text-cyan-300 font-medium' : done ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {step}
                </span>
              </div>
              {idx < WORKFLOW_STEPS.length - 1 && (
                <div className={`h-px flex-1 min-w-3 ${idx < activeIdx ? 'bg-emerald-500/40' : 'bg-slate-800'}`} />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
