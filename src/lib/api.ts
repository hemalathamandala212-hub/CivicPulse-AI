let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  const isFormData = options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function riskTextColor(tier: string): string {
  switch (tier) {
    case 'Critical':
      return 'text-rose-400';
    case 'High':
      return 'text-amber-400';
    case 'Moderate':
      return 'text-cyan-400';
    default:
      return 'text-emerald-400';
  }
}

export function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 10);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const WORKFLOW_STEPS = [
  'Submitted',
  'AI Analyzed',
  'Verified',
  'Assigned',
  'Inspection',
  'Repair in Progress',
  'Resolved',
  'Citizen Confirmation',
  'Closed',
];

export const SAMPLE_IMAGES = {
  hero: '/src/assets/images/hero_civic_command_1798624643680.jpg',
  pothole: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
  water: '/src/assets/images/incident_water_leak_1798624643076.jpg',
  drain: '/src/assets/images/incident_drainage_block_1798624644569.jpg',
  light: '/src/assets/images/incident_streetlight_out_1798624644916.jpg',
  corridor: '/src/assets/images/investigation_corridor_1798624645459.jpg',
};
