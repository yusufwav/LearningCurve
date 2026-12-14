// Interview Prep logic (pure): question selection, spoken-answer scoring,
// and applying results to the shared profile.
import { CONCEPTS } from "./data.js";
import { INTERVIEW_BANK } from "./interviewBank.js";
import { applyConceptResult, getConcept } from "./profile.js";

/** Resolve a requested interview topic, falling back when it is unknown. */
export function resolveInterviewConcept(candidate, fallback) {
  return CONCEPTS.some((c) => c.id === candidate) ? candidate : fallback;
}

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

// --- Number-word normalisation ---------------------------------------------
// Speech recognition often writes numbers as words ("eight hundred and
// eighty"), while rubric keywords use digits ("880"). Convert spoken number
// sequences to digits before matching so spoken answers aren't penalised
// for the transcriber's formatting.
const ONES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const isNumberWord = (w) =>
  w in ONES || w in TENS || w === "hundred" || w === "thousand" || w === "million" || w === "point";

/** "eight hundred and eighty" -> "880"; "three point five" -> "3.5". */
export function normalizeNumberWords(text) {
  const tokens = String(text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    if (!isNumberWord(tokens[i])) {
      out.push(tokens[i]);
      i++;
      continue;
    }
    // Consume one number sequence (allowing "and" between parts).
    let total = 0;
    let current = 0;
    let decimal = null;
    let sawAny = false;
    while (i < tokens.length) {
      const w = tokens[i];
      if (w in ONES) { current += ONES[w]; sawAny = true; }
      else if (w in TENS) { current += TENS[w]; sawAny = true; }
      else if (w === "hundred") { current = (current || 1) * 100; sawAny = true; }
      else if (w === "thousand") { total += (current || 1) * 1000; current = 0; sawAny = true; }
      else if (w === "million") { total += (current || 1) * 1000000; current = 0; sawAny = true; }
      else if (w === "point") { decimal = ""; }
      else if (w === "and" && sawAny && decimal === null) {
        // connector inside a number ("eight hundred and eighty"), peek ahead
        const next = tokens[i + 1];
        if (next && isNumberWord(next)) { i++; continue; }
        break;
      } else break;
      i++;
      if (decimal !== null) {
        // after "point", each following digit word extends the fraction
        while (i < tokens.length && tokens[i] in ONES && ONES[tokens[i]] < 10) {
          decimal += String(ONES[tokens[i]]);
          i++;
        }
        break;
      }
    }
    if (sawAny) out.push(String(total + current) + (decimal ? `.${decimal}` : ""));
  }
  return out.join(" ");
}

// Spelling-variant-insensitive term match: "generalisation" matches
// "generalization", plurals match singulars, digits match number words
// (caller passes already-normalised text).
function termMatches(normalizedText, rawTerm) {
  const variants = (s) =>
    s
      .replace(/isation/g, "ization")
      .replace(/isations/g, "izations")
      .replace(/ising/g, "izing")
      .replace(/ise\b/g, "ize");
  const hay = variants(normalizedText);
  const term = variants(String(rawTerm).toLowerCase());
  if (hay.includes(term)) return true;
  if (/^[a-z]+$/.test(term) && term.length > 3) {
    if (term.endsWith("s") && hay.includes(term.slice(0, -1))) return true;
    if (hay.includes(`${term}s`)) return true;
  }
  return false;
}

// Core vocabulary a genuine answer on each topic naturally uses. Combined
// with the question's rubric keywords, this is the topic-relevance test:
// an answer can hit generic rubric words ("data", "model") while actually
// talking about something else, fewer than 4 distinct topic ideas spotted
// means the answer is treated as off-topic and capped.
const TOPIC_TERMS = {
  python: ["variable", "function", "list", "dictionary", "loop", "string", "integer", "class", "object", "module", "exception", "tuple"],
  aptitude: ["percentage", "ratio", "average", "speed", "distance", "profit", "series", "probability", "interest", "remainder", "total"],
  communication: ["presentation", "audience", "team", "feedback", "explain", "listen", "conflict", "prepare", "structure", "message", "conversation", "clarify"],
  dsa: ["array", "tree", "graph", "stack", "queue", "node", "pointer", "sorting", "searching", "complexity", "recursion", "hash"],
  dbms: ["table", "row", "column", "primary key", "foreign key", "normalization", "transaction", "index", "query", "relation", "schema"],
  os: ["process", "thread", "memory", "scheduling", "kernel", "deadlock", "context switch", "cpu", "operating system", "resource"],
  sql: ["select", "join", "where", "group by", "order by", "table", "query", "aggregate", "filter", "rows", "clause"],
  "web-react": ["component", "state", "props", "render", "jsx", "hook", "dom", "frontend", "user interface", "click", "page"],
  "backend-apis": ["api", "endpoint", "request", "response", "server", "authentication", "rest", "database", "status code", "json", "route"],
  "ml-basics": ["model", "training", "dataset", "predict", "classification", "regression", "features", "algorithm", "accuracy", "supervised", "overfitting", "validation"],
};

// A typed/spoken answer shorter than this cannot demonstrate coverage, however
// many rubric words it happens to contain (keyword stuffing).
const MIN_WORDS = 12;
// Explicit self-contradiction: a "both X and also not X" phrasing about a topic
// term. Narrow on purpose, so a nuanced "not always, but usually" answer is not
// punished.
const CONTRADICTION_CUE = /\b(?:and also|but also|yet also|while also)\b/;
const NEGATION_CUE = /\b(?:not|never|no|isn't|aren't|doesn't|does not|cannot|can't)\b/;

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasContradiction(lower, terms) {
  if (!CONTRADICTION_CUE.test(lower) || !NEGATION_CUE.test(lower)) return false;
  return terms.some((t) => {
    const esc = escapeRegExp(t.toLowerCase());
    const negNear = new RegExp(
      `\\b(?:not|never|no|isn't|aren't|doesn't|does not|cannot|can't)\\b\\s+(?:\\w+\\s+){0,2}${esc}\\b`
    );
    return negNear.test(lower);
  });
}

/**
 * Anchor an AI-judge mark to the deterministic checklist ceiling. The model may
 * improve wording credit by at most 20 points, and it can never rescue an
 * off-topic answer. This keeps the AI from silently overriding the rubric.
 */
export function anchorJudgeScore(base, judgeScore) {
  const fallback = Number.isFinite(Number(base?.score)) ? Number(base.score) : 0;
  const j = Number(judgeScore);
  if (!Number.isFinite(j)) return fallback;
  const ceiling = base?.offTopic ? Math.min(24, fallback) : Math.min(100, fallback + 20);
  return Math.max(0, Math.min(Math.round(j), ceiling));
}

/**
 * Score a spoken/typed answer against the question's keyword rubric.
 * mode "speech" also factors pace (words per minute); typed answers are
 * scored on coverage only (typing speed says nothing about speaking).
 */
export function scoreInterviewAnswer(answerText, question, { durationSec = 0, mode = "typed" } = {}) {
  const text = String(answerText ?? "");
  const lower = normalizeNumberWords(text);
  const keywords = question?.keywords ?? [];
  const matched = keywords.filter((k) => termMatches(lower, k));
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
  let score = Math.round(Math.min(1, Math.max(0, base - Math.min(0.15, fillerRate * 1.5))) * 100);

  // Topic-relevance gate: count distinct on-topic ideas (rubric keywords +
  // the concept's core vocabulary) actually present in the answer.
  const topicTerms = [
    ...new Set([
      ...keywords.map((k) => k.toLowerCase()),
      ...(TOPIC_TERMS[question?.conceptId] ?? []),
    ]),
  ];
  const topicHits = topicTerms.filter((t) => termMatches(lower, t)).length;
  const topicRatio = topicTerms.length ? topicHits / topicTerms.length : 0;
  const offTopic = topicHits < 4;
  if (offTopic) score = Math.min(score, 24);
  else if (topicRatio < 0.18) score = Math.round(score * 0.75);
  // Short answers and explicit self-contradictions cannot score high, even when
  // they contain every rubric word.
  const tooShort = words > 0 && words < MIN_WORDS;
  if (tooShort) score = Math.min(score, Math.round((words / MIN_WORDS) * 50));
  const contradictory = hasContradiction(lower, topicTerms);
  if (contradictory) score = Math.min(score, 30);

  return {
    score,
    coveragePct: Math.round(coverage * 100),
    matched,
    missing,
    wordCount: words,
    wpm,
    fillerCount,
    topicHits,
    topicTotal: topicTerms.length,
    topicRatioPct: Math.round(topicRatio * 100),
    offTopic,
    tooShort,
    contradictory,
  };
}

/**
 * Apply deterministic hard caps after every blend (delivery or AI). A cap must
 * never be undone by a high delivery score or an AI mark.
 */
export function applyHardCaps(base, blendedScore) {
  const raw = Number(blendedScore);
  const start = Number.isFinite(raw) ? raw : Number(base?.score) || 0;
  let score = Math.max(0, Math.min(100, Math.round(start)));
  if (base?.offTopic) score = Math.min(score, 24);
  if (base?.contradictory) score = Math.min(score, 30);
  if (base?.tooShort) {
    const words = Number(base.wordCount) || 0;
    score = Math.min(score, Math.round((words / MIN_WORDS) * 50));
  }
  return score;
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
