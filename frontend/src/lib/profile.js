// Per-user profile store: the single source of truth every feature reads/writes.
// Persisted to localStorage in the demo; maps 1:1 to a user_concept_metrics table later.

export const PROFILE_STORAGE_KEY = "skillsetu-profile-v1";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function blankConcept(source = "none") {
  return { mastery: 0, attempts: 0, trend: 0, confidence: 0, source };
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
  };
}

export function getConcept(profile, conceptId) {
  return sanitizeConcept(profile?.concepts?.[conceptId]);
}

/**
 * Apply a learning result to one concept. Returns a NEW profile.
 * result: { newMastery } or { scoreDelta }, plus { source, confidence }.
 * Invalid results (non-finite numbers, empty result) are a no-op returning
 * the SAME profile object — a bad quiz payload must never poison stored state.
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
  };
  return { ...profile, concepts: { ...profile.concepts, [conceptId]: updated } };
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
  return {
    personaId: typeof raw.personaId === "string" && raw.personaId ? raw.personaId : "custom",
    name: typeof raw.name === "string" && raw.name ? raw.name : "Unknown",
    stream: typeof raw.stream === "string" && raw.stream ? raw.stream : "Unknown",
    year: Math.max(0, Math.floor(finite(raw.year) ?? 0)),
    cgpa: cgpa === null ? null : clamp(cgpa, 0, 10),
    arrears: arrears === null ? null : Math.max(0, Math.floor(arrears)),
    attendance: clamp(finite(raw.attendance) ?? 0, 0, 100),
    concepts,
    components,
    documents,
  };
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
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
    // storage unavailable (private mode etc.) — demo continues in-memory
  }
}
