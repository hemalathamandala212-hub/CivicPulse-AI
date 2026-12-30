import React, { useState } from 'react';
import { Activity, AlertCircle, ArrowLeft, Shield } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { PageRoute, User } from '../types';

interface AuthPageProps {
  onSuccess: (user: User) => void;
  onNavigate: (route: PageRoute) => void;
}

const DEMO_ACCOUNTS = [
  { label: 'Citizen Reporter', name: 'Ananya Rao', email: 'ananya.rao@civicpulse.demo', pass: 'Citizen@2026', desc: 'Report incidents, track history & confirm repairs' },
  { label: 'Field Officer', name: 'Ramesh Kulkarni', email: 'ramesh.k@civicpulse.demo', pass: 'Officer@2026', desc: 'Inspect assigned sites & log repair evidence' },
  { label: 'Municipal Admin', name: 'Priya Menon', email: 'priya.menon@civicpulse.demo', pass: 'Admin@2026', desc: 'Command center, verify, assign, investigate & audit' },
];

export const AuthPage: React.FC<AuthPageProps> = ({ onSuccess, onNavigate }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [ward, setWard] = useState('Ward 149 · Begumpet');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { fullName, email, password, phone, ward };
      const data = await apiFetch<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAuthToken(data.token);
      onSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const quickFillAndLogin = async (acct: (typeof DEMO_ACCOUNTS)[number]) => {
    setMode('login');
    setEmail(acct.email);
    setPassword(acct.pass);
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: acct.email, password: acct.pass }),
      });
      setAuthToken(data.token);
      onSuccess(data.user);
    } catch (err: any) {
      setError(err.message || 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100 flex flex-col">
      <div className="px-6 py-5 border-b border-slate-800/80 flex items-center justify-between max-w-6xl w-full mx-auto">
        <button
          onClick={() => onNavigate('landing')}
          className="flex items-center gap-2 text-sm text-slate-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to CivicPulse AI
        </button>
        <div className="flex items-center gap-2 font-display font-semibold text-base">
          <Activity className="w-4 h-4 text-cyan-400" /> CivicPulse AI
        </div>
      </div>

      <div className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Form */}
        <div className="lg:col-span-7 bg-[#0C1527] border border-slate-800/80 rounded-2xl p-8">
          <div className="flex items-center gap-1 p-1 bg-[#070D1A] border border-slate-800 rounded-lg w-fit mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); }}
              className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Citizen Registration
            </button>
          </div>

          <h1 className="font-display text-2xl font-semibold text-slate-50">
            {mode === 'login' ? 'Access your civic workspace' : 'Create a citizen reporter account'}
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 mb-6">
            {mode === 'login'
              ? 'Sign in with your account credentials or choose a pre-seeded demonstration role.'
              : 'Register to submit geotagged infrastructure reports and confirm repairs.'}
          </p>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={submit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Rohan Verma"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Phone (optional)</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91-98xxx-xxxxx"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Ward / Sector</label>
                    <input
                      value={ward}
                      onChange={(e) => setWard(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@civicpulse.demo"
                className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
              <input
                required
                type="password"
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                className="w-full px-3.5 py-2.5 text-sm bg-[#070D1A] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-medium bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white rounded-lg transition-colors cursor-pointer"
            >
              {loading ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>

        {/* Evaluation Quick Demo Roles */}
        <div className="lg:col-span-5 space-y-4">
          <div className="text-xs font-medium text-cyan-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" /> Demonstration Environment Accounts
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            For technical evaluation, select any role below to sign directly into the Deccan Civic Sector sample dataset. Passwords are stored salted and scrypt-hashed in the server database.
          </p>
          <div className="space-y-3">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={loading}
                onClick={() => quickFillAndLogin(acct)}
                className="w-full text-left p-4 rounded-xl bg-[#0C1527] border border-slate-800/80 hover:border-cyan-400/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-100">{acct.label}</span>
                  <span className="text-[11px] font-mono text-cyan-400">Enter role →</span>
                </div>
                <div className="text-xs text-slate-400 mt-1">{acct.desc}</div>
                <div className="text-[11px] font-mono text-slate-500 mt-2">
                  {acct.email} · {acct.pass}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
