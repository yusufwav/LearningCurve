// Per-user profile store: the single source of truth every feature reads/writes.
// Persisted to localStorage in the demo; maps 1:1 to a user_concept_metrics table later.

export const PROFILE_STORAGE_KEY = "skillsetu-profile-v1";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function blankConcept(source = "none") {
  return { mastery: 0, attempts: 0, trend: 0, confidence: 0, source };
}

export function getConcept(profile, conceptId) {
  const found = profile?.concepts?.[conceptId];
  return found ? { ...found } : blankConcept();
}

/**
 * Apply a learning result to one concept. Returns a NEW profile.
 * result: { newMastery } or { scoreDelta }, plus { source, confidence }.
 */
export function applyConceptResult(profile, conceptId, result = {}) {
  const current = getConcept(profile, conceptId);
  const delta =
    result.newMastery !== undefined
      ? Number(result.newMastery) - current.mastery
      : Number(result.scoreDelta ?? 0);
  const mastery = clamp(Math.round(current.mastery + delta), 0, 100);
  const updated = {
    ...current,
    mastery,
    attempts: current.attempts + 1,
    trend: Math.round((current.trend + delta) / 2),
    confidence:
      result.confidence !== undefined
        ? clamp(Number(result.confidence), 0, 1)
        : clamp(current.confidence + 0.05, 0, 1),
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
