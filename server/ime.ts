import { db } from './db.ts';

export interface RiskFactor {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  explanation: string;
}

export interface RiskComputation {
  score: number;
  tier: 'Low' | 'Moderate' | 'High' | 'Critical';
  factors: RiskFactor[];
  methodologyNote: string;
}

export interface RelatedCandidate {
  relatedIncidentId: number;
  trackingCode: string;
  title: string;
  category: string;
  status: string;
  distanceMeters: number;
  textSimilarity: number;
  relationshipType: 'same_category_repeat' | 'post_repair_failure' | 'cross_category_correlation' | 'cluster_hotspot';
  confidence: number;
  explanation: string;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'near', 'road', 'area',
  'very', 'been', 'have', 'after', 'again', 'into', 'over', 'there', 'which',
  'has', 'was', 'were', 'are', 'not', 'but', 'due', 'also', 'when', 'where',
]);

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function textSimilarity(a: string, b: string): number {
  const tokenize = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 2 && !STOPWORDS.has(t))
    );
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const word of setA) {
    if (setB.has(word)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return Number((intersection / union).toFixed(3));
}

const CROSS_CATEGORY_PAIRS: Array<[string, string, string]> = [
  [
    'Road Damage & Potholes',
    'Drainage Blockage',
    'Possible correlation: standing water from blocked drainage can correlate with accelerated surface deterioration nearby. Requires physical inspection to confirm cause.',
  ],
  [
    'Road Damage & Potholes',
    'Water Pipeline Leakage',
    'Possible correlation: subsurface water leakage may soften pavement base layers near the reported road damage. Engineering survey needed to verify.',
  ],
  [
    'Water Pipeline Leakage',
    'Drainage Blockage',
    'Possible correlation: nearby leakage and drainage obstruction share overlapping utility corridors and can amplify localized waterlogging.',
  ],
  [
    'Streetlight Failure',
    'Public Infrastructure Damage',
    'Possible correlation: localized power/conduit disturbances or roadside impact damage can coincide with streetlight outages.',
  ],
  [
    'Repeated Maintenance Failure',
    'Road Damage & Potholes',
    'Possible correlation: prior patch maintenance may not have addressed underlying corridor stress conditions.',
  ],
];

function checkCrossCategoryPair(catA: string, catB: string): string | null {
  for (const [x, y, note] of CROSS_CATEGORY_PAIRS) {
    if ((catA === x && catB === y) || (catA === y && catB === x)) {
      return note;
    }
  }
  return null;
}

export function detectRelatedIncidents(params: {
  incidentId?: number;
  title: string;
  description: string;
  category: string;
  latitude: number;
  longitude: number;
  locationId: number;
  maxRadiusMeters?: number;
}): RelatedCandidate[] {
  const radius = params.maxRadiusMeters ?? 350;
  const rows = db
    .prepare(
      `
      SELECT id, tracking_code, title, description, category, status,
             location_id, latitude, longitude, resolved_at, closed_at, created_at
      FROM incidents
      ${params.incidentId ? 'WHERE id != ?' : ''}
      ORDER BY created_at DESC
      `
    )
    .all(...(params.incidentId ? [params.incidentId] : [])) as Array<{
    id: number;
    tracking_code: string;
    title: string;
    description: string;
    category: string;
    status: string;
    location_id: number;
    latitude: number;
    longitude: number;
    resolved_at: string | null;
    closed_at: string | null;
    created_at: string;
  }>;

  const candidates: RelatedCandidate[] = [];
  const queryText = `${params.title} ${params.description}`;

  for (const row of rows) {
    const distance = Math.round(haversineMeters(params.latitude, params.longitude, row.latitude, row.longitude));
    const sameLocation = row.location_id === params.locationId;
    if (!sameLocation && distance > radius) continue;

    const sim = textSimilarity(queryText, `${row.title} ${row.description}`);
    const sameCategory = row.category === params.category;
    const wasPreviouslyResolved = ['Resolved', 'Citizen Confirmation', 'Closed'].includes(row.status);
    const crossNote = checkCrossCategoryPair(params.category, row.category);

    let relationshipType: RelatedCandidate['relationshipType'] | null = null;
    let explanation = '';
    let confidence = 0.5;

    if (sameCategory && wasPreviouslyResolved && (sameLocation || distance <= 160)) {
      relationshipType = 'post_repair_failure';
      confidence = Math.min(0.96, 0.72 + (1 - Math.min(distance, 200) / 400) * 0.14 + sim * 0.15);
      explanation = `Post-repair recurrence candidate: ${row.tracking_code} (${row.category}) occurred ${distance}m away and was previously marked ${row.status}. Indicates repeated failure after prior resolution.`;
    } else if (sameCategory && (sameLocation || distance <= 220)) {
      relationshipType = 'same_category_repeat';
      confidence = Math.min(0.93, 0.65 + (1 - Math.min(distance, 250) / 500) * 0.15 + sim * 0.18);
      explanation = `Same-category proximity match: ${row.tracking_code} shares category "${row.category}" within ${distance}m${sim > 0.12 ? ' with overlapping incident terms' : ''}.`;
    } else if (crossNote && (sameLocation || distance <= 280)) {
      relationshipType = 'cross_category_correlation';
      confidence = Math.min(0.84, 0.52 + (1 - Math.min(distance, 300) / 600) * 0.2 + sim * 0.1);
      explanation = `${crossNote} (Distance: ${distance}m to ${row.tracking_code}.)`;
    } else if (sameLocation || distance <= 180) {
      relationshipType = 'cluster_hotspot';
      confidence = Math.min(0.75, 0.45 + (1 - Math.min(distance, 200) / 400) * 0.2);
      explanation = `Geographic cluster neighbor: ${row.tracking_code} (${row.category}) is located ${distance}m away in the same infrastructure corridor. Correlation only, not confirmed causal link.`;
    }

    if (relationshipType) {
      candidates.push({
        relatedIncidentId: row.id,
        trackingCode: row.tracking_code,
        title: row.title,
        category: row.category,
        status: row.status,
        distanceMeters: distance,
        textSimilarity: sim,
        relationshipType,
        confidence: Number(confidence.toFixed(2)),
        explanation,
      });
    }
  }

  return candidates.sort((a, b) => b.confidence - a.confidence).slice(0, 8);
}

export function severityPoints(severity: string): number {
  switch (severity) {
    case 'Critical':
      return 25;
    case 'High':
      return 19;
    case 'Moderate':
      return 12;
    default:
      return 6;
  }
}

export function scoreToTier(score: number): 'Low' | 'Moderate' | 'High' | 'Critical' {
  if (score >= 75) return 'Critical';
  if (score >= 55) return 'High';
  if (score >= 30) return 'Moderate';
  return 'Low';
}

export function computeRiskIndex(params: {
  locationId: number;
  severity: string;
  category: string;
  related: RelatedCandidate[];
  unresolvedDays: number;
  isEscalated?: boolean;
}): RiskComputation {
  const historicalCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM incidents WHERE location_id = ?`)
    .get(params.locationId) as { cnt: number };

  const locationCount = historicalCountRow?.cnt ?? 1;
  const repeatCount = params.related.filter(
    (r) => r.relationshipType === 'same_category_repeat' || r.relationshipType === 'post_repair_failure'
  ).length;
  const postRepairCount = params.related.filter((r) => r.relationshipType === 'post_repair_failure').length;
  const crossCategoryCount = params.related.filter((r) => r.relationshipType === 'cross_category_correlation').length;

  // Factor 1: Recurrence Frequency (0-30)
  const f1 = Math.min(30, Math.round(repeatCount * 9 + Math.max(0, locationCount - 1) * 3));
  // Factor 2: Severity Weight (0-25)
  const f2 = severityPoints(params.severity);
  // Factor 3: Unresolved Duration & SLA (0-15)
  const f3 = Math.min(15, Math.round(params.unresolvedDays * 1.1 + (params.isEscalated ? 5 : 0)));
  // Factor 4: Post-Repair Failure Penalty (0-15)
  const f4 = Math.min(15, postRepairCount * 9);
  // Factor 5: Nearby Cluster & Cross-Category Density (0-15)
  const f5 = Math.min(15, crossCategoryCount * 5 + Math.min(5, params.related.length));

  const total = Math.min(100, Math.max(8, f1 + f2 + f3 + f4 + f5));
  const tier = scoreToTier(total);

  const factors: RiskFactor[] = [
    {
      key: 'recurrence_frequency',
      label: 'Recurrence Frequency',
      score: f1,
      maxScore: 30,
      explanation: `${locationCount} recorded incidents at this location; ${repeatCount} share matching category patterns.`,
    },
    {
      key: 'severity_weight',
      label: 'Incident Severity',
      score: f2,
      maxScore: 25,
      explanation: `Current assessed severity level is ${params.severity}.`,
    },
    {
      key: 'unresolved_duration',
      label: 'Unresolved Duration & SLA',
      score: f3,
      maxScore: 15,
      explanation: `${Math.round(params.unresolvedDays)} day(s) unresolved${params.isEscalated ? ' (escalated past SLA)' : ''}.`,
    },
    {
      key: 'post_repair_penalty',
      label: 'Post-Repair Failure History',
      score: f4,
      maxScore: 15,
      explanation:
        postRepairCount > 0
          ? `${postRepairCount} prior resolved/closed incident(s) recurred nearby after repair.`
          : 'No confirmed post-repair recurrence found within radius.',
    },
    {
      key: 'cluster_density',
      label: 'Geographic & Cross-Category Density',
      score: f5,
      maxScore: 15,
      explanation: `${params.related.length} nearby incident(s) in 350m corridor (${crossCategoryCount} cross-category correlation indicator(s)).`,
    },
  ];

  return {
    score: total,
    tier,
    factors,
    methodologyNote:
      'Explainable additive heuristic (0–100) weighted by recurrence, severity, SLA duration, post-repair failure history, and spatial clustering. Correlation indicators require human engineering verification.',
  };
}

export function generateAndStoreIMEForIncident(incidentId: number): {
  related: RelatedCandidate[];
  risk: RiskComputation;
  recommendationCreated: boolean;
} {
  const incident = db
    .prepare(
      `SELECT id, title, description, category, severity, location_id, latitude, longitude, created_at, is_escalated, status
       FROM incidents WHERE id = ?`
    )
    .get(incidentId) as
    | {
        id: number;
        title: string;
        description: string;
        category: string;
        severity: string;
        location_id: number;
        latitude: number;
        longitude: number;
        created_at: string;
        is_escalated: number;
        status: string;
      }
    | undefined;

  if (!incident) {
    throw new Error('Incident not found for IME computation');
  }

  const related = detectRelatedIncidents({
    incidentId: incident.id,
    title: incident.title,
    description: incident.description,
    category: incident.category,
    latitude: incident.latitude,
    longitude: incident.longitude,
    locationId: incident.location_id,
  });

  // Upsert recurrence relationships
  const insertRel = db.prepare(`
    INSERT INTO recurrence_relationships
      (incident_id, related_incident_id, relationship_type, distance_meters, text_similarity, confidence, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(incident_id, related_incident_id) DO UPDATE SET
      relationship_type = excluded.relationship_type,
      distance_meters = excluded.distance_meters,
      text_similarity = excluded.text_similarity,
      confidence = excluded.confidence,
      explanation = excluded.explanation
  `);

  for (const r of related) {
    insertRel.run(
      incident.id,
      r.relatedIncidentId,
      r.relationshipType,
      r.distanceMeters,
      r.textSimilarity,
      r.confidence,
      r.explanation
    );
  }

  const ageDays = Math.max(0, (Date.now() - new Date(incident.created_at).getTime()) / (1000 * 60 * 60 * 24));
  const risk = computeRiskIndex({
    locationId: incident.location_id,
    severity: incident.severity,
    category: incident.category,
    related,
    unresolvedDays: ['Resolved', 'Citizen Confirmation', 'Closed'].includes(incident.status) ? 0 : ageDays,
    isEscalated: Boolean(incident.is_escalated),
  });

  const isRecurrence = related.some(
    (r) => r.relationshipType === 'post_repair_failure' || r.relationshipType === 'same_category_repeat'
  )
    ? 1
    : 0;

  db.prepare(`
    UPDATE incidents
    SET risk_score = ?, risk_tier = ?, is_recurrence = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(risk.score, risk.tier, isRecurrence, incident.id);

  db.prepare(`
    INSERT INTO risk_assessments (incident_id, location_id, score, tier, factors_json, methodology_note)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(incident.id, incident.location_id, risk.score, risk.tier, JSON.stringify(risk.factors), risk.methodologyNote);

  let recommendationCreated = false;
  if (risk.tier === 'Critical' || risk.tier === 'High' || isRecurrence === 1) {
    const existingRec = db
      .prepare(`SELECT id FROM maintenance_recommendations WHERE location_id = ? AND status = 'Proposed'`)
      .get(incident.location_id) as { id: number } | undefined;

    if (!existingRec) {
      const loc = db.prepare(`SELECT name FROM locations WHERE id = ?`).get(incident.location_id) as
        | { name: string }
        | undefined;
      const hasPostRepair = related.some((r) => r.relationshipType === 'post_repair_failure');
      const hasCross = related.some((r) => r.relationshipType === 'cross_category_correlation');

      const actionTitle = hasPostRepair
        ? `Structural Re-inspection at ${loc?.name ?? 'Corridor'}`
        : hasCross
          ? `Joint Utility & Corridor Assessment at ${loc?.name ?? 'Corridor'}`
          : `Preventive Maintenance Sweep at ${loc?.name ?? 'Corridor'}`;

      const recommendedAction = hasPostRepair
        ? `Replace surface-only patching with a full sub-base engineering inspection and quality audit before next repair sign-off.`
        : hasCross
          ? `Coordinate Roads, Drainage, and Water departments for a shared inspection to verify whether nearby utility issues correlate with recurring damage.`
          : `Schedule proactive preventive maintenance and photographic baseline documentation for this recurring location.`;

      const rationale = `Triggered by Risk Index ${risk.score}/100 (${risk.tier}), ${related.length} nearby historical incident(s), and ${hasPostRepair ? 'detected post-repair recurrence' : 'repeated category reports'}. Recommendation supports human engineering review and does not assert confirmed causal failure.`;

      db.prepare(`
        INSERT INTO maintenance_recommendations
          (location_id, incident_id, priority, title, recommended_action, rationale, evidence_count, estimated_prevention_impact, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Proposed')
      `).run(
        incident.location_id,
        incident.id,
        risk.tier,
        actionTitle,
        recommendedAction,
        rationale,
        related.length + 1,
        risk.tier === 'Critical' ? 'High — reduces repeated emergency dispatches' : 'Moderate — improves asset durability'
      );
      recommendationCreated = true;
    }
  }

  return { related, risk, recommendationCreated };
}

export function buildPredictiveAnalytics() {
  const allIncidents = db
    .prepare(
      `
      SELECT i.id, i.category, i.severity, i.status, i.risk_score, i.risk_tier, i.is_recurrence,
             i.location_id, i.created_at, i.resolved_at, i.department_id,
             l.name AS location_name, l.ward,
             d.name AS department_name
      FROM incidents i
      JOIN locations l ON l.id = i.location_id
      LEFT JOIN departments d ON d.id = i.department_id
      ORDER BY i.created_at ASC
      `
    )
    .all() as Array<{
    id: number;
    category: string;
    severity: string;
    status: string;
    risk_score: number;
    risk_tier: string;
    is_recurrence: number;
    location_id: number;
    created_at: string;
    resolved_at: string | null;
    department_id: number | null;
    location_name: string;
    ward: string;
    department_name: string | null;
  }>;

  // Group by YYYY-MM
  const monthlyMap = new Map<string, { month: string; incidents: number; recurring: number; resolved: number }>();
  for (const inc of allIncidents) {
    const key = inc.created_at.slice(0, 7);
    const entry = monthlyMap.get(key) ?? { month: key, incidents: 0, recurring: 0, resolved: 0 };
    entry.incidents += 1;
    if (inc.is_recurrence) entry.recurring += 1;
    if (['Resolved', 'Citizen Confirmation', 'Closed'].includes(inc.status)) entry.resolved += 1;
    monthlyMap.set(key, entry);
  }

  const history = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // Simple ordinary least-squares trend forecast for next 3 months with transparent uncertainty bounds
  const n = history.length;
  const xs = history.map((_, idx) => idx);
  const ys = history.map((h) => h.incidents);
  const meanX = n > 0 ? xs.reduce((a, b) => a + b, 0) / n : 0;
  const meanY = n > 0 ? ys.reduce((a, b) => a + b, 0) / n : 0;
  const denom = xs.reduce((acc, x) => acc + (x - meanX) ** 2, 0) || 1;
  const slope = xs.reduce((acc, x, i) => acc + (x - meanX) * (ys[i] - meanY), 0) / denom;
  const intercept = meanY - slope * meanX;

  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const stdErr =
    n > 2 ? Math.sqrt(residuals.reduce((acc, r) => acc + r ** 2, 0) / (n - 2)) : Math.max(1, meanY * 0.35);

  const lastMonthStr = history[history.length - 1]?.month ?? new Date().toISOString().slice(0, 7);
  const [lastYear, lastMon] = lastMonthStr.split('-').map(Number);

  const forecast: Array<{
    month: string;
    predicted: number | null;
    lowerBound: number | null;
    upperBound: number | null;
    actual: number | null;
    recurring: number | null;
    isForecast: boolean;
  }> = history.map((h) => ({
    month: h.month,
    predicted: null,
    lowerBound: null,
    upperBound: null,
    actual: h.incidents,
    recurring: h.recurring,
    isForecast: false,
  }));

  for (let step = 1; step <= 3; step++) {
    const d = new Date(Date.UTC(lastYear, lastMon - 1 + step, 1));
    const monthLabel = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const rawPred = intercept + slope * (n - 1 + step);
    const boundedPred = Math.max(0, Number(rawPred.toFixed(1)));
    const margin = Number((stdErr * (1 + step * 0.25)).toFixed(1));
    forecast.push({
      month: monthLabel,
      predicted: boundedPred,
      lowerBound: Math.max(0, Number((boundedPred - margin).toFixed(1))),
      upperBound: Number((boundedPred + margin).toFixed(1)),
      actual: null,
      recurring: null,
      isForecast: true,
    });
  }

  // Category recurrence breakdown
  const catMap = new Map<string, { category: string; total: number; recurring: number; avgRisk: number; riskSum: number }>();
  for (const inc of allIncidents) {
    const c = catMap.get(inc.category) ?? { category: inc.category, total: 0, recurring: 0, avgRisk: 0, riskSum: 0 };
    c.total += 1;
    c.recurring += inc.is_recurrence ? 1 : 0;
    c.riskSum += inc.risk_score;
    c.avgRisk = Math.round(c.riskSum / c.total);
    catMap.set(inc.category, c);
  }

  // Department performance
  const deptRows = db.prepare(`SELECT id, name, sla_hours FROM departments ORDER BY name`).all() as Array<{
    id: number;
    name: string;
    sla_hours: number;
  }>;
  const departmentPerformance = deptRows.map((dept) => {
    const items = allIncidents.filter((i) => i.department_id === dept.id);
    const resolved = items.filter((i) => i.resolved_at);
    const avgResolutionHours =
      resolved.length > 0
        ? Math.round(
            resolved.reduce((acc, i) => {
              const diff = new Date(i.resolved_at!).getTime() - new Date(i.created_at).getTime();
              return acc + Math.max(2, diff / (1000 * 60 * 60));
            }, 0) / resolved.length
          )
        : 0;
    const recurringRate = items.length > 0 ? Math.round((items.filter((i) => i.is_recurrence).length / items.length) * 100) : 0;
    return {
      department: dept.name,
      total: items.length,
      resolved: resolved.length,
      slaHours: dept.sla_hours,
      avgResolutionHours,
      recurringRate,
    };
  });

  // Emerging hotspots
  const hotspotMap = new Map<
    number,
    { locationId: number; name: string; ward: string; total: number; recurring: number; maxRisk: number; riskSum: number }
  >();
  for (const inc of allIncidents) {
    const h = hotspotMap.get(inc.location_id) ?? {
      locationId: inc.location_id,
      name: inc.location_name,
      ward: inc.ward,
      total: 0,
      recurring: 0,
      maxRisk: 0,
      riskSum: 0,
    };
    h.total += 1;
    h.recurring += inc.is_recurrence ? 1 : 0;
    h.maxRisk = Math.max(h.maxRisk, inc.risk_score);
    h.riskSum += inc.risk_score;
    hotspotMap.set(inc.location_id, h);
  }

  const hotspots = Array.from(hotspotMap.values())
    .map((h) => ({ ...h, avgRisk: Math.round(h.riskSum / h.total) }))
    .sort((a, b) => b.maxRisk - a.maxRisk || b.recurring - a.recurring)
    .slice(0, 6);

  return {
    totalIncidents: allIncidents.length,
    sampleMonths: n,
    modelType: 'Ordinary Least-Squares Trend Projection with Residual Uncertainty Interval',
    confidenceNote:
      n >= 6
        ? 'Moderate baseline statistical trend (limited demonstration sample; treat as planning indicator only).'
        : 'Low statistical confidence due to limited historical observation window.',
    dataLimitations: [
      'Projections are computed from seeded demonstration records and user-submitted reports inside CivicPulse AI.',
      'Weather events (monsoon peaks), traffic load spikes, and municipal budget schedules are not modeled.',
      'Forecast ranges represent statistical uncertainty bounds, not guaranteed future failure counts.',
    ],
    slopePerMonth: Number(slope.toFixed(2)),
    history,
    forecastSeries: forecast,
    categoryBreakdown: Array.from(catMap.values()).sort((a, b) => b.total - a.total),
    departmentPerformance,
    hotspots,
  };
}
