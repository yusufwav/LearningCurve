// Admission diagnostic session logic (pure). The Admission view collects
// answers; these helpers select questions, score them, and apply results
// to the shared profile (concepts + admissionPrior component).
import { CONCEPTS } from "./data.js";
import { DIAGNOSTIC_BANK } from "./diagnosticBank.js";
import { applyConceptResult } from "./profile.js";

/** Deterministic diagnostic set: first `perConcept` bank questions per concept, in CONCEPTS order. */
export function selectDiagnosticQuestions(perConcept = 2) {
  const byConcept = new Map();
  for (const q of DIAGNOSTIC_BANK) {
    if (!byConcept.has(q.conceptId)) byConcept.set(q.conceptId, []);
    byConcept.get(q.conceptId).push(q);
  }
  const out = [];
  for (const { id } of CONCEPTS) {
    out.push(...(byConcept.get(id) ?? []).slice(0, Math.max(1, perConcept)));
  }
  return out;
}

/** Score answers ({questionId: choiceIndex}) against the question list. */
export function scoreDiagnostic(questions, answers) {
  let correct = 0;
  const perConcept = {};
  for (const q of questions) {
    const ok = answers?.[q.id] === q.answerIndex;
    if (ok) correct += 1;
    const rec = (perConcept[q.conceptId] ??= { correct: 0, total: 0 });
    rec.total += 1;
    if (ok) rec.correct += 1;
  }
  const total = questions.length;
  return { correct, total, percent: total ? Math.round((correct / total) * 100) : 0, perConcept };
}

/**
 * Apply a completed diagnostic to a profile (returns a NEW profile):
 * +10 mastery per correct answer, -4 per wrong (clamped inside
 * applyConceptResult), source "diagnostic", and the admissionPrior
 * component set from the overall percentage.
 */
export function applyDiagnostic(profile, questions, answers) {
  let next = profile;
  for (const q of questions) {
    const ok = answers?.[q.id] === q.answerIndex;
    next = applyConceptResult(next, q.conceptId, {
      scoreDelta: ok ? 10 : -4,
      source: "diagnostic",
      confidence: 0.7,
    });
  }
  const { percent } = scoreDiagnostic(questions, answers);
  return {
    ...next,
    components: {
      ...next.components,
      admissionPrior: { score: percent, confidence: 0.75 },
    },
  };
}
