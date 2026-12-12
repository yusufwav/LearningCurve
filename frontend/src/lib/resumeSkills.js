// Resume claimed-skill extraction + claimed-vs-validated comparison (pure).
// Keyword dictionaries per concept; matching is substring on lowercase text.
import { CONCEPTS } from "./data.js";
import { getConcept } from "./profile.js";

export const SKILL_KEYWORDS = {
  python: ["python", "django", "flask", "pandas", "numpy"],
  aptitude: ["aptitude", "quantitative", "logical reasoning", "reasoning"],
  communication: ["presentation", "public speaking", "technical writing", "client communication", "stakeholder"],
  dsa: ["data structures", "algorithms", "binary search", "sorting", "dynamic programming", "linked list", "trees", "graphs"],
  dbms: ["dbms", "database design", "normalization", "normalisation", "rdbms", "database management"],
  os: ["operating systems", "linux", "kernel", "scheduling", "deadlock"],
  sql: ["sql", "mysql", "postgresql", "postgres", "sqlite", "joins", "queries"],
  "web-react": ["react", "javascript", "typescript", "html", "css", "frontend", "front-end"],
  "backend-apis": ["rest api", "restful", "backend", "express", "node.js", "nodejs", "fastapi", "django rest", "api development"],
  "ml-basics": ["machine learning", "scikit-learn", "sklearn", "tensorflow", "pytorch", "regression", "classification", "model training"],
};

/** Extract claimed skills from resume text -> { [conceptId]: matchedTerms[] }. */
export function extractClaimedSkills(text) {
  const lower = String(text ?? "").toLowerCase();
  const out = {};
  for (const { id } of CONCEPTS) {
    const terms = (SKILL_KEYWORDS[id] ?? []).filter((t) => lower.includes(t));
    if (terms.length) out[id] = terms;
  }
  return out;
}

/**
 * Compare claimed skills against proven mastery.
 * Returns per-concept rows plus a validatedSkills component derived from
 * evidence concepts (claimed OR practised): mean mastery, confidence grows
 * with the share of concepts that have any evidence.
 */
export function compareClaims(profile, extracted) {
  const rows = CONCEPTS.map(({ id, label }) => {
    const mastery = getConcept(profile, id).mastery;
    const attempts = getConcept(profile, id).attempts;
    const matchedTerms = extracted?.[id] ?? [];
    const claimed = matchedTerms.length > 0;
    const status = !claimed ? "not-claimed" : mastery >= 60 ? "backed" : mastery >= 40 ? "developing" : "unproven";
    return { conceptId: id, label, mastery, attempts, claimed, matchedTerms, status };
  });
  const evidence = rows.filter((r) => r.claimed || r.attempts > 0);
  const validatedComponent = evidence.length
    ? {
        score: Math.round(evidence.reduce((s, r) => s + r.mastery, 0) / evidence.length),
        confidence: Math.round(Math.min(1, evidence.length / CONCEPTS.length) * 10000) / 10000,
      }
    : { score: null, confidence: 0 };
  return { rows, validatedComponent };
}

export const CLAIM_STATUS_LABELS = {
  backed: "Backed up",
  developing: "Getting there",
  unproven: "Claimed, not proven yet",
  "not-claimed": "Not on your resume",
};
