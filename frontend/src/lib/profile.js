// Per-user profile store: the single source of truth every feature reads/writes.
// Persisted to localStorage in the demo; maps 1:1 to a user_concept_metrics table later.

export const PROFILE_STORAGE_KEY = "learningcurve-profile-v1";
export const DEMO_STORAGE_KEY = "learningcurve-demo-v1";
const LEGACY_PROFILE_STORAGE_KEY = "skillsetu-profile-v1"; // pre-rename fallback

/** Demo and personal profiles never share a storage key. */
export function storageKeyFor(profile) {
  return profile?.mode === "demo" ? DEMO_STORAGE_KEY : PROFILE_STORAGE_KEY;
}

export const EVIDENCE_TYPES = [
  "self_reported",
  "resume_claim",
  "platform_assessed",
  "project_evidence",
  "credential_verified",
  "employer_requirement",
  "mentor_verified",
];
const EVIDENCE_TYPE_SET = new Set(EVIDENCE_TYPES);
const EVIDENCE_TYPES_THAT_RAISE_CONFIDENCE = new Set([
  "platform_assessed",
  "project_evidence",
  "credential_verified",
  "mentor_verified",
]);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function blankConcept(source = "none") {
  return { mastery: 0, attempts: 0, trend: 0, confidence: 0, source, lastAttempt: null };
}

const finite = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
// Like finite(), but missing/empty/non-numeric stays null ("no evidence").
const finiteOrNull = (v) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round4 = (v) => Math.round(v * 10000) / 10000;

function sanitizeConcept(found) {
  if (!found || typeof found !== "object") return blankConcept();
  return {
    ...found,
    mastery: Math.round(clamp(finite(found.mastery), 0, 100)),
    attempts: Math.max(0, Math.floor(finite(found.attempts))),
    trend: Math.round(finite(found.trend)),
    confidence: round4(clamp(finite(found.confidence), 0, 1)),
    source: typeof found.source === "string" && found.source ? found.source : "none",
    lastAttempt: (() => { const n = finiteOrNull(found.lastAttempt); return n === null ? null : Math.floor(n); })(),
  };
}

function sanitizeEvidenceEntry(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  const conceptId = typeof raw.conceptId === "string" ? raw.conceptId : "";
  if (!conceptId) return null;
  const scoreN = finiteOrNull(raw.score);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 64) : `ev-${index}`,
    conceptId,
    type: EVIDENCE_TYPE_SET.has(raw.type) ? raw.type : "self_reported",
    source: typeof raw.source === "string" ? raw.source.slice(0, 120) : "Unknown source",
    excerpt: typeof raw.excerpt === "string" ? raw.excerpt.slice(0, 280) : "",
    score: scoreN === null ? null : Math.round(clamp(scoreN, 0, 100)),
    confidence: round4(clamp(finite(raw.confidence), 0, 1)),
    createdAt: (() => { const n = finiteOrNull(raw.createdAt); return n === null ? null : Math.floor(n); })(),
  };
}

/** Latest-first evidence records for one concept. */
export function evidenceFor(profile, conceptId) {
  return (Array.isArray(profile?.evidence) ? profile.evidence : [])
    .filter((e) => e.conceptId === conceptId)
    .slice()
    .reverse();
}

const UCI_NUMERIC_FIELDS = {
  ageAtEnrollment: [16, 80],
  sem1Enrolled: [0, 60],
  sem1Approved: [0, 60],
  sem1Evaluations: [0, 100],
  sem1WithoutEvaluations: [0, 60],
  admissionGrade: [0, 200],
  prevQualGrade: [0, 200],
  sem1Grade: [0, 20],
};
const UCI_DECIMAL_FIELDS = new Set(["sem1Grade"]);

function sanitizeUciInputs(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const [key, [lo, hi]] of Object.entries(UCI_NUMERIC_FIELDS)) {
    const n = finiteOrNull(src[key]);
    if (n === null) {
      out[key] = null;
      continue;
    }
    const clamped = clamp(n, lo, hi);
    out[key] = UCI_DECIMAL_FIELDS.has(key) ? Math.round(clamped * 10) / 10 : Math.round(clamped);
  }
  out.tuitionUpToDate = typeof src.tuitionUpToDate === "boolean" ? src.tuitionUpToDate : null;
  out.scholarshipHolder = typeof src.scholarshipHolder === "boolean" ? src.scholarshipHolder : null;
  return out;
}

/** True when every field needed by the UCI sem-1 research check is present. */
export function hasCompleteUciInputs(profile) {
  const u = profile?.uciInputs;
  if (!u) return false;
  return (
    u.ageAtEnrollment != null &&
    u.sem1Enrolled != null &&
    u.sem1Approved != null &&
    u.sem1Evaluations != null &&
    u.sem1WithoutEvaluations != null &&
    u.sem1Grade != null &&
    u.admissionGrade != null &&
    u.prevQualGrade != null &&
    typeof u.tuitionUpToDate === "boolean" &&
    typeof u.scholarshipHolder === "boolean"
  );
}

/**
 * Append an evidence record. Claims never move mastery; independent evidence
 * can raise confidence. Returns a NEW profile. Duplicate claim/source/excerpt
 * records are ignored so re-running an analysis does not inflate the ledger.
 */
export function addEvidence(profile, entry = {}) {
  if (!profile || typeof profile !== "object" || !entry || typeof entry !== "object") return profile;
  // A market requirement belongs to a listing, never to the student's ledger.
  if (entry.type === "employer_requirement") return profile;
  const conceptId = typeof entry.conceptId === "string" ? entry.conceptId : "";
  if (!conceptId || !profile.concepts?.[conceptId]) return profile;
  const clean = sanitizeEvidenceEntry(
    { ...entry, createdAt: entry.createdAt ?? Date.now() },
    (profile.evidence?.length ?? 0) + 1
  );
  if (!clean) return profile;
  const existing = Array.isArray(profile.evidence) ? profile.evidence : [];
  const duplicate = existing.some(
    (e) =>
      e.conceptId === clean.conceptId &&
      e.type === clean.type &&
      e.source === clean.source &&
      e.excerpt === clean.excerpt
  );
  if (duplicate) return profile;
  const evidence = [...existing, clean].slice(-500);
  const current = getConcept(profile, conceptId);
  const confidence =
    EVIDENCE_TYPES_THAT_RAISE_CONFIDENCE.has(clean.type) && clean.confidence > current.confidence
      ? clean.confidence
      : current.confidence;
  return {
    ...profile,
    evidence,
    concepts: { ...profile.concepts, [conceptId]: { ...current, confidence } },
  };
}

/**
 * Remove one evidence record. The ledger is the user's, so a wrong or stale
 * claim must be removable. Removing a record never changes mastery.
 */
export function removeEvidence(profile, evidenceId) {
  if (!profile || typeof profile !== "object" || typeof evidenceId !== "string") return profile;
  const existing = Array.isArray(profile.evidence) ? profile.evidence : [];
  const evidence = existing.filter((e) => e.id !== evidenceId);
  if (evidence.length === existing.length) return profile;
  return { ...profile, evidence };
}

/**
 * Edit only the human-written part of an evidence record (excerpt, source).
 * Type, score and confidence are not editable here: changing those would let a
 * claim quietly become proof.
 */
export function updateEvidence(profile, evidenceId, patch = {}) {
  if (!profile || typeof profile !== "object" || typeof evidenceId !== "string") return profile;
  const existing = Array.isArray(profile.evidence) ? profile.evidence : [];
  let changed = false;
  const evidence = existing.map((entry) => {
    if (entry.id !== evidenceId) return entry;
    changed = true;
    return {
      ...entry,
      excerpt: typeof patch.excerpt === "string" ? patch.excerpt.slice(0, 280) : entry.excerpt,
      source: typeof patch.source === "string" ? patch.source.slice(0, 120) : entry.source,
    };
  });
  return changed ? { ...profile, evidence } : profile;
}

export function getConcept(profile, conceptId) {
  return sanitizeConcept(profile?.concepts?.[conceptId]);
}

/**
 * Apply a learning result to one concept. Returns a NEW profile.
 * result: { newMastery } or { scoreDelta }, plus { source, confidence }.
 * Invalid results (non-finite numbers, empty result) are a no-op returning
 * the SAME profile object, a bad quiz payload must never poison stored state.
 */
export function applyConceptResult(profile, conceptId, result = {}) {
  if (!profile || typeof profile !== "object" || !result || typeof result !== "object") return profile;
  if (result.newMastery === undefined && result.scoreDelta === undefined) return profile;
  const current = getConcept(profile, conceptId);
  let delta;
  if (result.newMastery !== undefined) {
    if (!Number.isFinite(Number(result.newMastery))) return profile;
    delta = Number(result.newMastery) - current.mastery;
  } else {
    if (!Number.isFinite(Number(result.scoreDelta))) return profile;
    delta = Number(result.scoreDelta);
  }
  const mastery = clamp(Math.round(current.mastery + delta), 0, 100);
  const confRaw = result.confidence !== undefined ? Number(result.confidence) : NaN;
  const updated = {
    ...current,
    mastery,
    attempts: current.attempts + 1,
    trend: Math.round((current.trend + delta) / 2),
    confidence: Number.isFinite(confRaw)
      ? round4(clamp(confRaw, 0, 1))
      : round4(clamp(current.confidence + 0.05, 0, 1)),
    source: result.source ?? current.source,
    lastAttempt: Date.now(),
  };
  // Daily tracker: every applied result is one practice session.
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const activityLog = [
    ...(Array.isArray(profile.activityLog) ? profile.activityLog : []),
    { date: day, conceptId, source: result.source ?? current.source ?? "practice" },
  ].slice(-1200);
  const evidenceEntry = {
    id: `ev-${Date.now()}-${Math.round(mastery)}`,
    conceptId,
    type: result.evidenceType ?? "platform_assessed",
    source: result.source ?? current.source ?? "practice",
    excerpt: String(result.excerpt ?? result.label ?? "Applied practice result").slice(0, 280),
    score: mastery,
    confidence: updated.confidence,
    createdAt: Date.now(),
  };
  const evidence = [...(Array.isArray(profile.evidence) ? profile.evidence : []), evidenceEntry].slice(-500);
  return { ...profile, concepts: { ...profile.concepts, [conceptId]: updated }, activityLog, evidence };
}

const COMPONENT_KEYS = [
  "admissionPrior", "academic", "validatedSkills", "documents", "interview", "experience",
];
const DOCUMENT_STATUSES = new Set(["verified", "pending", "missing", "expired"]);

/**
 * Validate + sanitize an untrusted persisted profile (localStorage or import).
 * Returns null for structurally invalid input; otherwise a profile whose
 * numerics are finite/clamped and whose enums are whitelisted. Missing
 * cgpa/arrears stay null ("no evidence") rather than becoming 0/failing.
 */
/**
 * Sanitize the canonical study plan stored with an Intelligence run.
 * The backend is the plan producer, but localStorage can be edited, so every
 * field is re-bounded here and URLs are restricted to http(s).
 */
export function sanitizePlan(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.steps)) return null;
  const text = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
  const intIn = (v, lo, hi, fallback = lo) => {
    const n = finiteOrNull(v);
    return n === null ? fallback : Math.round(clamp(n, lo, hi));
  };
  const steps = raw.steps
    .filter((s) => s && typeof s === "object" && typeof s.conceptId === "string" && s.conceptId)
    .slice(0, 30)
    .map((s, i) => {
      const conceptId = s.conceptId.slice(0, 40);
      const mastery = intIn(s.mastery, 0, 100);
      const goal = intIn(s.goal, 0, 100);
      const tab = s.tab === "interview" ? "interview" : "academics";
      const sources = Array.isArray(s.sources)
        ? s.sources
            .filter((src) => src && typeof src === "object" && typeof src.url === "string" && /^https?:\/\/[^\s]+$/.test(src.url))
            .slice(0, 3)
            .map((src) => ({
              title: text(src.title, 160) || "Listing",
              company: text(src.company, 100),
              url: src.url.slice(0, 500),
            }))
        : [];
      return {
        conceptId,
        label: text(s.label, 80) || conceptId,
        mastery,
        goal,
        gap: Math.max(0, goal - mastery),
        status: text(s.status, 20),
        requirement: text(s.requirement, 40),
        weeks: intIn(s.weeks, 1, 104, 1),
        action: text(s.action, 300),
        tab,
        deepLink: `${tab}?concept=${encodeURIComponent(conceptId)}`,
        objective: text(s.objective, 300),
        expected_output: text(s.expected_output, 400),
        completion_check: text(s.completion_check, 400),
        sources,
        why: text(s.why, 300),
        depth: intIn(s.depth, 0, 10, 0),
        order: i + 1,
      };
    });
  const goals = {};
  if (raw.goals && typeof raw.goals === "object") {
    for (const [id, value] of Object.entries(raw.goals).slice(0, 40)) {
      if (typeof id === "string" && /^[a-z0-9-]{1,40}$/.test(id)) goals[id] = intIn(value, 0, 100);
    }
  }
  return {
    steps,
    goals,
    total_weeks: steps.reduce((sum, s) => sum + s.weeks, 0),
    hours_per_week: (() => {
      const n = finiteOrNull(raw.hours_per_week);
      return n === null ? 6 : Math.round(clamp(n, 0.5, 40) * 10) / 10;
    })(),
    estimate_note: text(raw.estimate_note, 400),
    replan_note: text(raw.replan_note, 400),
  };
}

export function sanitizeProfile(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!raw.concepts || typeof raw.concepts !== "object") return null;
  if (!raw.components || typeof raw.components !== "object") return null;

  const concepts = {};
  for (const [id, value] of Object.entries(raw.concepts)) {
    concepts[id] = sanitizeConcept(value);
  }
  const components = {};
  for (const key of COMPONENT_KEYS) {
    const comp = raw.components[key];
    if (!comp || typeof comp !== "object") continue;
    const score = finiteOrNull(comp.score);
    components[key] = {
      score: score === null ? null : clamp(score, 0, 100),
      confidence: round4(clamp(finite(comp.confidence) ?? 0, 0, 1)),
    };
  }
  const documents = {};
  if (raw.documents && typeof raw.documents === "object") {
    for (const [id, status] of Object.entries(raw.documents)) {
      documents[id] = DOCUMENT_STATUSES.has(status) ? status : "pending";
    }
  }
  const cgpa = finiteOrNull(raw.cgpa);
  const arrears = finiteOrNull(raw.arrears);
  const countOrNull = (v) => {
    const n = finiteOrNull(v);
    return n === null ? null : Math.max(0, Math.floor(n));
  };
  const experienceCounts = {
    internships: countOrNull(raw.experienceCounts?.internships),
    projects: countOrNull(raw.experienceCounts?.projects),
  };
  // Support-only context (internet/tuition/medium/commute): adapts HOW we help
  // (resources, language, low-data formats). NEVER a scoring input.
  const ctx = raw.context && typeof raw.context === "object" ? raw.context : {};
  const context = {
    internetAccess: typeof ctx.internetAccess === "boolean" ? ctx.internetAccess : null,
    tuition: typeof ctx.tuition === "boolean" ? ctx.tuition : null,
    medium: typeof ctx.medium === "string" && ctx.medium.trim() ? ctx.medium : null,
    commuteMinutes: (() => { const n = finiteOrNull(ctx.commuteMinutes); return n === null ? null : clamp(n, 0, 600); })(),
  };
  const suggestions = Array.isArray(raw.suggestions)
    ? raw.suggestions
        .filter((s) => s && typeof s === "object")
        .map((s, i) => ({
          id: typeof s.id === "string" && s.id ? s.id : `sug-${i}`,
          type: typeof s.type === "string" && s.type ? s.type : "general",
          conceptId: typeof s.conceptId === "string" ? s.conceptId : null,
          predictedImpact: finiteOrNull(s.predictedImpact),
          effortWeeks: finiteOrNull(s.effortWeeks),
          confidence: (() => { const n = finiteOrNull(s.confidence); return n === null ? 0 : round4(clamp(n, 0, 1)); })(),
          status: ["suggested", "completed", "dismissed"].includes(s.status) ? s.status : "suggested",
          actualGain: finiteOrNull(s.actualGain),
          createdAt: finiteOrNull(s.createdAt),
        }))
    : [];
  const activityLog = Array.isArray(raw.activityLog)
    ? raw.activityLog
        .filter(
          (e) =>
            e &&
            typeof e === "object" &&
            typeof e.date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
            typeof e.conceptId === "string"
        )
        .map((e) => ({
          date: e.date,
          conceptId: e.conceptId,
          source: typeof e.source === "string" && e.source ? e.source : "practice",
        }))
        .slice(-1200)
    : [];
  const testWins = Array.isArray(raw.testWins)
    ? raw.testWins
        .filter(
          (e) =>
            e &&
            typeof e === "object" &&
            typeof e.date === "string" &&
            /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
            typeof e.source === "string" &&
            e.source
        )
        .map((e) => ({ date: e.date, source: e.source.slice(0, 24) }))
        .slice(-200)
    : [];
  const evidence = Array.isArray(raw.evidence)
    ? raw.evidence
        .map((e, i) => sanitizeEvidenceEntry(e, i))
        .filter((e) => e && e.type !== "employer_requirement")
        .slice(-500)
    : [];
  const orchestratorRuns = Array.isArray(raw.orchestratorRuns)
    ? raw.orchestratorRuns
        .filter((r) => r && typeof r === "object")
        .map((r, i) => {
          const concepts = {};
          if (r.concepts && typeof r.concepts === "object") {
            for (const [id, value] of Object.entries(r.concepts)) {
              concepts[id] = Math.round(clamp(finite(value), 0, 100));
            }
          }
          const scoreN = finiteOrNull(r.score);
          const confidence = {};
          if (r.confidence && typeof r.confidence === "object") {
            for (const [id, value] of Object.entries(r.confidence)) {
              confidence[id] = round4(clamp(finite(value), 0, 1));
            }
          }
          return {
            id: typeof r.id === "string" && r.id ? r.id.slice(0, 64) : `run-${i}`,
            goal: typeof r.goal === "string" ? r.goal.slice(0, 200) : "",
            target: typeof r.target === "string" ? r.target.slice(0, 40) : "sde",
            score: scoreN === null ? null : Math.round(clamp(scoreN, 0, 100)),
            evidenceCount: Math.max(0, Math.floor(finite(r.evidenceCount))),
            createdAt: (() => { const n = finiteOrNull(r.createdAt); return n === null ? null : Math.floor(n); })(),
            concepts,
            confidence,
            plan: sanitizePlan(r.plan),
          };
        })
        .slice(-8)
    : [];
  return {
    activityLog,
    testWins,
    evidence,
    orchestratorRuns,
    personaId: typeof raw.personaId === "string" && raw.personaId ? raw.personaId : "custom",
    // Seeded personas are demo data. Anything explicitly marked real stays real.
    mode: raw.mode === "real" || raw.mode === "demo"
      ? raw.mode
      : (typeof raw.personaId === "string" && raw.personaId && raw.personaId !== "custom" ? "demo" : "real"),
    name: typeof raw.name === "string" && raw.name ? raw.name : "Unknown",
    stream: typeof raw.stream === "string" && raw.stream ? raw.stream : "Unknown",
    year: Math.max(0, Math.floor(finite(raw.year) ?? 0)),
    cgpa: cgpa === null ? null : clamp(cgpa, 0, 10),
    arrears: arrears === null ? null : Math.max(0, Math.floor(arrears)),
    attendance: clamp(finite(raw.attendance) ?? 0, 0, 100),
    priorPercent: (() => { const n = finiteOrNull(raw.priorPercent); return n === null ? null : clamp(n, 0, 100); })(),
    studyHoursWeek: (() => { const n = finiteOrNull(raw.studyHoursWeek); return n === null ? null : clamp(n, 0, 60); })(),
    onTimeRatio: (() => { const n = finiteOrNull(raw.onTimeRatio); return n === null ? null : clamp(n, 0, 1); })(),
    experienceCounts,
    context,
    uciInputs: sanitizeUciInputs(raw.uciInputs),
    suggestions,
    concepts,
    components,
    documents,
  };
}

/**
 * Derive the documents component from the checklist statuses.
 * verified=100, pending=50, expired=40, missing=0 (equal weights).
 * No documents recorded -> { score: null } (no evidence, renormalised away).
 */
export function deriveDocumentsComponent(profile) {
  const docs = profile?.documents;
  if (!docs || typeof docs !== "object") return { score: null, confidence: 0 };
  const entries = Object.values(docs);
  if (!entries.length) return { score: null, confidence: 0 };
  const points = { verified: 100, pending: 50, expired: 40, missing: 0 };
  const score = Math.round(entries.reduce((s, st) => s + (points[st] ?? 50), 0) / entries.length);
  const verified = entries.filter((s) => s === "verified").length;
  const pending = entries.filter((s) => s === "pending").length;
  return { score, confidence: round4((verified + 0.5 * pending) / entries.length) };
}

/**
 * Derive the experience component from validated counts.
 * score = internships*35 + projects*12 (clamped 0-100); both counts missing
 * -> { score: null }. Explicit zeros are evidence (score 0, confidence 0.4).
 */
export function deriveExperienceComponent(profile) {
  const ec = profile?.experienceCounts;
  const internships = finiteOrNull(ec?.internships);
  const projects = finiteOrNull(ec?.projects);
  if (internships === null && projects === null) return { score: null, confidence: 0 };
  const total = (internships ?? 0) + (projects ?? 0);
  return {
    score: clamp(Math.round((internships ?? 0) * 35 + (projects ?? 0) * 12), 0, 100),
    confidence: total > 0 ? round4(Math.min(1, total / 6)) : 0.4,
  };
}

/**
 * Record a scored-80+ test result (practice / interview / resume) for the
 * knowledge-graph Test Scoring branch. Returns a NEW profile.
 */
export function recordTestWin(profile, source) {
  if (!profile || typeof profile !== "object") return profile;
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const testWins = [
    ...(Array.isArray(profile.testWins) ? profile.testWins : []),
    { date: day, source: String(source ?? "practice").slice(0, 24) },
  ].slice(-200);
  return { ...profile, testWins };
}

export function loadProfile(mode = "real") {
  try {
    const key = mode === "demo" ? DEMO_STORAGE_KEY : PROFILE_STORAGE_KEY;
    const raw = localStorage.getItem(key)
      ?? (mode === "demo" ? null : localStorage.getItem(LEGACY_PROFILE_STORAGE_KEY));
    if (!raw) return null;
    const profile = sanitizeProfile(JSON.parse(raw));
    if (!profile) return null;
    // A demo record can never be loaded as a real profile, or the reverse.
    return profile.mode === mode ? profile : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(storageKeyFor(profile), JSON.stringify(profile));
  } catch {
    // storage unavailable (private mode etc.), demo continues in-memory
  }
}
