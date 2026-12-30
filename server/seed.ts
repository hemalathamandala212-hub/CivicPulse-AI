import { db } from './db.ts';
import { hashPassword } from './auth.ts';
import { generateAndStoreIMEForIncident } from './ime.ts';

function monthsAgoIso(months: number, day = 12): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  d.setDate(Math.min(28, day));
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function daysAgoIso(days: number): string {
  const d = new Date(Date.now() - days * 86400000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function daysAheadIso(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

export function seedDatabaseIfEmpty(): void {
  const existingRoles = db.prepare(`SELECT COUNT(*) AS cnt FROM roles`).get() as { cnt: number };
  if (existingRoles.cnt > 0) return;

  // 1. Roles
  const roleInsert = db.prepare(`INSERT INTO roles (name, label, permissions_json) VALUES (?, ?, ?)`);
  roleInsert.run('citizen', 'Citizen Reporter', JSON.stringify(['report:create', 'incident:own', 'incident:confirm']));
  roleInsert.run('field_officer', 'Field Officer', JSON.stringify(['incident:assigned', 'inspection:create', 'repair:update']));
  roleInsert.run('admin', 'Municipal Administrator', JSON.stringify(['incident:all', 'incident:assign', 'incident:verify', 'audit:read', 'analytics:read', 'ai:run']));
  roleInsert.run('public', 'Public Viewer', JSON.stringify(['transparency:read']));

  const roleId = (name: string) =>
    (db.prepare(`SELECT id FROM roles WHERE name = ?`).get(name) as { id: number }).id;

  // 2. Departments
  const deptInsert = db.prepare(
    `INSERT INTO departments (code, name, category_focus, contact_email, sla_hours, head_name) VALUES (?, ?, ?, ?, ?, ?)`
  );
  deptInsert.run('RDS', 'Roads & Pavements', 'Road Damage & Potholes', 'roads@deccan-demo.gov.in', 48, 'Arjun Deshmukh');
  deptInsert.run('WTR', 'Water Supply & Pipelines', 'Water Pipeline Leakage', 'water@deccan-demo.gov.in', 24, 'Kavitha Reddy');
  deptInsert.run('DRN', 'Storm Drainage & Sewerage', 'Drainage Blockage', 'drainage@deccan-demo.gov.in', 36, 'Suresh Naidu');
  deptInsert.run('ELC', 'Street Lighting & Electrical', 'Streetlight Failure', 'lighting@deccan-demo.gov.in', 48, 'Meera Joshi');
  deptInsert.run('PUB', 'Public Infrastructure & Safety', 'Public Infrastructure Damage', 'infra@deccan-demo.gov.in', 72, 'Vikram Sharma');

  const deptId = (code: string) =>
    (db.prepare(`SELECT id FROM departments WHERE code = ?`).get(code) as { id: number }).id;

  // 3. Users (scrypt hashed demo passwords)
  const insertUser = (
    fullName: string,
    email: string,
    phone: string,
    ward: string,
    pass: string,
    roleName: string,
    dCode?: string
  ) => {
    const { hash, salt } = hashPassword(pass);
    const res = db
      .prepare(
        `INSERT INTO users (full_name, email, phone, ward, password_hash, password_salt, role_id, department_id, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(fullName, email, phone, ward, hash, salt, roleId(roleName), dCode ? deptId(dCode) : null);
    return Number(res.lastInsertRowid);
  };

  const citizen1 = insertUser('Ananya Rao', 'ananya.rao@civicpulse.demo', '+91-98490-10101', 'Ward 149 · Begumpet', 'Citizen@2026', 'citizen');
  const citizen2 = insertUser('Karthik Nair', 'karthik.nair@civicpulse.demo', '+91-98490-10202', 'Ward 94 · Jubilee Sector', 'Citizen@2026', 'citizen');
  const officer1 = insertUser('Ramesh Kulkarni', 'ramesh.k@civicpulse.demo', '+91-98490-20101', 'North-Central Zone', 'Officer@2026', 'field_officer', 'RDS');
  const officer2 = insertUser('Deepa Subramanian', 'deepa.s@civicpulse.demo', '+91-98490-20202', 'East Corridor Zone', 'Officer@2026', 'field_officer', 'DRN');
  const officer3 = insertUser('Farhan Siddiqui', 'farhan.s@civicpulse.demo', '+91-98490-20303', 'West Utility Zone', 'Officer@2026', 'field_officer', 'WTR');
  const admin1 = insertUser('Priya Menon', 'priya.menon@civicpulse.demo', '+91-98490-30101', 'Municipal HQ · Deccan Sector', 'Admin@2026', 'admin', 'PUB');

  // 4. Locations (Hyderabad / Deccan Metro Sector coordinates — labeled SAMPLE DATA)
  const insertLoc = (
    name: string,
    ward: string,
    zone: string,
    address: string,
    lat: number,
    lng: number,
    assetType: string
  ) => {
    const res = db
      .prepare(
        `INSERT INTO locations (name, ward, zone, address, latitude, longitude, asset_type, is_sample)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(name, ward, zone, address, lat, lng, assetType);
    return Number(res.lastInsertRowid);
  };

  const locBegumpet = insertLoc('Begumpet Flyover Service Road', 'Ward 149', 'Central Zone', 'SP Road Service Lane, Opp. Metro Pillar 114', 17.4448, 78.4634, 'Arterial Road & Storm Drain');
  const locAmeerpet = insertLoc('Ameerpet Junction East Arm', 'Ward 102', 'Central Zone', 'Near Yellamma Temple Bus Stop', 17.4375, 78.4483, 'Water Main & Pavement');
  const locBanjara = insertLoc('Road No. 12 Bus Corridor', 'Ward 93', 'West Zone', 'Banjara Hills Sector, Opposite Park Gate', 17.4156, 78.4347, 'Urban Carriageway');
  const locMadhapur = insertLoc('HITEC Corridor Sub-Drain', 'Ward 104', 'West Zone', 'Cyber Towers Approach Road', 17.4485, 78.3808, 'Stormwater Outfall');
  const locSecbad = insertLoc('Secunderabad Clocktower East', 'Ward 146', 'North Zone', 'SD Road Pedestrian Promenade', 17.4399, 78.4983, 'Street Lighting Cluster');
  const locKukatpally = insertLoc('Kukatpally Housing Board Gate 3', 'Ward 114', 'North-West Zone', 'Phase 2 Feeder Avenue', 17.4948, 78.3996, 'Distribution Pipeline');
  const locDilsukh = insertLoc('Dilsukhnagar Footpath Spine', 'Ward 24', 'East Zone', 'Near Metro Exit B', 17.3688, 78.5247, 'Pedestrian Infrastructure');
  const locGachibowli = insertLoc('Gachibowli Outer Link', 'Ward 105', 'West Zone', 'Financial District Crossroad', 17.4401, 78.3489, 'Arterial Lighting & Median');

  // Helper to insert incident
  const insertInc = (p: {
    code: string;
    title: string;
    desc: string;
    cat: string;
    sev: string;
    status: string;
    locId: number;
    reporterId: number;
    deptCode: string;
    officerId?: number | null;
    lat: number;
    lng: number;
    createdAt: string;
    resolvedAt?: string | null;
    closedAt?: string | null;
    deadlineAt?: string | null;
    escalated?: number;
    escReason?: string | null;
    citizenConfirmed?: number | null;
    img?: string;
    aiSummary: string;
    aiAction: string;
    aiConf?: number;
  }) => {
    const res = db
      .prepare(
        `INSERT INTO incidents (
          tracking_code, title, description, category, severity, status,
          location_id, reporter_id, department_id, assigned_officer_id,
          latitude, longitude, deadline_at, is_escalated, escalation_reason,
          is_sample, citizen_confirmed, resolved_at, closed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
      )
      .run(
        p.code,
        p.title,
        p.desc,
        p.cat,
        p.sev,
        p.status,
        p.locId,
        p.reporterId,
        deptId(p.deptCode),
        p.officerId ?? null,
        p.lat,
        p.lng,
        p.deadlineAt ?? null,
        p.escalated ?? 0,
        p.escReason ?? null,
        p.citizenConfirmed ?? null,
        p.resolvedAt ?? null,
        p.closedAt ?? null,
        p.createdAt,
        p.createdAt
      );
    const id = Number(res.lastInsertRowid);

    if (p.img) {
      db.prepare(`INSERT INTO incident_images (incident_id, image_url, image_kind, caption, uploaded_by, created_at) VALUES (?, ?, 'report', ?, ?, ?)`)
        .run(id, p.img, `${p.cat} field photograph (sample demo asset)`, p.reporterId, p.createdAt);
    }

    db.prepare(
      `INSERT INTO ai_analyses (
        incident_id, provider, model_name, fallback_reason, predicted_category,
        category_confidence, predicted_severity, severity_confidence,
        vision_summary, recommended_department, summary, next_action, raw_explanation, created_at
      ) VALUES (?, 'rule_based_fallback', 'Rule-Based NLP Baseline (Demo Seed)', ?, ?, ?, ?, 0.76, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      'Pre-seeded demonstration analysis generated from historical scenario rules.',
      p.cat,
      p.aiConf ?? 0.87,
      p.sev,
      p.img ? 'Sample documentary photograph attached for demonstration.' : null,
      db.prepare(`SELECT name FROM departments WHERE code = ?`).get(p.deptCode)?.name ?? 'Roads & Pavements',
      p.aiSummary,
      p.aiAction,
      'Seeded demonstration record illustrating CivicPulse AI classification and routing.',
      p.createdAt
    );

    db.prepare(
      `INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role, created_at)
       VALUES (?, ?, 'incident_reported', ?, ?, ?, 'citizen', ?)`
    ).run(p.locId, id, `Reported: ${p.title}`, p.desc, 'Citizen Reporter (Sample)', p.createdAt);

    return id;
  };

  // === FLAGSHIP DEMO SCENARIO: Begumpet Flyover Service Road (Ward 149) ===
  const bg1 = insertInc({
    code: 'CP-2026-0101',
    title: 'Deep lane-edge pothole near Pillar 114',
    desc: 'Wide asphalt pothole forming beside the curb lane after heavy showers, slowing peak-hour traffic near Begumpet service road.',
    cat: 'Road Damage & Potholes',
    sev: 'High',
    status: 'Closed',
    locId: locBegumpet,
    reporterId: citizen1,
    deptCode: 'RDS',
    officerId: officer1,
    lat: 17.44482,
    lng: 78.46338,
    createdAt: monthsAgoIso(6, 10),
    resolvedAt: monthsAgoIso(6, 14),
    closedAt: monthsAgoIso(6, 16),
    citizenConfirmed: 1,
    img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
    aiSummary: 'Severe asphalt depression near metro pillar edge affecting two-wheeler lane safety.',
    aiAction: 'Assign cold-mix emergency patching crew and schedule drainage check.',
    aiConf: 0.92,
  });

  db.prepare(`INSERT INTO field_inspections (incident_id, officer_id, observations, verified_severity, safety_hazard, structural_notes, created_at) VALUES (?, ?, ?, 'High', 1, ?, ?)`).run(
    bg1,
    officer1,
    'Surface depression approx 65cm wide x 14cm deep. Damp edges noticed near curb inlet.',
    'Recommend checking adjoining storm grate during monsoon schedule.',
    monthsAgoIso(6, 11)
  );
  db.prepare(`INSERT INTO repair_records (incident_id, officer_id, action_taken, materials_used, estimated_cost_inr, quality_status, completed_at, approved_by, created_at) VALUES (?, ?, ?, ?, 18500, 'Temporary Patch', ?, ?, ?)`).run(
    bg1,
    officer1,
    'Surface-level bituminous cold-mix patching completed and compacted.',
    'Bitumen cold-mix 180kg, aggregate fill',
    monthsAgoIso(6, 14),
    admin1,
    monthsAgoIso(6, 14)
  );
  db.prepare(`INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role, created_at) VALUES (?, ?, 'repair_completed', ?, ?, 'Ramesh Kulkarni', 'field_officer', ?)`).run(
    locBegumpet,
    bg1,
    'Temporary cold-mix patch completed',
    'Patched Pillar 114 pothole with temporary cold-mix asphalt; curb drainage flagged for follow-up.',
    monthsAgoIso(6, 14)
  );

  const bg2 = insertInc({
    code: 'CP-2026-0114',
    title: 'Blocked stormwater grate causing curb pooling',
    desc: 'Roadside drainage inlet adjacent to Pillar 114 clogged with plastic debris and silt, leaving standing rainwater across the asphalt shoulder.',
    cat: 'Drainage Blockage',
    sev: 'High',
    status: 'Resolved',
    locId: locBegumpet,
    reporterId: citizen2,
    deptCode: 'DRN',
    officerId: officer2,
    lat: 17.44491,
    lng: 78.46348,
    createdAt: monthsAgoIso(4, 8),
    resolvedAt: monthsAgoIso(4, 12),
    img: '/src/assets/images/incident_drainage_block_1798624644569.jpg',
    aiSummary: 'Clogged roadside storm grate 14m from previous road damage site. Possible correlation with recurring surface wear.',
    aiAction: 'Clear debris grate and inspect subsurface outlet line.',
    aiConf: 0.91,
  });

  db.prepare(`INSERT INTO repair_records (incident_id, officer_id, action_taken, materials_used, estimated_cost_inr, quality_status, completed_at, approved_by, created_at) VALUES (?, ?, ?, ?, 11200, 'Approved', ?, ?, ?)`).run(
    bg2,
    officer2,
    'Manual grate desilting and high-pressure jet clearing along 25m culvert segment.',
    'Jetting unit deployment, debris haulage',
    monthsAgoIso(4, 12),
    admin1,
    monthsAgoIso(4, 12)
  );
  db.prepare(`INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role, created_at) VALUES (?, ?, 'repair_completed', ?, ?, 'Deepa Subramanian', 'field_officer', ?)`).run(
    locBegumpet,
    bg2,
    'Storm drain desilting completed',
    'Cleared silt and surface debris from Begumpet Flyover service lane inlet.',
    monthsAgoIso(4, 12)
  );

  const bg3 = insertInc({
    code: 'CP-2026-0129',
    title: 'Previously patched pothole re-opened after rain',
    desc: 'The exact patch near Pillar 114 crumbled again after two days of rainfall. Gravel loose across the left turning lane.',
    cat: 'Repeated Maintenance Failure',
    sev: 'High',
    status: 'Citizen Confirmation',
    locId: locBegumpet,
    reporterId: citizen1,
    deptCode: 'RDS',
    officerId: officer1,
    lat: 17.44485,
    lng: 78.46341,
    createdAt: monthsAgoIso(2, 18),
    resolvedAt: monthsAgoIso(2, 23),
    img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
    aiSummary: 'Post-repair recurrence detected at Pillar 114 matching CP-2026-0101. Surface patching has failed repeatedly.',
    aiAction: 'Escalate for structural sub-base inspection instead of repeated cold-mix patching.',
    aiConf: 0.94,
  });

  db.prepare(`INSERT INTO repair_records (incident_id, officer_id, action_taken, materials_used, estimated_cost_inr, quality_status, completed_at, created_at) VALUES (?, ?, ?, ?, 24000, 'Temporary Patch', ?, ?)`).run(
    bg3,
    officer1,
    'Hot-mix re-patch applied awaiting structural corridor audit.',
    'Hot-mix asphalt 260kg, tack coat',
    monthsAgoIso(2, 23),
    monthsAgoIso(2, 23)
  );

  const bg4 = insertInc({
    code: 'CP-2026-0142',
    title: 'Severe recurring road cavity and standing water seepage',
    desc: 'Third road failure near Pillar 114 on Begumpet Flyover Service Road. Asphalt collapsed again right beside the storm drain inlet with steady wet seepage even on dry mornings.',
    cat: 'Road Damage & Potholes',
    sev: 'Critical',
    status: 'Assigned',
    locId: locBegumpet,
    reporterId: citizen1,
    deptCode: 'RDS',
    officerId: officer1,
    lat: 17.44484,
    lng: 78.46343,
    createdAt: daysAgoIso(4),
    deadlineAt: daysAgoIso(1),
    escalated: 1,
    escReason: 'SLA overdue by 24h on a Critical recurring location.',
    img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
    aiSummary: 'Critical repeat failure at Begumpet Flyover Service Road following two prior temporary repairs and adjacent drainage blockage. Strong candidate for joint engineering investigation.',
    aiAction: 'Conduct joint Roads & Storm Drainage sub-base inspection and generate Investigation PDF before authorizing permanent restoration.',
    aiConf: 0.95,
  });

  db.prepare(`INSERT INTO assignments (incident_id, department_id, officer_id, assigned_by, deadline_at, notes, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'Escalated', ?)`).run(
    bg4,
    deptId('RDS'),
    officer1,
    admin1,
    daysAgoIso(1),
    'Prioritize structural assessment — third recurrence at Pillar 114.',
    daysAgoIso(3)
  );
  db.prepare(`INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role, created_at) VALUES (?, ?, 'recurrence_detected', ?, ?, 'Infrastructure Memory Engine', 'system', ?)`).run(
    locBegumpet,
    bg4,
    'High-confidence recurrence cluster detected',
    'Linked to CP-2026-0101, CP-2026-0114, and CP-2026-0129 within 15m corridor.',
    daysAgoIso(4)
  );
  db.prepare(`INSERT INTO historical_records (location_id, incident_id, event_type, title, details, actor_name, actor_role, created_at) VALUES (?, ?, 'escalated', ?, ?, 'Priya Menon', 'admin', ?)`).run(
    locBegumpet,
    bg4,
    'Escalated overdue recurring incident',
    'Assigned deadline passed without structural inspection sign-off.',
    daysAgoIso(1)
  );

  // Additional realistic city incidents across 7 other locations & past 7 months
  const otherIncidents: Array<Parameters<typeof insertInc>[0]> = [
    {
      code: 'CP-2026-0092',
      title: 'Water main joint leak along curb',
      desc: 'Steady potable water leaking from pipe collar near Yellamma Temple bus shelter.',
      cat: 'Water Pipeline Leakage',
      sev: 'High',
      status: 'Closed',
      locId: locAmeerpet,
      reporterId: citizen2,
      deptCode: 'WTR',
      officerId: officer3,
      lat: 17.43752,
      lng: 78.44831,
      createdAt: monthsAgoIso(7, 15),
      resolvedAt: monthsAgoIso(7, 17),
      closedAt: monthsAgoIso(7, 19),
      citizenConfirmed: 1,
      img: '/src/assets/images/incident_water_leak_1798624643076.jpg',
      aiSummary: 'Pressurized distribution main collar leak causing water waste and curb saturation.',
      aiAction: 'Replace gasket collar and pressure-test line segment.',
    },
    {
      code: 'CP-2026-0108',
      title: 'Second seepage along Ameerpet east arm',
      desc: 'Clean water seeping onto tarmac 18m from earlier pipeline repair location.',
      cat: 'Water Pipeline Leakage',
      sev: 'High',
      status: 'Repair in Progress',
      locId: locAmeerpet,
      reporterId: citizen1,
      deptCode: 'WTR',
      officerId: officer3,
      lat: 17.43764,
      lng: 78.44842,
      createdAt: daysAgoIso(6),
      deadlineAt: daysAheadIso(2),
      img: '/src/assets/images/incident_water_leak_1798624643076.jpg',
      aiSummary: 'Repeated pipeline seepage near CP-2026-0092. Pressure-stress correlation worth checking.',
      aiAction: 'Conduct acoustic leak survey on the 60m distribution pipe section.',
    },
    {
      code: 'CP-2026-0109',
      title: 'Cracked asphalt near Ameerpet water leak',
      desc: 'Surface tarmac crumbling directly downhill from the active water pipeline leakage.',
      cat: 'Road Damage & Potholes',
      sev: 'Moderate',
      status: 'Verified',
      locId: locAmeerpet,
      reporterId: citizen2,
      deptCode: 'RDS',
      officerId: null,
      lat: 17.43758,
      lng: 78.44836,
      createdAt: daysAgoIso(3),
      deadlineAt: daysAheadIso(4),
      img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
      aiSummary: 'Possible cross-category correlation between nearby pipeline leakage and surface deterioration.',
      aiAction: 'Coordinate with Water Supply team before repaving.',
    },
    {
      code: 'CP-2026-0104',
      title: 'Unlit LED luminaire row along Clocktower promenade',
      desc: 'Three consecutive streetlight poles failed after dusk near SD Road crossing.',
      cat: 'Streetlight Failure',
      sev: 'Moderate',
      status: 'Closed',
      locId: locSecbad,
      reporterId: citizen1,
      deptCode: 'ELC',
      officerId: officer2,
      lat: 17.43992,
      lng: 78.49828,
      createdAt: monthsAgoIso(5, 11),
      resolvedAt: monthsAgoIso(5, 14),
      closedAt: monthsAgoIso(5, 16),
      citizenConfirmed: 1,
      img: '/src/assets/images/incident_streetlight_out_1798624644916.jpg',
      aiSummary: 'Multi-pole outage affecting pedestrian crosswalk visibility.',
      aiAction: 'Inspect feeder junction relay box.',
    },
    {
      code: 'CP-2026-0136',
      title: 'Recurring streetlight outage at same promenade pole',
      desc: 'Foreground steel pole lamp and adjacent fixture dark again after evening switching.',
      cat: 'Streetlight Failure',
      sev: 'Moderate',
      status: 'Inspection',
      locId: locSecbad,
      reporterId: citizen2,
      deptCode: 'ELC',
      officerId: officer2,
      lat: 17.43998,
      lng: 78.49835,
      createdAt: daysAgoIso(5),
      deadlineAt: daysAheadIso(1),
      img: '/src/assets/images/incident_streetlight_out_1798624644916.jpg',
      aiSummary: 'Repeat electrical outage clustered near CP-2026-0104. Possible wiring moisture or relay fault.',
      aiAction: 'Perform insulation resistance test across poles 12–16.',
    },
    {
      code: 'CP-2026-0105',
      title: 'Sub-drain outfall grate blocked by construction silt',
      desc: 'Stormwater grating obstructed along Cyber Towers approach road.',
      cat: 'Drainage Blockage',
      sev: 'High',
      status: 'Closed',
      locId: locMadhapur,
      reporterId: citizen2,
      deptCode: 'DRN',
      officerId: officer2,
      lat: 17.44852,
      lng: 78.38081,
      createdAt: monthsAgoIso(5, 22),
      resolvedAt: monthsAgoIso(5, 24),
      closedAt: monthsAgoIso(5, 26),
      citizenConfirmed: 1,
      img: '/src/assets/images/incident_drainage_block_1798624644569.jpg',
      aiSummary: 'Silt accumulation reducing storm runoff capacity.',
      aiAction: 'Clear grate and notify nearby construction site monitor.',
    },
    {
      code: 'CP-2026-0121',
      title: 'Waterlogging around Madhapur culvert',
      desc: 'Standing water covering left lane after brief afternoon rain.',
      cat: 'Drainage Blockage',
      sev: 'High',
      status: 'Resolved',
      locId: locMadhapur,
      reporterId: citizen1,
      deptCode: 'DRN',
      officerId: officer2,
      lat: 17.44858,
      lng: 78.38092,
      createdAt: monthsAgoIso(3, 14),
      resolvedAt: monthsAgoIso(3, 17),
      img: '/src/assets/images/incident_drainage_block_1798624644569.jpg',
      aiSummary: 'Recurring drainage obstruction within 15m of CP-2026-0105.',
      aiAction: 'Schedule quarterly silt trap clearing ahead of rains.',
    },
    {
      code: 'CP-2026-0122',
      title: 'Damaged footpath slab and steel railing',
      desc: 'Loose concrete sidewalk tiles near Metro Exit B posing trip risk for commuters.',
      cat: 'Public Infrastructure Damage',
      sev: 'Moderate',
      status: 'Closed',
      locId: locDilsukh,
      reporterId: citizen2,
      deptCode: 'PUB',
      officerId: officer1,
      lat: 17.36881,
      lng: 78.52472,
      createdAt: monthsAgoIso(3, 21),
      resolvedAt: monthsAgoIso(3, 25),
      closedAt: monthsAgoIso(3, 28),
      citizenConfirmed: 1,
      aiSummary: 'Pedestrian safety issue at transit exit plaza.',
      aiAction: 'Reset concrete slab and weld railing anchor.',
    },
    {
      code: 'CP-2026-0130',
      title: 'Distribution pipeline hairline leak at Gate 3',
      desc: 'Continuous trickle seeping across Kukatpally feeder avenue.',
      cat: 'Water Pipeline Leakage',
      sev: 'Moderate',
      status: 'Closed',
      locId: locKukatpally,
      reporterId: citizen1,
      deptCode: 'WTR',
      officerId: officer3,
      lat: 17.49482,
      lng: 78.39961,
      createdAt: monthsAgoIso(2, 9),
      resolvedAt: monthsAgoIso(2, 12),
      closedAt: monthsAgoIso(2, 15),
      citizenConfirmed: 1,
      img: '/src/assets/images/incident_water_leak_1798624643076.jpg',
      aiSummary: 'Localized feeder pipe joint seepage.',
      aiAction: 'Install clamp seal and monitor pressure gauge.',
    },
    {
      code: 'CP-2026-0133',
      title: 'Bus bay asphalt rutting on Road No. 12',
      desc: 'Deep tyre ruts forming where heavy buses brake before signal.',
      cat: 'Road Damage & Potholes',
      sev: 'Moderate',
      status: 'Closed',
      locId: locBanjara,
      reporterId: citizen2,
      deptCode: 'RDS',
      officerId: officer1,
      lat: 17.41562,
      lng: 78.43471,
      createdAt: monthsAgoIso(1, 10),
      resolvedAt: monthsAgoIso(1, 15),
      closedAt: monthsAgoIso(1, 18),
      citizenConfirmed: 1,
      img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
      aiSummary: 'High-load braking zone surface wear.',
      aiAction: 'Mill and lay polymer-modified bituminous overlay.',
    },
    {
      code: 'CP-2026-0138',
      title: 'Median bollard knocked down near crossroad',
      desc: 'Reflective safety bollard damaged and lying beside divider curb.',
      cat: 'Public Infrastructure Damage',
      sev: 'Low',
      status: 'Submitted',
      locId: locGachibowli,
      reporterId: citizen1,
      deptCode: 'PUB',
      officerId: null,
      lat: 17.44012,
      lng: 78.34892,
      createdAt: daysAgoIso(2),
      deadlineAt: daysAheadIso(5),
      aiSummary: 'Low-severity median safety furniture replacement.',
      aiAction: 'Verify and assign minor civil repair crew.',
    },
    {
      code: 'CP-2026-0140',
      title: 'Fresh pothole cluster along Road No. 12',
      desc: 'Two medium potholes reopened adjacent to bus bay braking zone.',
      cat: 'Road Damage & Potholes',
      sev: 'High',
      status: 'AI Analyzed',
      locId: locBanjara,
      reporterId: citizen2,
      deptCode: 'RDS',
      officerId: null,
      lat: 17.41571,
      lng: 78.43482,
      createdAt: daysAgoIso(1),
      deadlineAt: daysAheadIso(2),
      img: '/src/assets/images/incident_pothole_road_1798624643972.jpg',
      aiSummary: 'Recurrence indicator near previously repaired Road No. 12 bus bay (CP-2026-0133).',
      aiAction: 'Verify report and consider concrete bus-bay apron upgrade.',
    },
    {
      code: 'CP-2026-0141',
      title: 'Streetlight pole flickering near Financial District',
      desc: 'Intermittent blackout on junction pole causing uneven night illumination.',
      cat: 'Streetlight Failure',
      sev: 'Low',
      status: 'Citizen Confirmation',
      locId: locGachibowli,
      reporterId: citizen1,
      deptCode: 'ELC',
      officerId: officer2,
      lat: 17.44021,
      lng: 78.34904,
      createdAt: monthsAgoIso(1, 22),
      resolvedAt: daysAgoIso(2),
      img: '/src/assets/images/incident_streetlight_out_1798624644916.jpg',
      aiSummary: 'Single fixture driver replacement candidate.',
      aiAction: 'Await citizen confirmation after LED driver swap.',
    },
    {
      code: 'CP-2026-0143',
      title: 'Silt overflow from Madhapur storm inlet',
      desc: 'Fine mud and litter overflowing curb grate after overnight washdown.',
      cat: 'Drainage Blockage',
      sev: 'Moderate',
      status: 'Assigned',
      locId: locMadhapur,
      reporterId: citizen2,
      deptCode: 'DRN',
      officerId: officer2,
      lat: 17.44849,
      lng: 78.38088,
      createdAt: daysAgoIso(2),
      deadlineAt: daysAheadIso(1),
      img: '/src/assets/images/incident_drainage_block_1798624644569.jpg',
      aiSummary: 'Third drainage issue at Cyber Towers approach road within 5 months.',
      aiAction: 'Evaluate installation of upstream silt-catch mesh.',
    },
  ];

  for (const item of otherIncidents) {
    insertInc(item);
  }

  // Run Infrastructure Memory Engine across all seeded incidents to build real relations, risk scores & recommendations
  const allIds = db.prepare(`SELECT id FROM incidents ORDER BY created_at ASC`).all() as Array<{ id: number }>;
  for (const row of allIds) {
    generateAndStoreIMEForIncident(row.id);
  }

  // Seed a few notifications
  db.prepare(`INSERT INTO notifications (user_id, incident_id, title, message, category) VALUES (?, ?, ?, ?, ?)`).run(
    citizen1,
    bg3,
    'Please confirm resolution: CP-2026-0129',
    'The repair team marked "Previously patched pothole re-opened after rain" as completed. Confirm whether the issue is resolved.',
    'confirmation'
  );
  db.prepare(`INSERT INTO notifications (user_id, incident_id, title, message, category) VALUES (?, ?, ?, ?, ?)`).run(
    admin1,
    bg4,
    'Critical recurrence alert: Begumpet Flyover Service Road',
    'Infrastructure Memory Engine linked CP-2026-0142 to 3 prior incidents (including post-repair failures). Investigation report recommended.',
    'recurrence'
  );
  db.prepare(`INSERT INTO notifications (user_id, incident_id, title, message, category) VALUES (?, ?, ?, ?, ?)`).run(
    officer1,
    bg4,
    'Overdue Escalation: CP-2026-0142',
    'Assigned deadline passed for Begumpet Flyover Service Road recurring cavity. Please record inspection observations.',
    'escalation'
  );

  // Seed initial audit logs
  db.prepare(`INSERT INTO audit_logs (user_id, actor_email, actor_role, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    admin1,
    'priya.menon@civicpulse.demo',
    'admin',
    'DEMO_ENVIRONMENT_SEEDED',
    'system',
    null,
    'Initialized Deccan Civic Sector sample dataset with 18 incidents, 8 locations, 5 departments, and IME recurrence graph.'
  );
}
