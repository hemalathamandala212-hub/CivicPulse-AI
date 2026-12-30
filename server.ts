import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, initSchema, UPLOADS_DIR, writeAuditLog, createNotification } from './server/db.ts';
import {
  ALLOWED_TRANSITIONS,
  attachAuth,
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  requireRole,
  revokeSession,
  setSessionCookie,
  verifyPassword,
} from './server/auth.ts';
import { seedDatabaseIfEmpty } from './server/seed.ts';
import {
  buildPredictiveAnalytics,
  detectRelatedIncidents,
  generateAndStoreIMEForIncident,
  haversineMeters,
} from './server/ime.ts';
import {
  DEPARTMENT_BY_CATEGORY,
  INCIDENT_CATEGORIES,
  analyzeIncidentWithAI,
  generateInvestigationBrief,
  getAIAdapterStatus,
} from './server/ai.ts';

// Boot schema + idempotent sample demonstration seed
initSchema();
seedDatabaseIfEmpty();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(attachAuth);

// Secure static upload serving with path confinement
app.get('/uploads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Image not found' });
    return;
  }
  res.sendFile(resolved);
});

// Secure image upload via multer
const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIMES[file.mimetype] || '.jpg';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIMES[file.mimetype]) {
      cb(new Error('Only JPEG, PNG, and WebP images are permitted (max 5 MB).'));
      return;
    }
    cb(null, true);
  },
});

// Helper to resolve or create a location record near submitted coordinates
function resolveLocationId(params: {
  locationId?: number | null;
  locationName?: string;
  ward?: string;
  address?: string;
  latitude: number;
  longitude: number;
}): { id: number; name: string } {
  if (params.locationId) {
    const existing = db.prepare(`SELECT id, name FROM locations WHERE id = ?`).get(params.locationId) as
      | { id: number; name: string }
      | undefined;
    if (existing) return existing;
  }

  // Match nearby location within 120m to strengthen Infrastructure Memory continuity
  const allLocs = db.prepare(`SELECT id, name, latitude, longitude FROM locations`).all() as Array<{
    id: number;
    name: string;
    latitude: number;
    longitude: number;
  }>;
  for (const loc of allLocs) {
    if (haversineMeters(params.latitude, params.longitude, loc.latitude, loc.longitude) <= 120) {
      return { id: loc.id, name: loc.name };
    }
  }

  const name = params.locationName?.trim() || `Reported Site (${params.latitude.toFixed(4)}, ${params.longitude.toFixed(4)})`;
  const res = db
    .prepare(
      `INSERT INTO locations (name, ward, zone, address, latitude, longitude, asset_type, is_sample)
       VALUES (?, ?, ?, ?, ?, ?, 'Urban Corridor', 0)`
    )
    .run(
      name,
      params.ward?.trim() || 'Citizen Reported Ward',
      'Metro Sector',
      params.address?.trim() || name,
      params.latitude,
      params.longitude
    );
  return { id: Number(res.lastInsertRowid), name };
}

function nextTrackingCode(): string {
  const row = db.prepare(`SELECT MAX(id) AS maxId FROM incidents`).get() as { maxId: number | null };
  const num = 144 + (row.maxId ?? 0);
  return `CP-2026-${String(num).padStart(4, '0')}`;
}

function sanitizeIncidentForPublic(row: any) {
  return {
    id: row.id,
    tracking_code: row.tracking_code,
    title: row.title,
    description: row.description,
    category: row.category,
    severity: row.severity,
    status: row.status,
    location_id: row.location_id,
    location_name: row.location_name,
    ward: row.ward,
    zone: row.zone,
    latitude: row.latitude,
    longitude: row.longitude,
    department_name: row.department_name,
    risk_score: row.risk_score,
    risk_tier: row.risk_tier,
    is_recurrence: row.is_recurrence,
    is_escalated: row.is_escalated,
    is_sample: row.is_sample,
    created_at: row.created_at,
    resolved_at: row.resolved_at,
    updated_at: row.updated_at,
  };
}

// ============================================================
// AUTHENTICATION ROUTES
// ============================================================

const registerSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email().max(150),
  password: z.string().min(8).max(128),
  phone: z.string().max(30).optional().default(''),
  ward: z.string().max(80).optional().default('Ward 149 · Begumpet'),
});

app.post('/api/auth/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const exists = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const roleRow = db.prepare(`SELECT id FROM roles WHERE name = 'citizen'`).get() as { id: number };
  const { hash, salt } = hashPassword(parsed.data.password);
  const result = db
    .prepare(
      `INSERT INTO users (full_name, email, phone, ward, password_hash, password_salt, role_id, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(parsed.data.fullName.trim(), email, parsed.data.phone.trim(), parsed.data.ward.trim(), hash, salt, roleRow.id);

  const userId = Number(result.lastInsertRowid);
  const { token } = createSession(userId);
  setSessionCookie(req, res, token);
  writeAuditLog({
    userId,
    actorEmail: email,
    actorRole: 'citizen',
    action: 'USER_REGISTERED',
    entityType: 'user',
    entityId: userId,
    details: 'New citizen account registered.',
  });

  const user = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.ward, u.department_id, u.is_demo,
              u.email_notifications, u.high_risk_alerts, r.name AS role, r.label AS role_label
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`
    )
    .get(userId);

  res.status(201).json({ token, user });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

app.post('/api/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.ward, u.password_hash, u.password_salt,
              u.department_id, u.is_demo, u.email_notifications, u.high_risk_alerts,
              r.name AS role, r.label AS role_label, d.name AS department_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.email = ?`
    )
    .get(email) as any;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const { token } = createSession(row.id);
  setSessionCookie(req, res, token);
  writeAuditLog({
    userId: row.id,
    actorEmail: row.email,
    actorRole: row.role,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: row.id,
    details: 'Signed into CivicPulse AI session.',
  });

  const { password_hash: _h, password_salt: _s, ...user } = row;
  res.json({ token, user });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.sessionToken) {
    revokeSession(req.sessionToken);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: req.authUser });
});

app.patch('/api/auth/profile', requireAuth, (req, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(100).optional(),
    phone: z.string().max(30).optional(),
    ward: z.string().max(80).optional(),
    emailNotifications: z.boolean().optional(),
    highRiskAlerts: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update payload.' });
    return;
  }
  const u = req.authUser!;
  db.prepare(
    `UPDATE users SET full_name = ?, phone = ?, ward = ?, email_notifications = ?, high_risk_alerts = ? WHERE id = ?`
  ).run(
    parsed.data.fullName?.trim() ?? u.full_name,
    parsed.data.phone?.trim() ?? u.phone,
    parsed.data.ward?.trim() ?? u.ward,
    parsed.data.emailNotifications === undefined ? u.email_notifications : parsed.data.emailNotifications ? 1 : 0,
    parsed.data.highRiskAlerts === undefined ? u.high_risk_alerts : parsed.data.highRiskAlerts ? 1 : 0,
    u.id
  );
  const updated = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.ward, u.department_id, u.is_demo,
              u.email_notifications, u.high_risk_alerts, r.name AS role, r.label AS role_label,
              d.name AS department_name
       FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = ?`
    )
    .get(u.id);
  res.json({ user: updated });
});

// ============================================================
// PUBLIC REFERENCE & TRANSPARENCY ROUTES (NO PII EXPOSED)
// ============================================================

app.get('/api/reference/meta', (_req, res) => {
  const departments = db.prepare(`SELECT id, code, name, category_focus, sla_hours, head_name FROM departments ORDER BY name`).all();
  const locations = db.prepare(`SELECT id, name, ward, zone, address, latitude, longitude, asset_type, is_sample FROM locations ORDER BY name`).all();
  res.json({
    categories: INCIDENT_CATEGORIES,
    departments,
    locations,
    aiStatus: getAIAdapterStatus(),
    sampleDataNotice: 'Deccan Civic Sector demonstration records use fictional municipal scenarios overlaid on realistic Hyderabad coordinates.',
  });
});

app.get('/api/transparency', (_req, res) => {
  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS total_incidents,
        SUM(CASE WHEN status IN ('Resolved','Citizen Confirmation','Closed') THEN 1 ELSE 0 END) AS resolved_incidents,
        SUM(CASE WHEN is_recurrence = 1 THEN 1 ELSE 0 END) AS recurring_incidents,
        SUM(CASE WHEN risk_tier IN ('High','Critical') THEN 1 ELSE 0 END) AS high_risk_incidents,
        SUM(CASE WHEN is_escalated = 1 AND status != 'Closed' THEN 1 ELSE 0 END) AS escalated_open
       FROM incidents`
    )
    .get() as any;

  const analytics = buildPredictiveAnalytics();
  const riskZones = db
    .prepare(
      `SELECT l.id, l.name, l.ward, l.zone, l.latitude, l.longitude, l.asset_type,
              COUNT(i.id) AS incident_count,
              SUM(CASE WHEN i.is_recurrence = 1 THEN 1 ELSE 0 END) AS recurring_count,
              MAX(i.risk_score) AS max_risk_score
       FROM locations l
       LEFT JOIN incidents i ON i.location_id = l.id
       GROUP BY l.id
       ORDER BY max_risk_score DESC`
    )
    .all();

  const recCounts = db
    .prepare(`SELECT status, COUNT(*) AS cnt FROM maintenance_recommendations GROUP BY status`)
    .all();

  res.json({
    isSampleData: true,
    totals,
    resolutionRate: totals.total_incidents ? Math.round((totals.resolved_incidents / totals.total_incidents) * 100) : 0,
    monthlyTrends: analytics.history,
    categoryBreakdown: analytics.categoryBreakdown,
    departmentPerformance: analytics.departmentPerformance,
    riskZones,
    preventiveProgress: recCounts,
  });
});

app.get('/api/map/data', (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const riskTier = typeof req.query.riskTier === 'string' ? req.query.riskTier : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const beforeDate = typeof req.query.beforeDate === 'string' ? req.query.beforeDate : '';

  const clauses: string[] = [];
  const params: any[] = [];
  if (category) {
    clauses.push('i.category = ?');
    params.push(category);
  }
  if (riskTier) {
    clauses.push('i.risk_tier = ?');
    params.push(riskTier);
  }
  if (status === 'unresolved') {
    clauses.push("i.status NOT IN ('Resolved','Citizen Confirmation','Closed')");
  } else if (status === 'recurring') {
    clauses.push('i.is_recurrence = 1');
  } else if (status) {
    clauses.push('i.status = ?');
    params.push(status);
  }
  if (beforeDate) {
    clauses.push('i.created_at <= ?');
    params.push(`${beforeDate} 23:59:59`);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const incidents = db
    .prepare(
      `SELECT i.id, i.tracking_code, i.title, i.description, i.category, i.severity, i.status,
              i.location_id, i.latitude, i.longitude, i.risk_score, i.risk_tier,
              i.is_recurrence, i.is_escalated, i.is_sample, i.created_at, i.resolved_at, i.updated_at,
              l.name AS location_name, l.ward, l.zone, d.name AS department_name
       FROM incidents i
       JOIN locations l ON l.id = i.location_id
       LEFT JOIN departments d ON d.id = i.department_id
       ${whereSql}
       ORDER BY i.risk_score DESC`
    )
    .all(...params)
    .map(sanitizeIncidentForPublic);

  const zones = db
    .prepare(
      `SELECT l.id, l.name, l.ward, l.zone, l.latitude, l.longitude, l.asset_type,
              COUNT(i.id) AS incident_count,
              SUM(CASE WHEN i.is_recurrence = 1 THEN 1 ELSE 0 END) AS recurring_count,
              COALESCE(MAX(i.risk_score), 0) AS max_risk_score
       FROM locations l
       LEFT JOIN incidents i ON i.location_id = l.id
       GROUP BY l.id`
    )
    .all();

  const priorities = db
    .prepare(
      `SELECT mr.id, mr.location_id, mr.priority, mr.title, mr.status, l.name AS location_name, l.latitude, l.longitude
       FROM maintenance_recommendations mr
       JOIN locations l ON l.id = mr.location_id
       WHERE mr.status IN ('Proposed','Scheduled')`
    )
    .all();

  res.json({ incidents, zones, priorities });
});

app.get('/api/analytics/predictive', (_req, res) => {
  res.json(buildPredictiveAnalytics());
});

// ============================================================
// INCIDENT CRUD, SEARCH, PAGINATION, WORKFLOW
// ============================================================

app.get('/api/incidents', requireAuth, (req, res) => {
  const user = req.authUser!;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const riskTier = typeof req.query.riskTier === 'string' ? req.query.riskTier : '';
  const scope = typeof req.query.scope === 'string' ? req.query.scope : '';
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 25));
  const offset = (page - 1) * limit;

  const clauses: string[] = [];
  const params: any[] = [];

  if (scope === 'mine' || user.role === 'citizen') {
    if (scope === 'all_summary') {
      // Allow read-only corridor exploration inside citizen view when explicitly requested
    } else {
      clauses.push('i.reporter_id = ?');
      params.push(user.id);
    }
  } else if (scope === 'assigned' || (user.role === 'field_officer' && scope !== 'all')) {
    clauses.push('i.assigned_officer_id = ?');
    params.push(user.id);
  }

  if (q) {
    clauses.push('(i.title LIKE ? OR i.description LIKE ? OR i.tracking_code LIKE ? OR l.name LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (status) {
    clauses.push('i.status = ?');
    params.push(status);
  }
  if (category) {
    clauses.push('i.category = ?');
    params.push(category);
  }
  if (riskTier) {
    clauses.push('i.risk_tier = ?');
    params.push(riskTier);
  }

  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM incidents i JOIN locations l ON l.id = i.location_id ${whereSql}`)
    .get(...params) as { cnt: number };

  const items = db
    .prepare(
      `SELECT i.*, l.name AS location_name, l.ward, l.zone, l.address,
              d.name AS department_name,
              u.full_name AS reporter_name,
              o.full_name AS officer_name,
              (SELECT image_url FROM incident_images img WHERE img.incident_id = i.id AND img.image_kind = 'report' ORDER BY img.id ASC LIMIT 1) AS thumbnail_url,
              (SELECT provider FROM ai_analyses aa WHERE aa.incident_id = i.id ORDER BY aa.id DESC LIMIT 1) AS ai_provider,
              (SELECT COUNT(*) FROM recurrence_relationships rr WHERE rr.incident_id = i.id) AS related_count
       FROM incidents i
       JOIN locations l ON l.id = i.location_id
       LEFT JOIN departments d ON d.id = i.department_id
       JOIN users u ON u.id = i.reporter_id
       LEFT JOIN users o ON o.id = i.assigned_officer_id
       ${whereSql}
       ORDER BY i.is_escalated DESC, i.risk_score DESC, i.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({
    items,
    total: totalRow.cnt,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(totalRow.cnt / limit)),
  });
});

app.get('/api/incidents/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const incident = db
    .prepare(
      `SELECT i.*, l.name AS location_name, l.ward, l.zone, l.address, l.asset_type,
              d.name AS department_name,
              u.full_name AS reporter_name,
              o.full_name AS officer_name
       FROM incidents i
       JOIN locations l ON l.id = i.location_id
       LEFT JOIN departments d ON d.id = i.department_id
       JOIN users u ON u.id = i.reporter_id
       LEFT JOIN users o ON o.id = i.assigned_officer_id
       WHERE i.id = ?`
    )
    .get(id) as any;

  if (!incident) {
    res.status(404).json({ error: 'Incident not found' });
    return;
  }

  const images = db.prepare(`SELECT * FROM incident_images WHERE incident_id = ? ORDER BY created_at DESC`).all(id);
  const analyses = db.prepare(`SELECT * FROM ai_analyses WHERE incident_id = ? ORDER BY created_at DESC`).all(id);
  const risk = db.prepare(`SELECT * FROM risk_assessments WHERE incident_id = ? ORDER BY created_at DESC LIMIT 1`).get(id) as any;
  const relations = db
    .prepare(
      `SELECT rr.*, r.tracking_code, r.title, r.category, r.status, r.created_at AS related_created_at
       FROM recurrence_relationships rr
       JOIN incidents r ON r.id = rr.related_incident_id
       WHERE rr.incident_id = ?
       ORDER BY rr.confidence DESC`
    )
    .all(id);
  const inspections = db
    .prepare(
      `SELECT fi.*, u.full_name AS officer_name
       FROM field_inspections fi JOIN users u ON u.id = fi.officer_id
       WHERE fi.incident_id = ? ORDER BY fi.created_at DESC`
    )
    .all(id);
  const repairs = db
    .prepare(
      `SELECT rr.*, u.full_name AS officer_name
       FROM repair_records rr JOIN users u ON u.id = rr.officer_id
       WHERE rr.incident_id = ? ORDER BY rr.created_at DESC`
    )
    .all(id);
  const assignments = db
    .prepare(
      `SELECT a.*, d.name AS department_name, o.full_name AS officer_name, b.full_name AS assigned_by_name
       FROM assignments a
       JOIN departments d ON d.id = a.department_id
       LEFT JOIN users o ON o.id = a.officer_id
       JOIN users b ON b.id = a.assigned_by
       WHERE a.incident_id = ? ORDER BY a.created_at DESC`
    )
    .all(id);
  const history = db
    .prepare(`SELECT * FROM historical_records WHERE incident_id = ? ORDER BY created_at DESC`)
    .all(id);

  res.json({
    incident,
    images,
    analyses,
    risk: risk ? { ...risk, factors: JSON.parse(risk.factors_json) } : null,
    relations,
    inspections,
    repairs,
    assignments,
    history,
    allowedNextStatuses: ALLOWED_TRANSITIONS[incident.status] ?? [],
  });
});

// Create Incident + Upload Photo + Run IME + Run AI Intelligence Engine
app.post('/api/incidents', requireAuth, upload.single('photo'), async (req, res) => {
  try {
    const schema = z.object({
      title: z.string().min(4).max(160),
      description: z.string().min(10).max(2000),
      category: z.enum(INCIDENT_CATEGORIES),
      latitude: z.coerce.number().min(-90).max(90),
      longitude: z.coerce.number().min(-180).max(180),
      locationId: z.coerce.number().optional().nullable(),
      locationName: z.string().max(150).optional(),
      ward: z.string().max(80).optional(),
      address: z.string().max(250).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid incident submission.' });
      return;
    }
    const user = req.authUser!;
    const loc = resolveLocationId({
      locationId: parsed.data.locationId,
      locationName: parsed.data.locationName,
      ward: parsed.data.ward,
      address: parsed.data.address,
      latitude: parsed.data.latitude,
      longitude: parsed.data.longitude,
    });

    const deptName = DEPARTMENT_BY_CATEGORY[parsed.data.category] ?? 'Roads & Pavements';
    const deptRow = db.prepare(`SELECT id FROM departments WHERE name = ?`).get(deptName) as { id: number } | undefined;
    const trackingCode = nextTrackingCode();

    const insertRes = db
      .prepare(
        `INSERT INTO incidents (
          tracking_code, title, description, category, severity, status,
          location_id, reporter_id, department_id, latitude, longitude, is_sample
        ) VALUES (?, ?, ?, ?, 'Moderate', 'Submitted', ?, ?, ?, ?, ?, 0)`
      )
      .run(
        trackingCode,
        parsed.data.title.trim(),
        parsed.data.description.trim(),
        parsed.data.category,
        loc.id,
        user.id,
        deptRow?.id ?? null,
        parsed.data.latitude,
        parsed.data.longitude
      );

    const incidentId = Number(insertRes.lastInsertRowid);
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;

    if (imageUrl) {
      db.prepare(
        `INSERT INTO incident_images (incident_id, image_url, image_kind, caption, uploaded_by)
         VALUES (?, ?, 'report', 'Citizen submitted photograph', ?)`
      ).run(incidentId, imageUrl, user.id);
    }

    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
       VALUES (?, ?, 'incident_reported', ?, ?, ?, ?)`
    ).run(loc.id, incidentId, `Reported: ${parsed.data.title.trim()}`, parsed.data.description.trim(), user.full_name, user.role);

    // Step 1: Run Infrastructure Memory Engine (spatial + historical recurrence + risk)
    const ime = generateAndStoreIMEForIncident(incidentId);

    // Step 2: Run AI Intelligence Engine (live Gemini when configured, honest fallback otherwise)
    const aiResult = await analyzeIncidentWithAI({
      title: parsed.data.title.trim(),
      description: parsed.data.description.trim(),
      selectedCategory: parsed.data.category,
      locationName: loc.name,
      imageUrl,
      related: ime.related,
      risk: ime.risk,
    });

    db.prepare(
      `INSERT INTO ai_analyses (
        incident_id, provider, model_name, fallback_reason, predicted_category,
        category_confidence, predicted_severity, severity_confidence, vision_summary,
        duplicate_candidate_id, duplicate_score, recommended_department, summary, next_action, raw_explanation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      incidentId,
      aiResult.provider,
      aiResult.modelName,
      aiResult.fallbackReason,
      aiResult.predictedCategory,
      aiResult.categoryConfidence,
      aiResult.predictedSeverity,
      aiResult.severityConfidence,
      aiResult.visionSummary,
      aiResult.duplicateCandidateId,
      aiResult.duplicateScore,
      aiResult.recommendedDepartment,
      aiResult.summary,
      aiResult.nextAction,
      aiResult.rawExplanation
    );

    const recDeptRow = db.prepare(`SELECT id FROM departments WHERE name = ?`).get(aiResult.recommendedDepartment) as
      | { id: number }
      | undefined;

    db.prepare(
      `UPDATE incidents SET severity = ?, status = 'AI Analyzed', department_id = COALESCE(?, department_id), updated_at = datetime('now') WHERE id = ?`
    ).run(aiResult.predictedSeverity, recDeptRow?.id ?? null, incidentId);

    // Recompute IME risk with AI-assessed severity
    const finalIme = generateAndStoreIMEForIncident(incidentId);

    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
       VALUES (?, ?, 'ai_analyzed', ?, ?, ?, 'system')`
    ).run(
      loc.id,
      incidentId,
      `Analyzed via ${aiResult.provider === 'gemini' ? 'Gemini AI' : 'Rule-Based Fallback'}`,
      `Predicted ${aiResult.predictedCategory} (${Math.round(aiResult.categoryConfidence * 100)}%) · Severity ${aiResult.predictedSeverity} · Risk ${finalIme.risk.score}/100 (${finalIme.risk.tier}).`,
      aiResult.modelName
    );

    if (finalIme.related.length > 0) {
      db.prepare(
        `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
         VALUES (?, ?, 'recurrence_detected', ?, ?, 'Infrastructure Memory Engine', 'system')`
      ).run(
        loc.id,
        incidentId,
        `Linked to ${finalIme.related.length} nearby historical incident(s)`,
        finalIme.related[0].explanation
      );
    }

    // Notify reporter + admins
    createNotification({
      userId: user.id,
      incidentId,
      title: `Report ${trackingCode} analyzed`,
      message: `Risk Index ${finalIme.risk.score}/100 (${finalIme.risk.tier}). ${finalIme.related.length > 0 ? `Detected ${finalIme.related.length} nearby historical incident(s).` : 'Routed for municipal verification.'}`,
      category: 'ai_analysis',
    });
    const admins = db
      .prepare(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin'`)
      .all() as Array<{ id: number }>;
    for (const adm of admins) {
      createNotification({
        userId: adm.id,
        incidentId,
        title: `${finalIme.risk.tier} risk report: ${trackingCode}`,
        message: `${parsed.data.title.trim()} at ${loc.name}${finalIme.related.length > 0 ? ' — possible recurrence detected.' : '.'}`,
        category: finalIme.related.length > 0 ? 'recurrence' : 'workflow',
      });
    }

    writeAuditLog({
      userId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'INCIDENT_CREATED',
      entityType: 'incident',
      entityId: incidentId,
      details: `Created ${trackingCode} at ${loc.name}; provider=${aiResult.provider}; risk=${finalIme.risk.score}.`,
    });

    const createdIncident = db
      .prepare(`SELECT i.*, l.name AS location_name, l.ward FROM incidents i JOIN locations l ON l.id = i.location_id WHERE i.id = ?`)
      .get(incidentId);

    res.status(201).json({
      incident: createdIncident,
      aiAnalysis: aiResult,
      risk: finalIme.risk,
      relatedIncidents: finalIme.related,
      recommendationCreated: finalIme.recommendationCreated,
      imageUrl,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Unable to submit incident right now.' });
  }
});

// Admin: Verify, Assign, Escalate, Approve Completion
app.post('/api/incidents/:id/verify', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });
  if (!ALLOWED_TRANSITIONS[inc.status]?.includes('Verified') && inc.status !== 'Verified') {
    return void res.status(400).json({ error: `Cannot verify incident from status "${inc.status}".` });
  }
  db.prepare(`UPDATE incidents SET status = 'Verified', updated_at = datetime('now') WHERE id = ?`).run(id);
  db.prepare(
    `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
     VALUES (?, ?, 'verified', 'Report verified by administration', ?, ?, 'admin')`
  ).run(inc.location_id, id, req.body?.notes || 'Human verification confirmed report details.', req.authUser!.full_name);
  createNotification({
    userId: inc.reporter_id,
    incidentId: id,
    title: `${inc.tracking_code} verified`,
    message: 'Municipal administration has verified your incident report and queued it for assignment.',
  });
  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: 'admin',
    action: 'INCIDENT_VERIFIED',
    entityType: 'incident',
    entityId: id,
    details: `Verified ${inc.tracking_code}`,
  });
  res.json({ ok: true, status: 'Verified' });
});

app.post('/api/incidents/:id/assign', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    departmentId: z.coerce.number(),
    officerId: z.coerce.number().optional().nullable(),
    deadlineDays: z.coerce.number().min(1).max(60).optional().default(3),
    notes: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return void res.status(400).json({ error: 'Invalid assignment details.' });

  const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });

  const deadlineAt = new Date(Date.now() + parsed.data.deadlineDays * 86400000).toISOString().replace('T', ' ').slice(0, 19);
  db.prepare(
    `UPDATE incidents SET department_id = ?, assigned_officer_id = ?, status = 'Assigned', deadline_at = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(parsed.data.departmentId, parsed.data.officerId ?? null, deadlineAt, id);

  db.prepare(
    `INSERT INTO assignments (incident_id, department_id, officer_id, assigned_by, deadline_at, notes, status)
     VALUES (?, ?, ?, ?, ?, ?, 'Active')`
  ).run(id, parsed.data.departmentId, parsed.data.officerId ?? null, req.authUser!.id, deadlineAt, parsed.data.notes);

  const dept = db.prepare(`SELECT name FROM departments WHERE id = ?`).get(parsed.data.departmentId) as any;
  const officer = parsed.data.officerId
    ? (db.prepare(`SELECT full_name FROM users WHERE id = ?`).get(parsed.data.officerId) as any)
    : null;

  db.prepare(
    `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
     VALUES (?, ?, 'assigned', ?, ?, ?, 'admin')`
  ).run(
    inc.location_id,
    id,
    `Assigned to ${dept?.name || 'Department'}${officer ? ` (${officer.full_name})` : ''}`,
    parsed.data.notes || `SLA target: ${parsed.data.deadlineDays} day(s).`,
    req.authUser!.full_name
  );

  if (parsed.data.officerId) {
    createNotification({
      userId: parsed.data.officerId,
      incidentId: id,
      title: `New assignment: ${inc.tracking_code}`,
      message: `${inc.title} — due within ${parsed.data.deadlineDays} day(s).`,
      category: 'assignment',
    });
  }
  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: 'admin',
    action: 'INCIDENT_ASSIGNED',
    entityType: 'incident',
    entityId: id,
    details: `Assigned ${inc.tracking_code} to dept=${dept?.name} officer=${officer?.full_name || 'unassigned'}`,
  });
  res.json({ ok: true, status: 'Assigned', deadlineAt });
});

app.post('/api/incidents/:id/escalate', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || 'Escalated overdue or recurring high-risk incident.').slice(0, 400);
  const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });

  db.prepare(`UPDATE incidents SET is_escalated = 1, escalation_reason = ?, updated_at = datetime('now') WHERE id = ?`).run(reason, id);
  generateAndStoreIMEForIncident(id);

  db.prepare(
    `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
     VALUES (?, ?, 'escalated', 'Escalated for priority oversight', ?, ?, 'admin')`
  ).run(inc.location_id, id, reason, req.authUser!.full_name);

  if (inc.assigned_officer_id) {
    createNotification({
      userId: inc.assigned_officer_id,
      incidentId: id,
      title: `Escalated: ${inc.tracking_code}`,
      message: reason,
      category: 'escalation',
    });
  }
  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: 'admin',
    action: 'INCIDENT_ESCALATED',
    entityType: 'incident',
    entityId: id,
    details: reason,
  });
  res.json({ ok: true });
});

// Field Officer: Record Inspection & Optional Photo
app.post('/api/incidents/:id/inspections', requireRole('field_officer', 'admin'), upload.single('photo'), (req, res) => {
  const id = Number(req.params.id);
  const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });

  const observations = String(req.body?.observations || '').trim();
  const verifiedSeverity = ['Low', 'Moderate', 'High', 'Critical'].includes(req.body?.verifiedSeverity)
    ? req.body.verifiedSeverity
    : inc.severity;
  const safetyHazard = req.body?.safetyHazard === 'true' || req.body?.safetyHazard === true ? 1 : 0;
  const structuralNotes = String(req.body?.structuralNotes || '').trim();
  if (observations.length < 5) {
    return void res.status(400).json({ error: 'Please record field inspection observations.' });
  }

  const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;
  if (photoUrl) {
    db.prepare(
      `INSERT INTO incident_images (incident_id, image_url, image_kind, caption, uploaded_by)
       VALUES (?, ?, 'inspection', 'Field inspection photograph', ?)`
    ).run(id, photoUrl, req.authUser!.id);
  }

  db.prepare(
    `INSERT INTO field_inspections (incident_id, officer_id, observations, verified_severity, safety_hazard, structural_notes, photo_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.authUser!.id, observations, verifiedSeverity, safetyHazard, structuralNotes, photoUrl);

  const nextStatus = ['Assigned', 'Verified'].includes(inc.status) ? 'Inspection' : inc.status;
  db.prepare(`UPDATE incidents SET severity = ?, status = ?, updated_at = datetime('now') WHERE id = ?`).run(
    verifiedSeverity,
    nextStatus,
    id
  );
  db.prepare(
    `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
     VALUES (?, ?, 'inspection', 'Field inspection recorded', ?, ?, ?)`
  ).run(inc.location_id, id, observations, req.authUser!.full_name, req.authUser!.role);

  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'INSPECTION_RECORDED',
    entityType: 'incident',
    entityId: id,
    details: `Severity=${verifiedSeverity}, Hazard=${safetyHazard}`,
  });
  res.status(201).json({ ok: true, status: nextStatus, photoUrl });
});

// Field Officer: Record Repair Progress / Completion with Before & After Photos
app.post(
  '/api/incidents/:id/repairs',
  requireRole('field_officer', 'admin'),
  upload.fields([
    { name: 'beforePhoto', maxCount: 1 },
    { name: 'afterPhoto', maxCount: 1 },
  ]),
  (req, res) => {
    const id = Number(req.params.id);
    const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
    if (!inc) return void res.status(404).json({ error: 'Incident not found' });

    const actionTaken = String(req.body?.actionTaken || '').trim();
    const materialsUsed = String(req.body?.materialsUsed || '').trim();
    const estimatedCost = Number(req.body?.estimatedCostInr) || 0;
    const targetStatus = req.body?.markResolved === 'true' || req.body?.markResolved === true ? 'Resolved' : 'Repair in Progress';
    const qualityStatus = req.body?.qualityStatus === 'Temporary Patch' ? 'Temporary Patch' : targetStatus === 'Resolved' ? 'Pending Review' : 'In Progress';

    if (actionTaken.length < 5) {
      return void res.status(400).json({ error: 'Please describe the repair action taken.' });
    }

    const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const beforeUrl = files.beforePhoto?.[0] ? `/uploads/${files.beforePhoto[0].filename}` : null;
    const afterUrl = files.afterPhoto?.[0] ? `/uploads/${files.afterPhoto[0].filename}` : null;

    if (beforeUrl) {
      db.prepare(`INSERT INTO incident_images (incident_id, image_url, image_kind, caption, uploaded_by) VALUES (?, ?, 'before', 'Before repair photo', ?)`).run(
        id,
        beforeUrl,
        req.authUser!.id
      );
    }
    if (afterUrl) {
      db.prepare(`INSERT INTO incident_images (incident_id, image_url, image_kind, caption, uploaded_by) VALUES (?, ?, 'after', 'After repair evidence', ?)`).run(
        id,
        afterUrl,
        req.authUser!.id
      );
    }

    const completedAt = targetStatus === 'Resolved' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null;
    db.prepare(
      `INSERT INTO repair_records (incident_id, officer_id, action_taken, materials_used, estimated_cost_inr, quality_status, before_image_url, after_image_url, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, req.authUser!.id, actionTaken, materialsUsed, estimatedCost, qualityStatus, beforeUrl, afterUrl, completedAt);

    const newStatus = targetStatus === 'Resolved' ? 'Citizen Confirmation' : 'Repair in Progress';
    db.prepare(`UPDATE incidents SET status = ?, resolved_at = COALESCE(?, resolved_at), updated_at = datetime('now') WHERE id = ?`).run(
      newStatus,
      completedAt,
      id
    );

    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      inc.location_id,
      id,
      targetStatus === 'Resolved' ? 'repair_completed' : 'repair_started',
      targetStatus === 'Resolved' ? 'Repair completed — awaiting confirmation' : 'Repair work in progress',
      actionTaken,
      req.authUser!.full_name,
      req.authUser!.role
    );

    if (targetStatus === 'Resolved') {
      createNotification({
        userId: inc.reporter_id,
        incidentId: id,
        title: `Please confirm resolution: ${inc.tracking_code}`,
        message: `Field team completed work: "${actionTaken}". Please confirm whether the issue is resolved.`,
        category: 'confirmation',
      });
    }
    writeAuditLog({
      userId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: targetStatus === 'Resolved' ? 'REPAIR_COMPLETED' : 'REPAIR_UPDATED',
      entityType: 'incident',
      entityId: id,
      details: actionTaken.slice(0, 180),
    });
    res.status(201).json({ ok: true, status: newStatus });
  }
);

// Citizen confirmation or Admin close
app.post('/api/incidents/:id/confirm', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const inc = db.prepare(`SELECT * FROM incidents WHERE id = ?`).get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });

  const user = req.authUser!;
  if (user.role !== 'admin' && inc.reporter_id !== user.id) {
    return void res.status(403).json({ error: 'Only the reporting citizen or administrator may confirm resolution.' });
  }

  const confirmed = Boolean(req.body?.confirmed);
  const feedback = String(req.body?.feedback || '').slice(0, 500);

  if (confirmed) {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    db.prepare(
      `UPDATE incidents SET status = 'Closed', citizen_confirmed = 1, citizen_feedback = ?, closed_at = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(feedback, now, id);
    db.prepare(`UPDATE repair_records SET quality_status = 'Approved', approved_by = ? WHERE incident_id = ?`).run(
      user.role === 'admin' ? user.id : null,
      id
    );
    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
       VALUES (?, ?, 'citizen_confirmed', 'Resolution confirmed and closed', ?, ?, ?)`
    ).run(inc.location_id, id, feedback || 'Confirmed resolved.', user.full_name, user.role);
    res.json({ ok: true, status: 'Closed' });
  } else {
    db.prepare(
      `UPDATE incidents SET status = 'Repair in Progress', citizen_confirmed = 0, citizen_feedback = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(feedback, id);
    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role)
       VALUES (?, ?, 'citizen_reopened', 'Issue reopened by citizen', ?, ?, ?)`
    ).run(inc.location_id, id, feedback || 'Reported unresolved during confirmation check.', user.full_name, user.role);
    if (inc.assigned_officer_id) {
      createNotification({
        userId: inc.assigned_officer_id,
        incidentId: id,
        title: `Reopened: ${inc.tracking_code}`,
        message: feedback || 'Citizen reported the issue is not yet resolved.',
        category: 'escalation',
      });
    }
    res.json({ ok: true, status: 'Repair in Progress' });
  }
});

// ============================================================
// INFRASTRUCTURE MEMORY ENGINE, INVESTIGATION & AI CENTER
// ============================================================

app.get('/api/memory/locations', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT l.*,
              COUNT(i.id) AS incident_count,
              SUM(CASE WHEN i.is_recurrence = 1 THEN 1 ELSE 0 END) AS recurring_count,
              COALESCE(MAX(i.risk_score), 0) AS max_risk_score,
              (SELECT COUNT(*) FROM repair_records rr JOIN incidents inc ON inc.id = rr.incident_id WHERE inc.location_id = l.id) AS repair_count
       FROM locations l
       LEFT JOIN incidents i ON i.location_id = l.id
       GROUP BY l.id
       ORDER BY max_risk_score DESC, incident_count DESC`
    )
    .all();
  res.json({ locations: rows });
});

app.get('/api/memory/locations/:locationId', (req, res) => {
  const locationId = Number(req.params.locationId);
  const location = db.prepare(`SELECT * FROM locations WHERE id = ?`).get(locationId) as any;
  if (!location) return void res.status(404).json({ error: 'Location not found' });

  const timeline = db
    .prepare(`SELECT * FROM historical_records WHERE location_id = ? ORDER BY created_at DESC`)
    .all(locationId);
  const incidents = db
    .prepare(
      `SELECT id, tracking_code, title, category, severity, status, risk_score, risk_tier, is_recurrence, created_at, resolved_at
       FROM incidents WHERE location_id = ? ORDER BY created_at DESC`
    )
    .all(locationId);
  const latestRisk = db
    .prepare(`SELECT * FROM risk_assessments WHERE location_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(locationId) as any;
  const recommendations = db
    .prepare(`SELECT * FROM maintenance_recommendations WHERE location_id = ? ORDER BY created_at DESC`)
    .all(locationId);
  const repairs = db
    .prepare(
      `SELECT rr.*, i.tracking_code, u.full_name AS officer_name
       FROM repair_records rr
       JOIN incidents i ON i.id = rr.incident_id
       LEFT JOIN users u ON u.id = rr.officer_id
       WHERE i.location_id = ? ORDER BY rr.created_at DESC`
    )
    .all(locationId);

  const relationships = db
    .prepare(
      `SELECT rr.*, a.tracking_code AS source_code, b.tracking_code AS target_code, b.category AS target_category
       FROM recurrence_relationships rr
       JOIN incidents a ON a.id = rr.incident_id
       JOIN incidents b ON b.id = rr.related_incident_id
       WHERE a.location_id = ?
       ORDER BY rr.confidence DESC`
    )
    .all(locationId);

  res.json({
    location,
    timeline,
    incidents,
    risk: latestRisk ? { ...latestRisk, factors: JSON.parse(latestRisk.factors_json) } : null,
    recommendations,
    repairs,
    relationships,
  });
});

app.get('/api/investigations/:incidentId', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.incidentId);
    const includeLiveAI = req.query.ai === 'true';
    const brief = await generateInvestigationBrief(id, includeLiveAI);
    res.json(brief);
  } catch (err: any) {
    res.status(404).json({ error: err?.message || 'Unable to generate investigation report.' });
  }
});

app.get('/api/ai/overview', requireAuth, (_req, res) => {
  const status = getAIAdapterStatus();
  const recentAnalyses = db
    .prepare(
      `SELECT aa.*, i.tracking_code, i.title, i.risk_score, i.risk_tier
       FROM ai_analyses aa
       JOIN incidents i ON i.id = aa.incident_id
       ORDER BY aa.created_at DESC LIMIT 20`
    )
    .all();
  const recommendations = db
    .prepare(
      `SELECT mr.*, l.name AS location_name, l.ward
       FROM maintenance_recommendations mr
       JOIN locations l ON l.id = mr.location_id
       ORDER BY CASE mr.priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Moderate' THEN 3 ELSE 4 END, mr.created_at DESC`
    )
    .all();
  const providerCounts = db
    .prepare(`SELECT provider, COUNT(*) AS cnt FROM ai_analyses GROUP BY provider`)
    .all();

  res.json({ status, recentAnalyses, recommendations, providerCounts });
});

app.post('/api/ai/reanalyze/:incidentId', requireAuth, async (req, res) => {
  const id = Number(req.params.incidentId);
  const inc = db
    .prepare(`SELECT i.*, l.name AS location_name FROM incidents i JOIN locations l ON l.id = i.location_id WHERE i.id = ?`)
    .get(id) as any;
  if (!inc) return void res.status(404).json({ error: 'Incident not found' });

  const img = db
    .prepare(`SELECT image_url FROM incident_images WHERE incident_id = ? AND image_kind = 'report' LIMIT 1`)
    .get(id) as { image_url: string } | undefined;

  const ime = generateAndStoreIMEForIncident(id);
  const aiResult = await analyzeIncidentWithAI({
    title: inc.title,
    description: inc.description,
    selectedCategory: inc.category,
    locationName: inc.location_name,
    imageUrl: img?.image_url ?? null,
    related: ime.related,
    risk: ime.risk,
  });

  db.prepare(
    `INSERT INTO ai_analyses (
      incident_id, provider, model_name, fallback_reason, predicted_category,
      category_confidence, predicted_severity, severity_confidence, vision_summary,
      duplicate_candidate_id, duplicate_score, recommended_department, summary, next_action, raw_explanation
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    aiResult.provider,
    aiResult.modelName,
    aiResult.fallbackReason,
    aiResult.predictedCategory,
    aiResult.categoryConfidence,
    aiResult.predictedSeverity,
    aiResult.severityConfidence,
    aiResult.visionSummary,
    aiResult.duplicateCandidateId,
    aiResult.duplicateScore,
    aiResult.recommendedDepartment,
    aiResult.summary,
    aiResult.nextAction,
    aiResult.rawExplanation
  );

  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'AI_REANALYZED',
    entityType: 'incident',
    entityId: id,
    details: `Re-analyzed ${inc.tracking_code} with provider=${aiResult.provider}`,
  });

  res.json({ aiAnalysis: aiResult, risk: ime.risk, relatedIncidents: ime.related });
});

app.patch('/api/recommendations/:id', requireRole('admin', 'field_officer'), (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!['Proposed', 'Scheduled', 'Completed', 'Dismissed'].includes(status)) {
    return void res.status(400).json({ error: 'Invalid recommendation status.' });
  }
  db.prepare(`UPDATE maintenance_recommendations SET status = ? WHERE id = ?`).run(status, id);
  writeAuditLog({
    userId: req.authUser!.id,
    actorEmail: req.authUser!.email,
    actorRole: req.authUser!.role,
    action: 'RECOMMENDATION_UPDATED',
    entityType: 'recommendation',
    entityId: id,
    details: `Set status=${status}`,
  });
  res.json({ ok: true, status });
});

// ============================================================
// ADMIN OPS, OFFICERS, AUDIT LOGS, NOTIFICATIONS
// ============================================================

app.get('/api/admin/overview', requireRole('admin'), (_req, res) => {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Submitted' OR status = 'AI Analyzed' THEN 1 ELSE 0 END) AS awaiting_verify,
        SUM(CASE WHEN is_escalated = 1 AND status != 'Closed' THEN 1 ELSE 0 END) AS escalated,
        SUM(CASE WHEN is_recurrence = 1 THEN 1 ELSE 0 END) AS recurring,
        SUM(CASE WHEN risk_tier = 'Critical' THEN 1 ELSE 0 END) AS critical_risk,
        SUM(CASE WHEN status IN ('Resolved','Citizen Confirmation','Closed') THEN 1 ELSE 0 END) AS resolved
       FROM incidents`
    )
    .get();
  const officers = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.ward, d.name AS department_name, u.department_id,
              (SELECT COUNT(*) FROM incidents i WHERE i.assigned_officer_id = u.id AND i.status NOT IN ('Closed','Resolved')) AS active_load
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE r.name = 'field_officer'`
    )
    .all();
  const auditLogs = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30`).all();
  const departments = db.prepare(`SELECT * FROM departments ORDER BY name`).all();
  res.json({ counts, officers, auditLogs, departments });
});

app.get('/api/notifications', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT n.*, i.tracking_code
       FROM notifications n
       LEFT JOIN incidents i ON i.id = n.incident_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC LIMIT 60`
    )
    .all(req.authUser!.id);
  const unread = db
    .prepare(`SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0`)
    .get(req.authUser!.id) as { cnt: number };
  res.json({ notifications: rows, unreadCount: unread.cnt });
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(id, req.authUser!.id);
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.authUser!.id);
  res.json({ ok: true });
});

// Live duplicate check helper for Reporting UI
app.post('/api/ime/check-preview', requireAuth, (req, res) => {
  const lat = Number(req.body?.latitude);
  const lng = Number(req.body?.longitude);
  const category = String(req.body?.category || 'Road Damage & Potholes');
  const title = String(req.body?.title || '');
  const description = String(req.body?.description || '');
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return void res.status(400).json({ error: 'Valid coordinates required.' });
  }
  const nearby = detectRelatedIncidents({
    title,
    description,
    category,
    latitude: lat,
    longitude: lng,
    locationId: Number(req.body?.locationId) || -1,
    maxRadiusMeters: 350,
  });
  res.json({ nearby });
});

// Multer & API error handler
app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err && err instanceof multer.MulterError) {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err && err.message && err.message.includes('images are permitted')) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

const PORT = Number(process.env.PORT) || 3000;

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicPulse AI running on http://localhost:${PORT}`);
  });
}

start();
