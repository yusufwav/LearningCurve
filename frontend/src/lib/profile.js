// Per-user profile store: the single source of truth every feature reads/writes.
// Persisted to localStorage in the demo; maps 1:1 to a user_concept_metrics table later.

export const PROFILE_STORAGE_KEY = "learningcurve-profile-v1";
const LEGACY_PROFILE_STORAGE_KEY = "skillsetu-profile-v1"; // pre-rename fallback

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
  return { ...profile, concepts: { ...profile.concepts, [conceptId]: updated }, activityLog };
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
  return {
    activityLog,
    testWins,
    personaId: typeof raw.personaId === "string" && raw.personaId ? raw.personaId : "custom",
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

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY) ?? localStorage.getItem(LEGACY_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // storage unavailable (private mode etc.), demo continues in-memory
  }
}
