export type RoleName = 'citizen' | 'field_officer' | 'admin' | 'public';

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  ward: string;
  role: RoleName;
  role_label: string;
  department_id: number | null;
  department_name?: string | null;
  is_demo: number;
  email_notifications: number;
  high_risk_alerts: number;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  category_focus: string;
  sla_hours: number;
  head_name: string;
}

export interface LocationItem {
  id: number;
  name: string;
  ward: string;
  zone: string;
  address: string;
  latitude: number;
  longitude: number;
  asset_type: string;
  is_sample: number;
  incident_count?: number;
  recurring_count?: number;
  max_risk_score?: number;
  repair_count?: number;
}

export interface IncidentItem {
  id: number;
  tracking_code: string;
  title: string;
  description: string;
  category: string;
  severity: 'Low' | 'Moderate' | 'High' | 'Critical';
  status: string;
  location_id: number;
  location_name: string;
  ward: string;
  zone?: string;
  address?: string;
  reporter_id?: number;
  reporter_name?: string;
  department_id?: number | null;
  department_name?: string | null;
  assigned_officer_id?: number | null;
  officer_name?: string | null;
  latitude: number;
  longitude: number;
  risk_score: number;
  risk_tier: 'Low' | 'Moderate' | 'High' | 'Critical';
  deadline_at?: string | null;
  is_escalated: number;
  escalation_reason?: string | null;
  is_recurrence: number;
  is_sample: number;
  citizen_confirmed?: number | null;
  citizen_feedback?: string | null;
  thumbnail_url?: string | null;
  ai_provider?: string | null;
  related_count?: number;
  created_at: string;
  resolved_at?: string | null;
  closed_at?: string | null;
  updated_at?: string;
}

export interface RiskFactor {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  explanation: string;
}

export interface AIStatusPayload {
  gemini: { configured: boolean; model: string; mode: string };
  watsonx: { configured: boolean; model: string; mode: string };
  fallback: { activeByDefault: boolean; label: string; transparencyNotice: string };
}

export type PageRoute =
  | 'landing'
  | 'auth'
  | 'citizen'
  | 'report'
  | 'my-incidents'
  | 'investigate'
  | 'memory'
  | 'map'
  | 'officer'
  | 'admin'
  | 'ai-center'
  | 'analytics'
  | 'transparency'
  | 'notifications'
  | 'settings';
