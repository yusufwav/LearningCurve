// Edge-case suite for lib/profile.js + lib/scoring.js. Run: npm test (in frontend/)
import { PERSONAS } from "../src/lib/data.js";
import { computeReadiness } from "../src/lib/scoring.js";
import { applyConceptResult, getConcept, sanitizeProfile } from "../src/lib/profile.js";

let failures = 0;
const check = (name, cond) => {
  console.log(cond ? "PASS" : "FAIL", name);
  if (!cond) failures++;
};

const priya = structuredClone(PERSONAS[0]);
const arjun = structuredClone(PERSONAS[1]);

check("Priya sde index 47", computeReadiness(priya, "sde").index === 47);
check("Arjun sde index 79", computeReadiness(arjun, "sde").index === 79);

// Gates still bind on real evidence
const gated = structuredClone(priya);
gated.arrears = 2;
gated.components.interview = { score: 95, confidence: 0.9 };
gated.components.academic = { score: 95, confidence: 0.9 };
const g = computeReadiness(gated, "sde");
check("arrears gate caps at 55", g.index === 55 && g.gatesApplied.some((x) => x.id === "academic-eligibility"));
check("gatesConsidered marks binding gate", g.gatesConsidered?.some((x) => x.id === "academic-eligibility" && x.binding));

// Null/corrupt profiles degrade, never throw
check("null profile -> 0, no throw", computeReadiness(null, "sde").index === 0);
check("undefined profile -> 0", computeReadiness(undefined, "sde").index === 0);
check("unknown target resolves to sde", computeReadiness(priya, "nonexistent-xyz").targetKey === "sde");

// Score sanitization
const clamped = structuredClone(priya);
clamped.components.documents = { score: 150, confidence: 0.8 };
clamped.components.experience = { score: "", confidence: 0.5 };
const cl = computeReadiness(clamped, "sde");
check("score 150 clamped to 100", cl.components.find((c) => c.key === "documents")?.score === 100);
check("'' score treated missing", !cl.components.some((c) => c.key === "experience"));

// Missing evidence must NOT trip gates
const noEvidence = structuredClone(priya);
delete noEvidence.cgpa;
delete noEvidence.arrears;
delete noEvidence.concepts.communication;
check("missing cgpa/comm -> no gates", computeReadiness(noEvidence, "data-analyst").gatesApplied.length === 0);

// Evidence-backed communication floor
const commFail = structuredClone(arjun);
commFail.concepts.communication = { mastery: 30, attempts: 4, trend: 0, confidence: 0.8, source: "interview" };
for (const k of Object.keys(commFail.components)) commFail.components[k] = { score: 90, confidence: 0.9 };
check("comm<40 with attempts caps at 65", computeReadiness(commFail, "data-analyst").index === 65);
check("comm gate does not bind for sde", computeReadiness(commFail, "sde").gatesApplied.every((x) => x.id !== "communication-floor"));

// Non-binding gate condition is visible in gatesConsidered
const okPriya = structuredClone(priya);
okPriya.cgpa = 5.5; // gate condition true, but index (~47) already below cap
const ok = computeReadiness(okPriya, "sde");
check("non-binding gate listed as considered, not applied", ok.gatesConsidered?.some((x) => x.id === "academic-eligibility" && !x.binding) && ok.gatesApplied.length === 0);

// applyConceptResult hardening
check("abc newMastery is no-op (same ref)", applyConceptResult(priya, "dsa", { newMastery: "abc" }) === priya);
check("empty result is no-op (same ref)", applyConceptResult(priya, "dsa", {}) === priya);
const corrupt = structuredClone(priya);
corrupt.concepts.dsa = { mastery: "abc", attempts: "x", trend: null, confidence: 2, source: 42 };
const san = getConcept(corrupt, "dsa");
check("corrupt concept sanitized", san.mastery === 0 && san.attempts === 0 && san.confidence === 1);
check("confidence rounded (0.85 exact)", getConcept(applyConceptResult(priya, "dsa", { scoreDelta: 5 }), "dsa").confidence === 0.85);
check("original untouched", getConcept(priya, "dsa").mastery === 38);

// Drivers: two strengths + two weakest distinct
const many = structuredClone(arjun);
many.components = {
  admissionPrior: { score: 90, confidence: 0.9 }, academic: { score: 85, confidence: 0.9 },
  validatedSkills: { score: 40, confidence: 0.9 }, documents: { score: 30, confidence: 0.9 },
  interview: { score: 50, confidence: 0.9 }, experience: { score: 20, confidence: 0.9 },
};
const d = computeReadiness(many, "sde").drivers;
check("drivers: 2 strengths + 2 weakest", d.filter((x) => x.kind === "strength").length === 2 && d.filter((x) => x.kind === "weakest").length === 2);

// sanitizeProfile (load-time validation)
check("sanitizeProfile(null) -> null", sanitizeProfile(null) === null);
check("sanitizeProfile({}) -> null", sanitizeProfile({}) === null);
const dirty = sanitizeProfile({
  personaId: 42, name: "", cgpa: "abc", arrears: "2", attendance: 130, year: -1,
  concepts: { dsa: { mastery: "abc", attempts: 3.7, trend: "x", confidence: 2, source: 9 } },
  components: { academic: { score: 150, confidence: 9 }, interview: { score: "", confidence: 0.5 } },
  documents: { resume: "bogus", transcript: "verified" },
});
check("sanitize: bad cgpa -> null (no evidence)", dirty.cgpa === null);
check("sanitize: arrears string '2' -> 2", dirty.arrears === 2);
check("sanitize: attendance clamped 100", dirty.attendance === 100);
check("sanitize: concept sanitized", dirty.concepts.dsa.mastery === 0 && dirty.concepts.dsa.attempts === 3);
check("sanitize: score clamped, '' -> null", dirty.components.academic.score === 100 && dirty.components.interview.score === null);
check("sanitize: bad document status -> pending", dirty.documents.resume === "pending" && dirty.documents.transcript === "verified");

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
process.exitCode = failures ? 1 : 0;
