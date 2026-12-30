import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { UPLOADS_DIR, db } from './db.ts';
import type { RelatedCandidate, RiskComputation } from './ime.ts';

export const INCIDENT_CATEGORIES = [
  'Road Damage & Potholes',
  'Water Pipeline Leakage',
  'Drainage Blockage',
  'Streetlight Failure',
  'Public Infrastructure Damage',
  'Repeated Maintenance Failure',
] as const;

export const DEPARTMENT_BY_CATEGORY: Record<string, string> = {
  'Road Damage & Potholes': 'Roads & Pavements',
  'Water Pipeline Leakage': 'Water Supply & Pipelines',
  'Drainage Blockage': 'Storm Drainage & Sewerage',
  'Streetlight Failure': 'Street Lighting & Electrical',
  'Public Infrastructure Damage': 'Public Infrastructure & Safety',
  'Repeated Maintenance Failure': 'Roads & Pavements',
};

export interface AIAnalysisOutput {
  provider: 'gemini' | 'watsonx' | 'rule_based_fallback';
  modelName: string;
  fallbackReason: string | null;
  predictedCategory: string;
  categoryConfidence: number;
  predictedSeverity: 'Low' | 'Moderate' | 'High' | 'Critical';
  severityConfidence: number;
  visionSummary: string | null;
  duplicateCandidateId: number | null;
  duplicateScore: number;
  recommendedDepartment: string;
  summary: string;
  nextAction: string;
  rawExplanation: string;
}

export function getAIAdapterStatus() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const watsonxConfigured = Boolean(
    process.env.IBM_WATSONX_API_KEY && process.env.IBM_WATSONX_URL && process.env.IBM_WATSONX_PROJECT_ID
  );
  return {
    gemini: {
      configured: geminiConfigured,
      model: 'gemini-helium',
      mode: geminiConfigured ? 'Live Server API (Interactions API)' : 'Not Configured — Fallback Active',
    },
    watsonx: {
      configured: watsonxConfigured,
      model: watsonxConfigured ? 'IBM watsonx.ai Foundation Adapter' : 'Optional Adapter (Not Configured)',
      mode: watsonxConfigured ? 'Configured via Environment' : 'Awaiting IBM_WATSONX_* Env Vars',
    },
    fallback: {
      activeByDefault: !geminiConfigured && !watsonxConfigured,
      label: 'Deterministic Rule-Based NLP & IME Heuristic',
      transparencyNotice:
        'When live AI credentials are unavailable or unreachable, CivicPulse AI transparently switches to deterministic keyword/spatial heuristics and labels every result as Rule-Based Fallback.',
    },
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function loadSafeImageAsBase64(imageUrl?: string | null): { mimeType: string; data: string } | null {
  if (!imageUrl) return null;
  let candidatePath: string | null = null;
  if (imageUrl.startsWith('/uploads/')) {
    const filename = path.basename(imageUrl);
    const resolved = path.resolve(UPLOADS_DIR, filename);
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      candidatePath = resolved;
    }
  } else if (imageUrl.startsWith('/src/assets/images/')) {
    const base = path.resolve(process.cwd(), 'src/assets/images');
    const filename = path.basename(imageUrl);
    const resolved = path.resolve(base, filename);
    if (resolved.startsWith(base + path.sep) && fs.existsSync(resolved)) {
      candidatePath = resolved;
    }
  }
  if (!candidatePath) return null;
  const ext = path.extname(candidatePath).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return {
    mimeType,
    data: fs.readFileSync(candidatePath).toString('base64'),
  };
}

function ruleBasedClassify(params: {
  title: string;
  description: string;
  selectedCategory?: string;
  imageUrl?: string | null;
  related: RelatedCandidate[];
  risk: RiskComputation;
  reason: string;
}): AIAnalysisOutput {
  const text = `${params.title} ${params.description}`.toLowerCase();

  const keywordScores: Array<{ category: string; keywords: string[] }> = [
    { category: 'Road Damage & Potholes', keywords: ['pothole', 'asphalt', 'crack', 'road', 'tarmac', 'crater', 'pavement', 'bump', 'cave'] },
    { category: 'Water Pipeline Leakage', keywords: ['water', 'leak', 'pipe', 'pipeline', 'burst', 'valve', 'main', 'seepage', 'supply', 'tap'] },
    { category: 'Drainage Blockage', keywords: ['drain', 'drainage', 'sewer', 'manhole', 'clog', 'block', 'waterlog', 'flood', 'storm', 'overflow', 'grate'] },
    { category: 'Streetlight Failure', keywords: ['streetlight', 'light', 'lamp', 'dark', 'pole', 'bulb', 'led', 'flicker', 'power', 'wire'] },
    { category: 'Public Infrastructure Damage', keywords: ['footpath', 'sidewalk', 'railing', 'barrier', 'bridge', 'bench', 'sign', 'wall', 'curb', 'shelter'] },
    { category: 'Repeated Maintenance Failure', keywords: ['again', 'repeated', 'recurring', 'patch', 'same spot', 'third time', 're-opened', 'failed repair', 'temporary'] },
  ];

  let bestCat: string = params.selectedCategory && INCIDENT_CATEGORIES.includes(params.selectedCategory as any)
    ? params.selectedCategory
    : 'Public Infrastructure Damage';
  let bestHits = 0;

  for (const entry of keywordScores) {
    const hits = entry.keywords.filter((k) => text.includes(k)).length;
    if (hits > bestHits) {
      bestHits = hits;
      bestCat = entry.category;
    }
  }

  let severity: 'Low' | 'Moderate' | 'High' | 'Critical' = 'Moderate';
  if (/accident|collapse|burst|major flood|exposed wire|deep|hazard|emergency|dangerous|critical|submerged/.test(text)) {
    severity = 'Critical';
  } else if (/severe|large|repeated|again|blocked|continuous|heavy|traffic|school|hospital|leakage/.test(text)) {
    severity = 'High';
  } else if (/minor|small|cosmetic|single|low/.test(text)) {
    severity = 'Low';
  }

  const topDup = params.related.find(
    (r) => r.relationshipType === 'same_category_repeat' && r.distanceMeters <= 120 && r.textSimilarity >= 0.25
  );

  const recommendedDepartment = DEPARTMENT_BY_CATEGORY[bestCat] ?? 'Roads & Pavements';
  const hasRecurrence = params.related.some(
    (r) => r.relationshipType === 'post_repair_failure' || r.relationshipType === 'same_category_repeat'
  );

  return {
    provider: 'rule_based_fallback',
    modelName: 'Rule-Based NLP Heuristic v1 (Fallback)',
    fallbackReason: params.reason,
    predictedCategory: bestCat,
    categoryConfidence: bestHits > 0 ? Math.min(0.86, 0.58 + bestHits * 0.09) : 0.52,
    predictedSeverity: severity,
    severityConfidence: 0.64,
    visionSummary: params.imageUrl
      ? 'Image file stored safely on server. Visual AI inspection requires a live configured vision model key (fallback mode does not analyze pixels).'
      : null,
    duplicateCandidateId: topDup ? topDup.relatedIncidentId : null,
    duplicateScore: topDup ? Number(Math.min(0.95, topDup.textSimilarity * 0.7 + 0.3).toFixed(2)) : 0,
    recommendedDepartment,
    summary: `${bestCat} report assessed as ${severity} severity using deterministic keyword analysis.${hasRecurrence ? ` Infrastructure Memory Engine identified ${params.related.length} nearby historical match(es).` : ''}`,
    nextAction: hasRecurrence
      ? `Verify with ${recommendedDepartment} and open an AI Infrastructure Investigation comparing prior repair records before dispatching a surface patch.`
      : `Verify submitted report and route to ${recommendedDepartment} for standard field inspection.`,
    rawExplanation:
      'Generated via deterministic rule-based NLP fallback because live external AI inference was unavailable. Risk score and nearby relationships come from the server-side Infrastructure Memory Engine.',
  };
}

export async function analyzeIncidentWithAI(params: {
  title: string;
  description: string;
  selectedCategory?: string;
  locationName: string;
  imageUrl?: string | null;
  related: RelatedCandidate[];
  risk: RiskComputation;
}): Promise<AIAnalysisOutput> {
  // Optional IBM watsonx modular adapter check (only invoked if explicitly configured)
  const watsonxKey = process.env.IBM_WATSONX_API_KEY;
  const watsonxUrl = process.env.IBM_WATSONX_URL;
  const watsonxProject = process.env.IBM_WATSONX_PROJECT_ID;
  if (watsonxKey && watsonxUrl && watsonxProject && !process.env.GEMINI_API_KEY) {
    // Explicit modular stub notice: we never fake watsonx responses without a verified endpoint response
    return ruleBasedClassify({
      ...params,
      reason: 'IBM watsonx adapter variables are set; direct live endpoint verification pending IAM token exchange. Falling back to transparent rule-based NLP.',
    });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return ruleBasedClassify({
      ...params,
      reason: 'GEMINI_API_KEY is not configured in server environment. Using clearly labeled deterministic fallback.',
    });
  }

  const relatedContext =
    params.related.length > 0
      ? params.related
          .slice(0, 5)
          .map(
            (r) =>
              `- ${r.trackingCode}: "${r.title}" (${r.category}, ${r.status}, ${r.distanceMeters}m away, type=${r.relationshipType}, similarity=${r.textSimilarity})`
          )
          .join('\n')
      : 'None found within 350m corridor.';

  const promptText = `Analyze this urban municipal infrastructure incident report for CivicPulse AI.

Location: ${params.locationName}
Citizen-selected category: ${params.selectedCategory || 'Not specified'}
Title: ${params.title}
Description: ${params.description}
Computed Risk Index: ${params.risk.score}/100 (${params.risk.tier})
Nearby historical incidents from Infrastructure Memory Engine:
${relatedContext}

Return structured JSON only with:
- predictedCategory: one of [${INCIDENT_CATEGORIES.join(' | ')}]
- categoryConfidence: number 0..1
- predictedSeverity: one of [Low | Moderate | High | Critical]
- severityConfidence: number 0..1
- visionSummary: concise visual observation if an image is attached, otherwise empty string
- duplicateDetected: boolean (true only if a nearby incident is likely the exact same active problem)
- duplicateScore: number 0..1
- recommendedDepartment: one of [Roads & Pavements | Water Supply & Pipelines | Storm Drainage & Sewerage | Street Lighting & Electrical | Public Infrastructure & Safety]
- summary: concise 2-sentence operational summary mentioning recurrence if historical matches exist (frame cross-category links as possible correlations, never confirmed engineering causes)
- nextAction: specific actionable next step for municipal officers`;

  const imgPayload = loadSafeImageAsBase64(params.imageUrl);

  const inputBlocks = imgPayload
    ? [
        { type: 'image' as const, mime_type: imgPayload.mimeType, data: imgPayload.data },
        { type: 'text' as const, text: promptText },
      ]
    : promptText;

  try {
    const aiPromise = ai.interactions.create({
      model: 'gemini-helium',
      input: inputBlocks,
      system_instruction:
        'You are a careful municipal infrastructure analyst. Never claim certainty about underground engineering root causes without physical inspection. Frame relationships as possible correlations.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            predictedCategory: { type: 'string' },
            categoryConfidence: { type: 'number' },
            predictedSeverity: { type: 'string' },
            severityConfidence: { type: 'number' },
            visionSummary: { type: 'string' },
            duplicateDetected: { type: 'boolean' },
            duplicateScore: { type: 'number' },
            recommendedDepartment: { type: 'string' },
            summary: { type: 'string' },
            nextAction: { type: 'string' },
          },
          required: [
            'predictedCategory',
            'categoryConfidence',
            'predictedSeverity',
            'severityConfidence',
            'recommendedDepartment',
            'summary',
            'nextAction',
          ],
        },
      },
    });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('AI response timed out after 8s')), 8000)
    );
    const interaction = await Promise.race([aiPromise, timeoutPromise]);

    const raw = interaction.output_text?.trim();
    if (!raw) throw new Error('Empty model response');
    const parsed = JSON.parse(raw);

    const safeCat = INCIDENT_CATEGORIES.includes(parsed.predictedCategory)
      ? parsed.predictedCategory
      : params.selectedCategory || 'Public Infrastructure Damage';
    const safeSev: 'Low' | 'Moderate' | 'High' | 'Critical' = ['Low', 'Moderate', 'High', 'Critical'].includes(
      parsed.predictedSeverity
    )
      ? parsed.predictedSeverity
      : 'Moderate';

    const topDup = parsed.duplicateDetected
      ? params.related.find((r) => r.relationshipType === 'same_category_repeat' && r.distanceMeters <= 180)
      : undefined;

    return {
      provider: 'gemini',
      modelName: 'gemini-helium',
      fallbackReason: null,
      predictedCategory: safeCat,
      categoryConfidence: Number(Math.max(0.1, Math.min(0.99, Number(parsed.categoryConfidence) || 0.78)).toFixed(2)),
      predictedSeverity: safeSev,
      severityConfidence: Number(Math.max(0.1, Math.min(0.99, Number(parsed.severityConfidence) || 0.74)).toFixed(2)),
      visionSummary: imgPayload ? String(parsed.visionSummary || 'Image analyzed via Gemini multimodal vision.') : null,
      duplicateCandidateId: topDup ? topDup.relatedIncidentId : null,
      duplicateScore: topDup ? Number(Math.max(0, Math.min(1, Number(parsed.duplicateScore) || 0.7)).toFixed(2)) : 0,
      recommendedDepartment: String(parsed.recommendedDepartment || DEPARTMENT_BY_CATEGORY[safeCat] || 'Roads & Pavements'),
      summary: String(parsed.summary || 'AI analysis completed.'),
      nextAction: String(parsed.nextAction || 'Assign for municipal verification and field inspection.'),
      rawExplanation: `Analyzed live via Gemini Interactions API (gemini-helium)${imgPayload ? ' with multimodal image inspection' : ''}.`,
    };
  } catch (err: any) {
    return ruleBasedClassify({
      ...params,
      reason: `Live AI inference unavailable (${err?.message?.slice(0, 120) || 'network/API error'}). Displaying transparent deterministic fallback.`,
    });
  }
}

export async function generateInvestigationBrief(incidentId: number, includeLiveAI = false) {
  const incident = db
    .prepare(
      `
      SELECT i.*, l.name AS location_name, l.ward, l.zone, l.address, l.asset_type,
             d.name AS department_name,
             u.full_name AS officer_name
      FROM incidents i
      JOIN locations l ON l.id = i.location_id
      LEFT JOIN departments d ON d.id = i.department_id
      LEFT JOIN users u ON u.id = i.assigned_officer_id
      WHERE i.id = ?
      `
    )
    .get(incidentId) as any;

  if (!incident) throw new Error('Incident not found');

  const analysis = db
    .prepare(`SELECT * FROM ai_analyses WHERE incident_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(incidentId) as any;

  const risk = db
    .prepare(`SELECT * FROM risk_assessments WHERE incident_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(incidentId) as any;

  const relations = db
    .prepare(
      `
      SELECT rr.*, r.tracking_code, r.title, r.category, r.status, r.created_at AS related_created_at
      FROM recurrence_relationships rr
      JOIN incidents r ON r.id = rr.related_incident_id
      WHERE rr.incident_id = ?
      ORDER BY rr.confidence DESC
      `
    )
    .all(incidentId) as any[];

  const locationHistory = db
    .prepare(
      `SELECT * FROM historical_records WHERE location_id = ? ORDER BY created_at DESC LIMIT 20`
    )
    .all(incident.location_id) as any[];

  const repairs = db
    .prepare(
      `
      SELECT rr.*, u.full_name AS officer_name
      FROM repair_records rr
      JOIN incidents i ON i.id = rr.incident_id
      LEFT JOIN users u ON u.id = rr.officer_id
      WHERE i.location_id = ?
      ORDER BY rr.created_at DESC
      `
    )
    .all(incident.location_id) as any[];

  const inspections = db
    .prepare(
      `
      SELECT fi.*, u.full_name AS officer_name
      FROM field_inspections fi
      JOIN incidents i ON i.id = fi.incident_id
      LEFT JOIN users u ON u.id = fi.officer_id
      WHERE i.location_id = ?
      ORDER BY fi.created_at DESC
      `
    )
    .all(incident.location_id) as any[];

  const recommendations = db
    .prepare(`SELECT * FROM maintenance_recommendations WHERE location_id = ? ORDER BY created_at DESC`)
    .all(incident.location_id) as any[];

  const sameLocIncidents = db
    .prepare(`SELECT id, tracking_code, title, category, status, created_at FROM incidents WHERE location_id = ? ORDER BY created_at DESC`)
    .all(incident.location_id) as any[];

  const postRepairMatches = relations.filter((r) => r.relationship_type === 'post_repair_failure');
  const crossCategoryMatches = relations.filter((r) => r.relationship_type === 'cross_category_correlation');
  const isRecurring = incident.is_recurrence === 1 || postRepairMatches.length > 0;

  let narrativeProvider: 'gemini' | 'rule_based_fallback' = 'rule_based_fallback';
  let executiveSummary = isRecurring
    ? `Incident ${incident.tracking_code} at ${incident.location_name} (${incident.ward}) is flagged as a recurring infrastructure concern. Historical records show ${sameLocIncidents.length} total incident(s) at this location and ${repairs.length} prior repair entry/entries, with ${postRepairMatches.length} post-repair recurrence indicator(s). Possible nearby correlations should be inspected by engineering staff before certifying permanent remediation.`
    : `Incident ${incident.tracking_code} at ${incident.location_name} (${incident.ward}) is currently ${incident.status} with a Risk Index of ${incident.risk_score}/100 (${incident.risk_tier}). ${relations.length} nearby incident(s) fall within the 350m corridor analysis window.`;

  const ai = includeLiveAI ? getGeminiClient() : null;
  if (ai) {
    try {
      const respPromise = ai.interactions.create({
        model: 'gemini-helium',
        input: `Write a crisp, factual 3-sentence municipal Infrastructure Investigation executive summary for ${incident.tracking_code} ("${incident.title}") at ${incident.location_name}, Ward ${incident.ward}. Risk score: ${incident.risk_score}/100 (${incident.risk_tier}). Total incidents at location: ${sameLocIncidents.length}. Prior repair records: ${repairs.length}. Nearby correlated incidents: ${relations.length} (${crossCategoryMatches.length} cross-category, ${postRepairMatches.length} post-repair repeat). Never claim confirmed engineering root cause; refer to correlations as possible relationships requiring physical verification.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('AI summary timed out')), 8000)
      );
      const resp = await Promise.race([respPromise, timeoutPromise]);
      if (resp.output_text?.trim()) {
        executiveSummary = resp.output_text.trim();
        narrativeProvider = 'gemini';
      }
    } catch {
      // Keep deterministic evidence-based summary
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    provider: narrativeProvider,
    disclaimer:
      'Investigation evidence combines recorded CivicPulse database records with explainable spatial correlation rules. Potential cross-category relationships are presented as indicators requiring licensed engineering verification, not confirmed causes.',
    incident,
    executiveSummary,
    answers: [
      {
        question: 'What happened?',
        answer: `${incident.title}. ${incident.description} (Reported under ${incident.category}, severity ${incident.severity}, status ${incident.status}.)`,
      },
      {
        question: 'Has this location experienced similar problems?',
        answer:
          sameLocIncidents.length > 1
            ? `Yes. ${sameLocIncidents.length} total incidents are recorded at ${incident.location_name} (${sameLocIncidents.filter((x) => x.category === incident.category).length} in "${incident.category}").`
            : `No prior duplicate incidents are stored at this exact location record yet.`,
      },
      {
        question: 'Were previous repairs completed?',
        answer:
          repairs.length > 0
            ? `Yes. ${repairs.length} repair record(s) exist for this corridor. Most recent: "${repairs[0].action_taken}" (${repairs[0].quality_status}).`
            : `No completed repair records are currently attached to this corridor.`,
      },
      {
        question: 'Did similar incidents occur nearby?',
        answer:
          relations.length > 0
            ? `${relations.length} nearby incident(s) were detected within 350m, including ${crossCategoryMatches.length} cross-category correlation indicator(s).`
            : `No nearby incidents detected within the 350m analysis corridor.`,
      },
      {
        question: 'Is this a recurring problem?',
        answer: isRecurring
          ? `Yes — flagged by the Infrastructure Memory Engine (${postRepairMatches.length} post-repair recurrence candidate(s) and ${relations.filter((r) => r.relationship_type === 'same_category_repeat').length} same-category repeat(s)).`
          : `Not yet classified as recurring based on available history.`,
      },
      {
        question: 'What factors contribute to the current risk?',
        answer: risk
          ? `Composite Risk Index is ${risk.score}/100 (${risk.tier}). Primary drivers: ${JSON.parse(risk.factors_json)
              .sort((a: any, b: any) => b.score - a.score)
              .slice(0, 3)
              .map((f: any) => `${f.label} (${f.score}/${f.maxScore})`)
              .join(', ')}.`
          : `Risk score is ${incident.risk_score}/100 (${incident.risk_tier}).`,
      },
      {
        question: 'What preventive action should be considered?',
        answer:
          recommendations.length > 0
            ? recommendations[0].recommended_action
            : analysis?.next_action || 'Perform field engineering inspection before scheduling permanent remediation.',
      },
    ],
    analysis,
    riskFactors: risk ? JSON.parse(risk.factors_json) : [],
    methodologyNote: risk?.methodology_note ?? '',
    relatedIncidents: relations,
    locationIncidents: sameLocIncidents,
    repairs,
    inspections,
    locationHistory,
    recommendations,
  };
}
