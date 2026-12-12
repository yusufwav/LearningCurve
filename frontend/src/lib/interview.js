// Interview Prep logic (pure): question selection, spoken-answer scoring,
// and applying results to the shared profile.
import { CONCEPTS } from "./data.js";
import { INTERVIEW_BANK } from "./interviewBank.js";
import { applyConceptResult, getConcept } from "./profile.js";

/** Concept with the largest goal gap for the target (interview default topic). */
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

/**
 * Pick the next question for a concept: first bank entry not yet asked;
 * when the concept's list is exhausted, cycle back to its first question.
 */
export function selectInterviewQuestion(conceptId, askedIds = []) {
  const pool = INTERVIEW_BANK.filter((q) => q.conceptId === conceptId);
  if (!pool.length) return null;
  return pool.find((q) => !askedIds.includes(q.id)) ?? pool[0];
}

const FILLERS = ["um", "uh", "like", "actually", "basically", "youknow", "err"];

/**
 * Score a spoken/typed answer against the question's keyword rubric.
 * mode "speech" also factors pace (words per minute); typed answers are
 * scored on coverage only (typing speed says nothing about speaking).
 */
export function scoreInterviewAnswer(answerText, question, { durationSec = 0, mode = "typed" } = {}) {
  const text = String(answerText ?? "");
  const lower = text.toLowerCase();
  const keywords = question?.keywords ?? [];
  const matched = keywords.filter((k) => lower.includes(k.toLowerCase()));
  const missing = keywords.filter((k) => !matched.includes(k));
  const coverage = keywords.length ? matched.length / keywords.length : 0;

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const fillerCount = words
    ? text.toLowerCase().split(/[^a-z']+/).filter((w) => FILLERS.includes(w)).length
    : 0;
  const wpm = mode === "speech" && durationSec > 0 ? Math.round(words / (durationSec / 60)) : null;
  let paceScore = 1;
  if (wpm !== null) {
    paceScore = wpm < 80 ? wpm / 80 : wpm <= 170 ? 1 : Math.max(0, 1 - (wpm - 170) / 120);
  }
  const fillerRate = words ? fillerCount / words : 0;
  const base = mode === "speech" ? coverage * 0.7 + paceScore * 0.3 : coverage;
  const score = Math.round(Math.min(1, Math.max(0, base - Math.min(0.15, fillerRate * 1.5))) * 100);

  return {
    score,
    coveragePct: Math.round(coverage * 100),
    matched,
    missing,
    wordCount: words,
    wpm,
    fillerCount,
  };
}

/**
 * Apply a scored answer: concept mastery (+6 strong / +2 ok / -2 weak),
 * communication gets a smaller bump too (unless it already is the topic),
 * and the interview component becomes a running average.
 */
export function applyInterviewAnswer(profile, question, scored) {
  if (!profile || !question) return profile;
  const conceptDelta = scored.score >= 70 ? 6 : scored.score >= 40 ? 2 : -2;
  let next = applyConceptResult(profile, question.conceptId, {
    scoreDelta: conceptDelta,
    source: "interview",
    confidence: 0.7,
  });
  if (question.conceptId !== "communication") {
    const commDelta = scored.score >= 70 ? 4 : scored.score >= 40 ? 1 : -1;
    next = applyConceptResult(next, "communication", {
      scoreDelta: commDelta,
      source: "interview",
      confidence: 0.6,
    });
  }
  const prev = next.components?.interview;
  const interview = prev?.score == null
    ? { score: scored.score, confidence: 0.6 }
    : {
        score: Math.round((prev.score + scored.score) / 2),
        confidence: Math.min(0.95, Math.round(((prev.confidence ?? 0) + 0.1) * 10000) / 10000),
      };
  return { ...next, components: { ...next.components, interview } };
}
