import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DB_PATH = path.join(DATA_DIR, 'civicpulse.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE CHECK (name IN ('citizen', 'field_officer', 'admin', 'public')),
      label TEXT NOT NULL,
      permissions_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      category_focus TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      sla_hours INTEGER NOT NULL DEFAULT 72,
      head_name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      ward TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role_id INTEGER NOT NULL REFERENCES roles(id),
      department_id INTEGER REFERENCES departments(id),
      is_demo INTEGER NOT NULL DEFAULT 0,
      email_notifications INTEGER NOT NULL DEFAULT 1,
      high_risk_alerts INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      ward TEXT NOT NULL,
      zone TEXT NOT NULL,
      address TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      asset_type TEXT NOT NULL DEFAULT 'Mixed Corridor',
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN (
        'Road Damage & Potholes',
        'Water Pipeline Leakage',
        'Drainage Blockage',
        'Streetlight Failure',
        'Public Infrastructure Damage',
        'Repeated Maintenance Failure'
      )),
      severity TEXT NOT NULL DEFAULT 'Moderate' CHECK (severity IN ('Low', 'Moderate', 'High', 'Critical')),
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN (
        'Submitted',
        'AI Analyzed',
        'Verified',
        'Assigned',
        'Inspection',
        'Repair in Progress',
        'Resolved',
        'Citizen Confirmation',
        'Closed'
      )),
      location_id INTEGER NOT NULL REFERENCES locations(id),
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      department_id INTEGER REFERENCES departments(id),
      assigned_officer_id INTEGER REFERENCES users(id),
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      risk_score INTEGER NOT NULL DEFAULT 0,
      risk_tier TEXT NOT NULL DEFAULT 'Low' CHECK (risk_tier IN ('Low', 'Moderate', 'High', 'Critical')),
      deadline_at TEXT,
      is_escalated INTEGER NOT NULL DEFAULT 0,
      escalation_reason TEXT,
      is_recurrence INTEGER NOT NULL DEFAULT 0,
      is_sample INTEGER NOT NULL DEFAULT 0,
      citizen_confirmed INTEGER,
      citizen_feedback TEXT,
      resolved_at TEXT,
      closed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS incident_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      image_url TEXT NOT NULL,
      image_kind TEXT NOT NULL DEFAULT 'report' CHECK (image_kind IN ('report', 'inspection', 'before', 'after')),
      caption TEXT DEFAULT '',
      uploaded_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      provider TEXT NOT NULL CHECK (provider IN ('gemini', 'watsonx', 'rule_based_fallback')),
      model_name TEXT NOT NULL,
      fallback_reason TEXT,
      predicted_category TEXT NOT NULL,
      category_confidence REAL NOT NULL,
      predicted_severity TEXT NOT NULL,
      severity_confidence REAL NOT NULL,
      vision_summary TEXT,
      duplicate_candidate_id INTEGER REFERENCES incidents(id),
      duplicate_score REAL DEFAULT 0,
      recommended_department TEXT NOT NULL,
      summary TEXT NOT NULL,
      next_action TEXT NOT NULL,
      raw_explanation TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS risk_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER REFERENCES incidents(id) ON DELETE CASCADE,
      location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
      tier TEXT NOT NULL CHECK (tier IN ('Low', 'Moderate', 'High', 'Critical')),
      factors_json TEXT NOT NULL,
      methodology_note TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS historical_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      incident_id INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL CHECK (event_type IN (
        'incident_reported',
        'ai_analyzed',
        'verified',
        'assigned',
        'inspection',
        'repair_started',
        'repair_completed',
        'recurrence_detected',
        'escalated',
        'citizen_confirmed',
        'citizen_reopened',
        'closed'
      )),
      title TEXT NOT NULL,
      details TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      officer_id INTEGER REFERENCES users(id),
      assigned_by INTEGER NOT NULL REFERENCES users(id),
      deadline_at TEXT,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Completed', 'Reassigned', 'Escalated')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS field_inspections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      officer_id INTEGER NOT NULL REFERENCES users(id),
      observations TEXT NOT NULL,
      verified_severity TEXT NOT NULL CHECK (verified_severity IN ('Low', 'Moderate', 'High', 'Critical')),
      safety_hazard INTEGER NOT NULL DEFAULT 0,
      structural_notes TEXT DEFAULT '',
      photo_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS repair_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      officer_id INTEGER NOT NULL REFERENCES users(id),
      action_taken TEXT NOT NULL,
      materials_used TEXT DEFAULT '',
      estimated_cost_inr INTEGER DEFAULT 0,
      quality_status TEXT NOT NULL DEFAULT 'Pending Review' CHECK (quality_status IN ('In Progress', 'Pending Review', 'Approved', 'Temporary Patch')),
      before_image_url TEXT,
      after_image_url TEXT,
      completed_at TEXT,
      approved_by INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS recurrence_relationships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      related_incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      relationship_type TEXT NOT NULL CHECK (relationship_type IN (
        'same_category_repeat',
        'post_repair_failure',
        'cross_category_correlation',
        'cluster_hotspot'
      )),
      distance_meters REAL NOT NULL,
      text_similarity REAL NOT NULL,
      confidence REAL NOT NULL,
      explanation TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(incident_id, related_incident_id)
    );

    CREATE TABLE IF NOT EXISTS maintenance_recommendations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
      incident_id INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
      priority TEXT NOT NULL CHECK (priority IN ('Low', 'Moderate', 'High', 'Critical')),
      title TEXT NOT NULL,
      recommended_action TEXT NOT NULL,
      rationale TEXT NOT NULL,
      evidence_count INTEGER NOT NULL DEFAULT 1,
      estimated_prevention_impact TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Scheduled', 'Completed', 'Dismissed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      incident_id INTEGER REFERENCES incidents(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'workflow',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_incidents_location ON incidents(location_id);
    CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
    CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incidents(reporter_id);
    CREATE INDEX IF NOT EXISTS idx_incidents_officer ON incidents(assigned_officer_id);
    CREATE INDEX IF NOT EXISTS idx_historical_location ON historical_records(location_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_recurrence_inc ON recurrence_relationships(incident_id);
  `);
}

export function writeAuditLog(params: {
  userId?: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: number | null;
  details: string;
}): void {
  db.prepare(`
    INSERT INTO audit_logs (user_id, actor_email, actor_role, action, entity_type, entity_id, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.userId ?? null,
    params.actorEmail,
    params.actorRole,
    params.action,
    params.entityType,
    params.entityId ?? null,
    params.details
  );
}

export function createNotification(params: {
  userId: number;
  incidentId?: number | null;
  title: string;
  message: string;
  category?: string;
}): void {
  db.prepare(`
    INSERT INTO notifications (user_id, incident_id, title, message, category)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    params.userId,
    params.incidentId ?? null,
    params.title,
    params.message,
    params.category ?? 'workflow'
  );
}
