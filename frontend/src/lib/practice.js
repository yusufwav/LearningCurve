// Practice-quiz logic (pure): per-concept question selection, applying
// results to the profile, and picking a sensible default topic to practise.
import { CONCEPTS } from "./data.js";
import { DIAGNOSTIC_BANK } from "./diagnosticBank.js";
import { applyConceptResult, getConcept } from "./profile.js";

/** All bank questions for one concept (3 in the current bank). */
export function practiceQuestionsFor(conceptId) {
  return DIAGNOSTIC_BANK.filter((q) => q.conceptId === conceptId);
}

/**
 * Apply practice answers to a profile (returns a NEW profile):
 * +6 mastery per correct answer, -2 per wrong (smaller stakes than the
 * admission diagnostic — practice is low-pressure by design).
 */
export function applyPractice(profile, questions, answers) {
  let next = profile;
  for (const q of questions) {
    const ok = answers?.[q.id] === q.answerIndex;
    next = applyConceptResult(next, q.conceptId, {
      scoreDelta: ok ? 6 : -2,
      source: "quiz",
      confidence: 0.7,
    });
  }
  return next;
}

/** Concept with the largest goal gap for a target — the sensible default drill. */
export function weakestConceptForTarget(profile, target) {
  let bestId = CONCEPTS[0].id;
  let bestGap = -Infinity;
  for (const [conceptId, goal] of Object.entries(target?.conceptTargets ?? {})) {
    const gap = goal - getConcept(profile, conceptId).mastery;
    if (gap > bestGap) {
      bestGap = gap;
      bestId = conceptId;
    }
  }
  return bestId;
}
