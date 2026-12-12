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

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.concepts && parsed.components ? parsed : null;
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
