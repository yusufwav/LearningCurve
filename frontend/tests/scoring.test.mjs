// Edge-case suite for lib/profile.js + lib/scoring.js. Run: npm test (in frontend/)
import { PERSONAS } from "../src/lib/data.js";
import { computeReadiness } from "../src/lib/scoring.js";
import { DEMO_STORAGE_KEY, PROFILE_STORAGE_KEY, addEvidence, applyConceptResult, deriveDocumentsComponent, deriveExperienceComponent, evidenceFor, getConcept, loadProfile, recordTestWin, removeEvidence, sanitizePlan, sanitizeProfile, saveProfile, storageKeyFor, updateEvidence } from "../src/lib/profile.js";
import { DIAGNOSTIC_BANK } from "../src/lib/diagnosticBank.js";
import { INTERVIEW_BANK } from "../src/lib/interviewBank.js";
import { buildModel1Features, buildPlacementFeatures, buildRealModel1Features, buildRealModel1Provenance, streamForPlacement } from "../src/lib/features.js";
import { applyDiagnostic, scoreDiagnostic, selectDiagnosticQuestions } from "../src/lib/diagnostic.js";
import { applyPractice, practiceQuestionsFor, weakestConceptForTarget } from "../src/lib/practice.js";
import { buildRunSummary, diffRuns, latestPlanFor, planIsStale } from "../src/lib/orchestrator.js";
import { CONCEPTS, TARGETS } from "../src/lib/data.js";
import { compareClaims, extractClaimedSkills } from "../src/lib/resumeSkills.js";
import { anchorJudgeScore, applyHardCaps, applyInterviewAnswer, normalizeNumberWords, resolveInterviewConcept, scoreInterviewAnswer, selectInterviewQuestion, weakestConceptForTarget as interviewWeakest } from "../src/lib/interview.js";
import { DECISION_PRESETS, buildCohortDecisionQuestions, decisionsUrl, isDeciderModel, isReasoningModel, parseDecisionSummary, parseInterviewDecision, parseDecisionResume, parseJudgeJson, parseResumeJson } from "../src/lib/aiJudge.js";
import { DAY_SCENARIOS, ROLE_BLURBS, scoreDayTask } from "../src/lib/dayInLife.js";
import { buildYearGrid, CONCEPT_RESOURCES, isoDay, lastNDaysActivity, mergeSeededHistory, nextHourLabel, reminderSuggestion, todaysSuggestion } from "../src/lib/daily.js";
import { CERTS_BY_TARGET, certsForTarget, readinessForCert } from "../src/lib/certifications.js";
import { MILESTONES, evaluateMilestones, layoutMilestones } from "../src/lib/knowledgeGraph.js";
import { computeDeliveryMetrics, describeDelivery } from "../src/lib/voiceMetrics.js";
import { placementScenarios } from "../src/lib/careerPath.js";
import { proposeIntervention, simulateFollowUp, summariseFairnessSlices, supportNotes, supportSignal, weakestProfileConcepts } from "../src/lib/faculty.js";
import { REGIONS as JOB_REGIONS, SYNTHETIC_JOBS, fitForJob, inferJobSkills, jobDotPosition, projectGeo, regionForLocation } from "../src/lib/jobs.js";
import { INDIA_OUTLINE_PATH, INDIA_VIEWBOX, INDIA_ZONE_BBOX, INDIA_ZONE_PATHS } from "../src/lib/indiaZones.js";

let failures = 0;
const check = (name, cond) => {
  console.log(cond ? "PASS" : "FAIL", name);
  if (!cond) failures++;
};

const priya = structuredClone(PERSONAS[0]);
const arjun = structuredClone(PERSONAS[1]);

check("Priya sde index 45 (post-decay)", computeReadiness(priya, "sde").index === 45);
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

// Recency timestamp
const stamped = applyConceptResult(priya, "dsa", { scoreDelta: 4 });
check("lastAttempt stamped on apply", typeof getConcept(stamped, "dsa").lastAttempt === "number" && getConcept(stamped, "dsa").lastAttempt > 0);
const corruptTs = structuredClone(priya);
corruptTs.concepts.dsa.lastAttempt = "x";
check("corrupt lastAttempt -> null", getConcept(corruptTs, "dsa").lastAttempt === null);
check("seed concepts have null lastAttempt", getConcept(priya, "dsa").lastAttempt === null);

// Derivation helpers
check("deriveDocuments: Priya seed -> 70/0.7", (() => { const d = deriveDocumentsComponent(priya); return d.score === 70 && d.confidence === 0.7; })());
check("deriveDocuments: empty -> null", deriveDocumentsComponent({ documents: {} }).score === null);
check("deriveExperience: null counts -> null", deriveExperienceComponent({ experienceCounts: { internships: null, projects: null } }).score === null);
check("deriveExperience: 1 intern + 3 projects -> 71", deriveExperienceComponent({ experienceCounts: { internships: 1, projects: 3 } }).score === 71);
check("deriveExperience: explicit zeros -> 0/0.4", (() => { const e = deriveExperienceComponent({ experienceCounts: { internships: 0, projects: 0 } }); return e.score === 0 && e.confidence === 0.4; })());

// Admission-prior decay: early/low-evidence >> late/high-evidence weight
const early = structuredClone(priya); early.year = 1;
for (const c of Object.values(early.concepts)) c.attempts = 0;
const late = structuredClone(priya); late.year = 4;
for (const c of Object.values(late.concepts)) c.attempts += 200;
const wEarly = computeReadiness(early, "sde").components.find((c) => c.key === "admissionPrior").weight;
const wLate = computeReadiness(late, "sde").components.find((c) => c.key === "admissionPrior").weight;
check("admission weight decays (early > late)", wEarly > wLate * 5);

// Context is support-only: flipping it must not change the index
const ctxFlip = structuredClone(priya);
ctxFlip.context = { internetAccess: false, tuition: false, medium: "hindi", commuteMinutes: 120 };
check("context invariance (fairness)", computeReadiness(ctxFlip, "sde").index === computeReadiness(priya, "sde").index);

// sanitizeProfile: new schema fields
const dirty2 = sanitizeProfile({
  concepts: {}, components: {},
  priorPercent: "abc", studyHoursWeek: 99, onTimeRatio: 2,
  experienceCounts: { internships: "2", projects: -1 },
  context: { internetAccess: "yes", tuition: true, medium: "hindi", commuteMinutes: -5 },
  suggestions: [{ id: 5, type: 9, status: "bogus", confidence: 9 }, null, { status: "completed" }],
});
check("sanitize: priorPercent abc -> null", dirty2.priorPercent === null);
check("sanitize: studyHoursWeek clamped 60", dirty2.studyHoursWeek === 60);
check("sanitize: onTimeRatio clamped 1", dirty2.onTimeRatio === 1);
check("sanitize: context typed (bad -> null, commute -> 0)", dirty2.context.internetAccess === null && dirty2.context.tuition === true && dirty2.context.medium === "hindi" && dirty2.context.commuteMinutes === 0);
check("sanitize: suggestions filtered/defaulted", dirty2.suggestions.length === 2 && dirty2.suggestions[0].status === "suggested" && dirty2.suggestions[0].confidence === 1 && dirty2.suggestions[1].status === "completed");
check("sanitize: experienceCounts coerced", dirty2.experienceCounts.internships === 2 && dirty2.experienceCounts.projects === 0);

// Question banks: structure + coverage integrity
const countBy = (arr) => arr.reduce((m, q) => ((m[q.conceptId] = (m[q.conceptId] ?? 0) + 1), m), {});
const diagCounts = countBy(DIAGNOSTIC_BANK);
const intCounts = countBy(INTERVIEW_BANK);
check("diagnostic bank: 30 Qs, 3 per concept", DIAGNOSTIC_BANK.length === 30 && Object.values(diagCounts).every((n) => n === 3));
check("interview bank: 200 prompts, 20 per concept", INTERVIEW_BANK.length === 200 && Object.values(intCounts).every((n) => n === 20));
check("interview bank: every entry carries a source credit", INTERVIEW_BANK.every((e) => typeof e.source === "string" && e.source.length > 0));
check("diagnostic: 4 choices + valid answerIndex + explanation", DIAGNOSTIC_BANK.every((q) => q.choices.length === 4 && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < 4 && typeof q.explanation === "string" && q.explanation.length > 0));
check("banks: unique ids, interview keywords 4-7", (() => { const ids = [...DIAGNOSTIC_BANK, ...INTERVIEW_BANK].map((q) => q.id); return new Set(ids).size === ids.length && INTERVIEW_BANK.every((q) => q.keywords.length >= 4 && q.keywords.length <= 7 && q.keywords.every((k) => typeof k === "string" && k.length > 0)); })());

// Feature mappers (profile -> Model 1 / Model 2 payloads)
const m1 = buildModel1Features(priya);
check("Model1 features: Priya map", m1.prev_percent === 64 && m1.attendance === 58 && m1.study_hours_week === 5 && m1.quiz_avg === 51 && m1.on_time_ratio === 0.62 && m1.mastery_avg === 47 && m1.backlogs === 1);
const m1Defaults = buildModel1Features({ concepts: {} });
check("Model1 features: missing inputs -> cohort defaults", m1Defaults.prev_percent === 68 && m1Defaults.attendance === 75 && m1Defaults.study_hours_week === 6 && m1Defaults.on_time_ratio === 0.65 && m1Defaults.backlogs === 0);
check("UCI result cannot enter readiness", (() => {
  const before = computeReadiness(priya, TARGETS.sde).index;
  const withResearch = computeReadiness({ ...structuredClone(priya), uciResult: { dropout_probability: 0.9 } }, TARGETS.sde).index;
  return before === withResearch;
})());
check("streamForPlacement mappings", streamForPlacement({ stream: "BTech CSE" }) === "Computer Science" && streamForPlacement({ stream: "Information Technology" }) === "Information Technology" && streamForPlacement({ stream: "Electronics & Communication" }) === "Electronics And Communication" && streamForPlacement({ stream: "garbage" }) === null && streamForPlacement({ stream: "Unknown" }) === null);
check("placement features: Priya/Arjun are explicit", (() => { const a = buildPlacementFeatures(priya); const b = buildPlacementFeatures(arjun); return a.ok && b.ok && a.features.cgpa === 6.4 && a.features.internships === 0 && a.features.historyOfBacklogs === true && b.features.internships === 1 && b.features.historyOfBacklogs === false; })());
check("placement features: missing inputs stay missing", (() => {
  const p = { stream: "Unknown", cgpa: null, arrears: null, experienceCounts: { internships: null } };
  const built = buildPlacementFeatures(p);
  return !built.ok && built.features === null && built.missing.join(",").includes("CGPA") && built.missing.includes("stream") && built.missing.includes("internship count") && built.missing.includes("active backlog count");
})());

// Real-data mapper (UCI sem-1 schema, /predict-real)
const realPriya = buildRealModel1Features(priya);
check("real mapper: Priya payload", realPriya.admission_grade === 142 && realPriya.prev_qual_grade === 142 && realPriya.sem1_approved === 5 && realPriya.sem1_enrolled === 6 && Math.abs(realPriya.sem1_approved_ratio - 5 / 6) < 1e-9 && realPriya.sem1_grade === 12.8 && realPriya.sem1_evaluations === 78 && realPriya.sem1_without_evaluations === 1 && realPriya.age_at_enrollment === 19 && realPriya.tuition_up_to_date === true && realPriya.scholarship_holder === false);
const realArjun = buildRealModel1Features(arjun);
check("real mapper: Arjun payload", realArjun.admission_grade === 172 && realArjun.sem1_approved_ratio === 1 && realArjun.sem1_grade === 17.2 && realArjun.sem1_evaluations === 100 && realArjun.age_at_enrollment === 20);
check("real mapper: missing inputs return null, never fabricated", buildRealModel1Features({ ...structuredClone(priya), uciInputs: null }) === null);
check("real mapper: no CGPA conversion", buildRealModel1Features({
  ...structuredClone(priya),
  uciInputs: { ...priya.uciInputs, sem1Grade: null },
}) === null);
check("real mapper: out-of-range input returns null, not a clamp", buildRealModel1Features({
  ...structuredClone(priya),
  uciInputs: { ...priya.uciInputs, sem1Grade: 64 },
}) === null && buildRealModel1Features({
  ...structuredClone(priya),
  uciInputs: { ...priya.uciInputs, sem1Approved: 9 },
}) === null);
check("real mapper: unanswered boolean is missing, not false", buildRealModel1Features({
  ...structuredClone(priya),
  uciInputs: { ...priya.uciInputs, tuitionUpToDate: null },
}) === null && buildRealModel1Features({
  ...structuredClone(priya),
  uciInputs: { ...priya.uciInputs, scholarshipHolder: null },
}) === null);
const prov = buildRealModel1Provenance(priya);
check("real mapper provenance: collected grade and derived ratio labelled",
  prov.some((p) => p.field === "admission_grade" && p.kind === "collected") &&
  prov.some((p) => p.field === "sem1_grade" && p.kind === "collected") &&
  prov.some((p) => p.field === "sem1_approved_ratio" && p.kind === "derived") &&
  prov.every((p) => p.value !== undefined));

// Diagnostic session logic
const diagQs = selectDiagnosticQuestions(2);
check("diagnostic selection: 20 Qs, 2 per concept, deterministic firsts", diagQs.length === 20 && diagQs[0].id === "python-1" && diagQs[1].id === "python-2" && [...new Set(diagQs.map((q) => q.conceptId))].length === 10);
const allRight = Object.fromEntries(diagQs.map((q) => [q.id, q.answerIndex]));
const scored = scoreDiagnostic(diagQs, allRight);
check("diagnostic scoring: all correct -> 100%", scored.percent === 100 && scored.correct === 20 && scored.perConcept.dsa.correct === 2);
const appliedRight = applyDiagnostic(structuredClone(priya), diagQs, allRight);
check("applyDiagnostic: DSA 38+20 -> 58, admissionPrior 100/.75", getConcept(appliedRight, "dsa").mastery === 58 && appliedRight.components.admissionPrior.score === 100 && appliedRight.components.admissionPrior.confidence === 0.75);
const allWrong = Object.fromEntries(diagQs.map((q) => [q.id, (q.answerIndex + 1) % 4]));
const appliedWrong = applyDiagnostic(structuredClone(priya), diagQs, allWrong);
check("applyDiagnostic: all wrong -> DSA 38-8=30, admissionPrior 0", getConcept(appliedWrong, "dsa").mastery === 30 && appliedWrong.components.admissionPrior.score === 0);

// Practice logic (Academics)
const dsaQs = practiceQuestionsFor("dsa");
check("practiceQuestionsFor: 3 DSA questions", dsaQs.length === 3 && dsaQs.every((q) => q.conceptId === "dsa"));
const practiceRight = applyPractice(structuredClone(priya), dsaQs, Object.fromEntries(dsaQs.map((q) => [q.id, q.answerIndex])));
check("applyPractice: all correct DSA +18 -> 56, source quiz", getConcept(practiceRight, "dsa").mastery === 56 && getConcept(practiceRight, "dsa").source === "quiz");
check("weakestConceptForTarget: Priya/SDE -> dsa", weakestConceptForTarget(priya, TARGETS.sde) === "dsa");

// Resume claimed-vs-validated logic
const claimed = extractClaimedSkills("Built REST APIs with Python and React. Used SQL databases and machine learning with scikit-learn. Skilled in algorithms and data structures.");
check("extractClaimedSkills: finds python/backend/react/sql/ml/dsa", ["python", "backend-apis", "web-react", "sql", "ml-basics", "dsa"].every((id) => claimed[id]?.length > 0));
check("extractClaimedSkills: empty text -> {}", Object.keys(extractClaimedSkills("")).length === 0);
const comparison = compareClaims(priya, claimed);
const rowOf = (id) => comparison.rows.find((r) => r.conceptId === id);
check("compareClaims: Python backed (68), DSA unproven (38), ML unproven (18)", rowOf("python").status === "backed" && rowOf("dsa").status === "unproven" && rowOf("ml-basics").status === "unproven");
check("compareClaims: unclaimed concept -> not-claimed", rowOf("os").status === "not-claimed");
check("compareClaims: validated component derived (score 47, conf 1)", comparison.validatedComponent.score === 47 && comparison.validatedComponent.confidence === 1);

// Interview logic
check("interviewWeakest: Priya/SDE -> dsa", interviewWeakest(priya, TARGETS.sde) === "dsa");
check("selectInterviewQuestion: first unasked, cycles when exhausted", selectInterviewQuestion("dsa", []).id === "dsa-i1" && selectInterviewQuestion("dsa", ["dsa-i1"]).id === "dsa-i2");
const ivQ = selectInterviewQuestion("dsa", []);
const ivScore = scoreInterviewAnswer("An array uses contiguous memory and index access is constant, but insertion needs shifting because elements sit next to each other in memory.", ivQ, { mode: "typed" });
check("scoreInterviewAnswer: coverage counted from rubric keywords", ivQ.keywords.some((k) => ivScore.matched.includes(k)) && ivScore.coveragePct > 0 && ivScore.wpm === null);
const ivApplied = applyInterviewAnswer(structuredClone(priya), { ...ivQ, keywords: ["array", "linked list", "index", "contiguous", "pointer", "complexity"] }, { score: 80 });
check("applyInterviewAnswer: strong answer DSA +6, comm +4, component set", getConcept(ivApplied, "dsa").mastery === 44 && getConcept(ivApplied, "communication").mastery === 56 && ivApplied.components.interview.score === 80);

// Voice delivery metrics (pure frame math)
const steadyFrames = Array.from({ length: 100 }, (_, i) => ({ rms: 0.12, pitch: i % 2 ? 205 : 195 }));
const steady = computeDeliveryMetrics(steadyFrames);
check("voice: steady frames -> silence 0, pitch ~200", steady.silenceRatio === 0 && steady.pitchMean === 200);
const expressiveFrames = Array.from({ length: 100 }, (_, i) =>
  i % 5 === 4 ? { rms: 0, pitch: null } : { rms: 0.08 + ((i * 37) % 10) / 50, pitch: 150 + ((i * 53) % 120) });
const expressive = computeDeliveryMetrics(expressiveFrames);
check("voice: expressive + natural pauses scores higher than monotone", expressive.silenceRatio === 0.2 && expressive.longestPauseSec === 0.1 && expressive.deliveryScore > steady.deliveryScore);
check("voice: empty frames -> null delivery", computeDeliveryMetrics([]).deliveryScore === null);
check("describeDelivery: monotone+long pause named plainly", /monotone/.test(describeDelivery({ deliveryScore: 40, longestPauseSec: 3.5, pitchVariability: 0.03, silenceRatio: 0.1, loudnessCv: 0.5 })?.summary ?? ""));

// Canonical plan storage and selection
const pythonNow = getConcept(priya, "python").mastery;
const storedPlan = sanitizePlan({
  steps: [{
    conceptId: "python", label: "Python", mastery: pythonNow, goal: 85, gap: 85 - pythonNow,
    status: "gap", requirement: "required", weeks: 5, action: "Practise Python.",
    tab: "academics", objective: "Raise Python.", sources: [],
  }],
  goals: { python: 85 },
  total_weeks: 5,
  hours_per_week: 6,
  estimate_note: "rough",
  replan_note: "rerun",
});
const planRun = {
  id: "run-plan",
  target: "sde",
  concepts: { python: pythonNow },
  plan: storedPlan,
};
const profileWithPlan = { ...structuredClone(priya), orchestratorRuns: [planRun] };
check("sanitizePlan: bounds values, drops unsafe URL, rebuilds deep link", (() => {
  const dirty = sanitizePlan({
    steps: [{
      conceptId: "python", label: "P", mastery: 999, goal: -5, weeks: 999, tab: "evil",
      sources: [{ url: "javascript:alert(1)" }, { url: "https://ok.example/x", title: "ok" }],
    }],
    goals: { python: 85, "bad id": 50 },
    hours_per_week: 999,
  });
  return dirty.steps[0].mastery === 100 && dirty.steps[0].goal === 0
    && dirty.steps[0].weeks === 104 && dirty.steps[0].tab === "academics"
    && dirty.steps[0].deepLink === "academics?concept=python"
    && dirty.steps[0].sources.length === 1
    && dirty.total_weeks === 104
    && dirty.hours_per_week === 40
    && Object.keys(dirty.goals).join(",") === "python";
})());
check("latestPlanFor: returns the newest plan for the target", (() => {
  const found = latestPlanFor(profileWithPlan, "sde");
  return found?.plan.steps.length === 1 && found.run.id === "run-plan" && found.stale === false;
})());
check("latestPlanFor: no plan for another target", latestPlanFor(profileWithPlan, "data-analyst") === null);
check("latestPlanFor: without a target returns the newest plan anywhere", latestPlanFor(profileWithPlan)?.run.id === "run-plan");
check("planIsStale: only concepts covered by the plan matter", (() => {
  const moved = structuredClone(profileWithPlan);
  moved.concepts.dsa = { ...getConcept(moved, "dsa"), mastery: Math.min(100, getConcept(moved, "dsa").mastery + 10) };
  const unrelated = planIsStale(moved.orchestratorRuns[0], moved);
  moved.concepts.python = { ...getConcept(moved, "python"), mastery: pythonNow + 10 };
  return unrelated === false && planIsStale(moved.orchestratorRuns[0], moved) === true;
})());
check("placementScenarios: Priya gets internship+arrears+cgpa what-ifs", (() => { const s = placementScenarios(priya); return s.ok && s.base.internships === 0 && s.scenarios.map((x) => x.id).join(",") === "internship,clear-arrears,cgpa" && s.scenarios[2].changes.cgpa === 6.9; })());
check("placementScenarios: Arjun skips arrears scenario", placementScenarios(arjun).ok && placementScenarios(arjun).scenarios.map((x) => x.id).join(",") === "internship,cgpa");
check("placementScenarios: no scenarios or call when inputs are missing", (() => {
  const s = placementScenarios({ cgpa: null, stream: "Unknown", arrears: null, experienceCounts: {} });
  return !s.ok && s.base === null && s.scenarios.length === 0 && s.missing.length >= 3;
})());

// Faculty logic
const fairness = summariseFairnessSlices([
  { key: "Gender=0", kind: "gender", code: "0", n: 438, dropout_rate: 0.297, auc: 0.919, recall: 0.792 },
  { key: "Gender=1", kind: "gender", code: "1", n: 288, dropout_rate: 0.535, auc: 0.912, recall: 0.792 },
  { key: "Course=171", kind: "course", code: "171", n: 42, dropout_rate: 0.357, auc: 0.756, recall: 0.867 },
  { key: "Course=8014", kind: "course", code: "8014", n: 33, dropout_rate: 0.333, auc: 0.955, recall: 1.0 },
]);
check("fairness: gender pair labelled + gap ~0 pts", fairness.gender.length === 2 && fairness.gender[0].label === "Gender = 0" && fairness.genderRecallGapPts !== null && fairness.genderRecallGapPts < 1 && fairness.gender[0].recallPct === 79);
check("fairness: course ranges summarised", fairness.courseCount === 2 && Math.abs(fairness.courseRecall.min - 0.867) < 1e-9 && fairness.courseRecall.max === 1);
check("weakestProfileConcepts: Priya -> ML, SQL, DSA", weakestProfileConcepts(priya).map((c) => c.conceptId).join(",") === "ml-basics,sql,dsa");
check("supportNotes: Priya attendance+arrears flagged", supportNotes(priya).length === 2 && supportNotes(arjun).length === 0);

// Faculty intervention simulator
const priyaSignal = supportSignal(priya);
check("supportSignal: Priya raises high with named measures",
  priyaSignal.level === "high" && priyaSignal.reasons.some((r) => r.measure === "Attendance" && r.value === "58%"));
const priyaProposal = proposeIntervention(priya);
check("intervention proposal names an action and a measure",
  priyaProposal.label === "Attendance recovery plan" && priyaProposal.measure === "attendance" && priyaProposal.change === 15);
const followUp = simulateFollowUp(priya, priyaProposal);
check("simulated follow-up improves the signal without mutating the demo record",
  priya.attendance === 58 && followUp.profile.attendance === 73 &&
  followUp.signal.level !== "high" && followUp.profile !== priya);
check("a clean synthetic profile gets no proposal",
  proposeIntervention({ attendance: 90, cgpa: 8, arrears: 0, studyHoursWeek: 10 }) === null);


// Jobs explorer logic
check("regionForLocation: cities map to zones, APAC -> remote", regionForLocation("Gurugram, Haryana") === "north" && regionForLocation("Pune, Maharashtra") === "deccan" && regionForLocation("APAC") === "remote" && regionForLocation("Kolkata, West Bengal") === "east");
check("inferJobSkills: React role -> web-react", inferJobSkills({ title: "React Developer", tags: [], excerpt: "" }).includes("web-react"));
check("fitForJob: Priya python-only job fits high (68/70 mastery)", fitForJob(priya, { skills: ["python"] }) === 97 && fitForJob(priya, { skills: ["ml-basics"] }) === 26);
check("synthetic jobs: 15-30 per province, all labelled with coords", (() => { const counts = {}; for (const j of SYNTHETIC_JOBS) counts[j.regionId] = (counts[j.regionId] ?? 0) + 1; const provinces = JOB_REGIONS.filter((r) => r.id !== "remote").map((r) => r.id); return provinces.every((id) => counts[id] >= 15 && counts[id] <= 30) && SYNTHETIC_JOBS.every((j) => j.synthetic === true && j.source === "Synthetic demo listing" && j.x > 0 && j.x < 1000 && j.y > 0 && j.y < INDIA_VIEWBOX.h); })());
check("jobDotPosition: deterministic + inside map bounds", (() => { const job = { id: "test-1", regionId: "south" }; const a = jobDotPosition(job); const b = jobDotPosition(job); return a.x === b.x && a.y === b.y && a.x >= 60 && a.x <= 960 && a.y >= 30 && a.y <= 890; })());
check("projectGeo: Delhi west of Kolkata west of Guwahati; Bengaluru south of Delhi", (() => { const d = projectGeo(77.21, 28.61); const k = projectGeo(88.36, 22.57); const g = projectGeo(91.74, 26.14); const b = projectGeo(77.59, 12.97); return d.x < k.x && k.x < g.x && b.y > d.y; })());

check("indiaZones: outline + 10 zone paths/bboxes present, sane viewBox", INDIA_OUTLINE_PATH.length > 10000 && INDIA_VIEWBOX.w === 1000 && INDIA_VIEWBOX.h > 850 && INDIA_VIEWBOX.h < 1000 && Object.keys(INDIA_ZONE_PATHS).length === 10 && Object.values(INDIA_ZONE_PATHS).every((p) => p.startsWith("M") && p.endsWith("Z")) && Object.keys(INDIA_ZONE_BBOX).length === 10 && Object.values(INDIA_ZONE_BBOX).every((b) => b.maxX > b.minX && b.maxY > b.minY && b.minX >= 0 && b.maxX <= 1000));

// Topic-relevance gate + long-silence accuracy
const mlQ = selectInterviewQuestion("ml-basics", []);
const onTopic = scoreInterviewAnswer("Overfitting happens when a model memorises the training data instead of learning patterns. Regularisation, validation sets and simpler features help generalisation and accuracy.", mlQ, { mode: "typed" });
check("topic gate: genuine ML answer passes with full score", onTopic.offTopic === false && onTopic.topicHits >= 4 && onTopic.score >= 60);
const offTopicAns = scoreInterviewAnswer("Our cricket team does training every evening and the coach studies match data to build a model of the opposition, like basically every day.", mlQ, { mode: "typed" });
check("topic gate: off-topic answer (cricket) capped at 24 despite keyword hits", offTopicAns.offTopic === true && offTopicAns.score <= 24 && offTopicAns.matched.length > 0);
const stuffAns = scoreInterviewAnswer(mlQ.keywords.join(" "), mlQ, { mode: "typed" });
check("adversarial: keyword stuffing is flagged as too short and capped", stuffAns.tooShort === true && stuffAns.score <= 30);
const terseAns = scoreInterviewAnswer("It memorises data.", mlQ, { mode: "typed" });
check("adversarial: a three-word answer is capped, not rewarded", terseAns.tooShort === true && terseAns.score <= 15);
const contradictionQ = { conceptId: "ml-basics", keywords: ["overfitting", "validation"], prompt: "x" };
const contraAns = scoreInterviewAnswer(
  "Overfitting is a real risk for a model and also not overfitting at all, so use a dataset and validation to check accuracy every time.",
  contradictionQ,
  { mode: "typed" }
);
check("adversarial: a self-contradicting answer is capped", contraAns.contradictory === true && contraAns.score <= 30);
check("AI judge score is anchored to the checklist ceiling", (() => {
  const base = scoreInterviewAnswer(
    "Overfitting happens when a model memorises the training data instead of learning patterns. Regularisation, validation sets and simpler features help generalisation and accuracy.",
    mlQ,
    { mode: "typed" }
  );
  return anchorJudgeScore(base, 100) <= base.score + 20
    && anchorJudgeScore({ score: 20, offTopic: true }, 100) === 20
    && anchorJudgeScore({ score: 90 }, 40) === 40
    && anchorJudgeScore({ score: 70 }, Number.NaN) === 70;
})());
check("hard caps run after every blend", (() => {
  return applyHardCaps({ score: 20, offTopic: true }, 100) === 24
    && applyHardCaps({ score: 20, tooShort: true, wordCount: 6 }, 100) === 25
    && applyHardCaps({ score: 50, contradictory: true }, 100) === 30
    && applyHardCaps({ score: 60 }, 72) === 72;
})());
check("interview routing keeps an exact known concept", (() => {
  return resolveInterviewConcept("communication", "python") === "communication"
    && resolveInterviewConcept("not-a-concept", "python") === "python";
})());
const framesWith = (silentFrames) => [
  ...Array.from({ length: 50 }, (_, i) => ({ rms: 0.12, pitch: 180 + (i % 5) * 10 })),
  ...Array.from({ length: silentFrames }, () => ({ rms: 0, pitch: null })),
  ...Array.from({ length: 50 }, (_, i) => ({ rms: 0.12, pitch: 180 + (i % 5) * 10 })),
];
check("voice: 6s continuous silence measured as longest pause 6s", computeDeliveryMetrics(framesWith(60)).longestPauseSec === 6);
check("voice: 3s pause is NOT flagged as a long pause; 6s is", !/long pause/.test(describeDelivery({ deliveryScore: 80, longestPauseSec: 3, pitchVariability: 0.15, silenceRatio: 0.15, loudnessCv: 0.4 })?.summary ?? "x") && /long pause of about 6 seconds/.test(describeDelivery({ deliveryScore: 60, longestPauseSec: 6, pitchVariability: 0.15, silenceRatio: 0.3, loudnessCv: 0.4 })?.summary ?? ""));

// Number words + BYOK judge parsing
check("normalizeNumberWords: eight hundred and eighty -> 880", normalizeNumberWords("eight hundred and eighty").includes("880"));
check("normalizeNumberWords: three point five -> 3.5, two thousand twenty four -> 2024", normalizeNumberWords("three point five").includes("3.5") && normalizeNumberWords("two thousand and twenty four").includes("2024"));
check("scoreInterviewAnswer: spoken 880 matches digit keyword 880", (() => { const s = scoreInterviewAnswer("The total is eight hundred and eighty rupees after the discount.", { conceptId: "aptitude", keywords: ["880", "discount"], prompt: "x" }, { mode: "typed" }); return s.matched.includes("880"); })());
check("scoreInterviewAnswer: generalization spelling matches generalisation keyword", (() => { const s = scoreInterviewAnswer("Good generalization needs regularization and validation data.", { conceptId: "ml-basics", keywords: ["generalisation", "regularisation"], prompt: "x" }, { mode: "typed" }); return s.matched.includes("generalisation") && s.matched.includes("regularisation"); })());
check("parseJudgeJson: clean JSON verdict", (() => { const v = parseJudgeJson('{"score": 82, "covered": ["overfitting"], "missing": ["regularisation"], "feedback": "Solid start.", "relevant": true}'); return v?.score === 82 && v.covered[0] === "overfitting" && v.relevant === true; })());
check("parseJudgeJson: fenced/messy reply still parses, score clamped", (() => { const v = parseJudgeJson("Here you go:\n```json\n{\"score\": 140, \"covered\": [], \"missing\": [\"x\"], \"feedback\": \"ok\"}\n```"); return v?.score === 100 && v.relevant === true; })());
check("parseJudgeJson: garbage -> null", parseJudgeJson("no json here") === null && parseJudgeJson("") === null);

check("decision presets: decider-flash first, all OpenRouter-based", DECISION_PRESETS.length >= 3 && DECISION_PRESETS[0].model === "perplexity/pplx-decider-flash-v1.3:free" && DECISION_PRESETS.every((p) => p.baseUrl.startsWith("https://openrouter.ai/") && p.model.length > 3));
check("isReasoningModel: sonar-reasoning + decider + nemotron detected, mini not", isReasoningModel("perplexity/sonar-reasoning-pro") && isReasoningModel("perplexity/pplx-decider-v1.3:free") && isReasoningModel("nvidia/nemotron-3-nano") && !isReasoningModel("openai/gpt-4o-mini"));
check("parseResumeJson: valid claims kept, unknown concept dropped, dupes merged", (() => { const v = parseResumeJson('{"skills":[{"conceptId":"python","term":"pandas","evidence":"dashboards"},{"conceptId":"python","term":"pandas","evidence":"again"},{"conceptId":"cooking","term":"knife","evidence":"x"}],"summary":"Data-heavy resume."}'); return v?.claims.python.length === 1 && v.claims.python[0] === "pandas" && !("cooking" in v.claims) && v.summary.includes("Data-heavy"); })());
check("parseResumeJson: garbage -> null", parseResumeJson("not json") === null);

check("isDeciderModel: pplx-decider variants + jev detected, chat models not", isDeciderModel("perplexity/pplx-decider-flash-v1.3:free") && isDeciderModel("perplexity/pplx-decider-v1.3:free") && isDeciderModel("typesafe/jev-1.14") && !isDeciderModel("perplexity/sonar-reasoning-pro") && !isDeciderModel("openai/gpt-4o-mini"));
check("decisionsUrl: openrouter v1 base -> alpha decisions endpoint", decisionsUrl("https://openrouter.ai/api/v1") === "https://openrouter.ai/api/alpha/decisions" && decisionsUrl("https://openrouter.ai/api/v1/") === "https://openrouter.ai/api/alpha/decisions");
check("decision summary: scores rank the lead need, text stays grounded in the aggregates", (() => {
  const cohort = {
    n_students: 3000,
    at_risk_rate: 0.28,
    support_shares: [
      { factor: "attendance", label: "Attendance below 75%", share: 0.52, count: 1560 },
      { factor: "backlogs", label: "Has at least 1 backlog", share: 0.51, count: 1517 },
      { factor: "quiz_avg", label: "Quiz average below 50", share: 0.16, count: 475 },
    ],
  };
  const questions = buildCohortDecisionQuestions(cohort);
  const text = parseDecisionSummary(
    {
      focus_attendance: { type: "score", score: 4 },
      focus_backlogs: { type: "score", score: 3 },
      focus_quiz_avg: { type: "score", score: 1 },
    },
    cohort,
    { slices: [{ kind: "gender", recall: 0.79 }, { kind: "gender", recall: 0.79 }] }
  );
  return Object.keys(questions).length === 3
    && /3,000/.test(text)
    && /28%/.test(text)
    && /attendance below 75%/i.test(text)
    && /recall is even/i.test(text);
})());
check("decision summary: no usable scores returns null", parseDecisionSummary({ focus_attendance: { type: "refusal" } }, { support_shares: [{ factor: "attendance", label: "Attendance", share: 0.5 }] }) === null);
check("parseInterviewDecision: score 3.2/4 -> 80, relevant kept", (() => { const v = parseInterviewDecision({ on_topic: { type: "noul", noul: 0.9 }, quality: { type: "score", score: 3.2 } }); return v?.score === 80 && v.relevant === true; })());
check("parseInterviewDecision: off-topic noul caps score at 24; refusal -> null", (() => { const v = parseInterviewDecision({ on_topic: { type: "noul", noul: 0.1 }, quality: { type: "score", score: 3.5 } }); const r = parseInterviewDecision({ on_topic: { type: "refusal" }, quality: { type: "score", score: 2 } }); return v?.score === 24 && v.relevant === false && r === null; })());
check("parseDecisionResume: noul>=0.5 claims only valid concepts", (() => { const v = parseDecisionResume({ claim_python: { type: "noul", noul: 0.95 }, claim_sql: { type: "noul", noul: 0.2 }, claim_dsa: { type: "refusal" } }); return v?.claims.python?.[0] === "Python" && !("sql" in v.claims) && !("dsa" in v.claims); })());

// Day in the life scenarios
check("dayInLife: 4 targets x 3 days, each with routine+tough+unique tasks", Object.keys(DAY_SCENARIOS).length === 4 && Object.values(DAY_SCENARIOS).every((days) => days.length === 3 && days.every((d) => d.tasks.length === 3 && d.tasks.map((t) => t.kind).join(",") === "routine,tough,unique")) && Object.keys(ROLE_BLURBS).length === 4);
check("scoreDayTask: keyword coverage scored", (() => { const s = scoreDayTask("I will reproduce the error, check the logs, fix it and add a test for the edge case.", DAY_SCENARIOS.sde[0].tasks[0]); return s.score >= 80 && s.matched.includes("reproduce"); })());

// Daily learning loop
check("activity: applyConceptResult appends a dated session", (() => { const before = (priya.activityLog ?? []).length; const after = applyConceptResult(structuredClone(priya), "dsa", { scoreDelta: 2, source: "quiz" }); return after.activityLog.length === before + 1 && after.activityLog.at(-1).date === isoDay(new Date()) && after.activityLog.at(-1).conceptId === "dsa"; })());
check("activity: sanitize keeps valid entries, drops malformed", (() => { const s = sanitizeProfile({ concepts: {}, components: {}, activityLog: [{ date: "2026-12-01", conceptId: "dsa", source: "quiz" }, { date: "nope", conceptId: "dsa" }, { conceptId: "sql" }, null] }); return s.activityLog.length === 1 && s.activityLog[0].date === "2026-12-01"; })());
check("lastNDaysActivity: 30 points, today last, counts aggregated", (() => { const t = new Date(2026, 11, 13); const p = { activityLog: [{ date: "2026-12-13", conceptId: "dsa" }, { date: "2026-12-13", conceptId: "sql" }, { date: "2026-12-01", conceptId: "dsa" }] }; const s = lastNDaysActivity(p, 30, t); return s.length === 30 && s.at(-1).count === 2 && s.at(-1).isToday && s[0].count === 0; })());
check("todaysSuggestion: Priya/SDE -> dsa; nextHourLabel rolls over midnight", todaysSuggestion(priya, TARGETS.sde).conceptId === "dsa" && nextHourLabel(new Date(2026, 11, 13, 23, 30)) === "00:00" && nextHourLabel(new Date(2026, 11, 13, 13, 5)) === "14:00");
check("resources: every concept has 2-3 https links", CONCEPTS.every((c) => (CONCEPT_RESOURCES[c.id] ?? []).length >= 2 && CONCEPT_RESOURCES[c.id].every((r) => r.url.startsWith("https://"))));

// Certifications data
check("certs: every target has 4+ certs, sorted cheapest-first, all with listings", Object.keys(CERTS_BY_TARGET).length === 4 && Object.values(CERTS_BY_TARGET).every((list) => list.length >= 4 && list.every((c) => c.listings.length >= 1 && c.listings.every((l) => l.url.startsWith("https://")) && c.caveat.length > 20)) && certsForTarget("sde").every((c, i, a) => i === 0 || a[i - 1].priceUSD <= c.priceUSD));
check("readinessForCert: Priya fcc-js readiness from python+dsa mean", readinessForCert(priya, CERTS_BY_TARGET.sde[0]) === Math.round((68 + 38) / 2));

// Knowledge graph integrity + evaluation
check("milestones: unique ids, single parent each, all parents resolve to root", (() => { const ids = new Set(MILESTONES.map((m) => m.id)); return ids.size === MILESTONES.length && MILESTONES.every((m) => m.parent === null || ids.has(m.parent)) && MILESTONES.filter((m) => m.parent === null).length === 1; })());
check("evaluateMilestones: Arjun python+dsa done, Priya python not done (68<70)", (() => { const a = evaluateMilestones(arjun).find((m) => m.id === "dsa-core"); const p = evaluateMilestones(priya).find((m) => m.id === "python-basics"); return a.status === "done" && p.status !== "done"; })());
check("evaluateMilestones: earned cert lights cert node + first-cert head", (() => { const before = evaluateMilestones(arjun).find((m) => m.id === "cloud-cert"); const after = evaluateMilestones(arjun, new Set(), new Set(["aws-cp"])); return before.status !== "done" && after.find((m) => m.id === "cloud-cert").status === "done" && after.find((m) => m.id === "certs-head").status === "done"; })());
check("evaluateMilestones: testWins light the test-scoring branch", (() => { const p = { ...structuredClone(priya), testWins: [{ date: "2026-12-13", source: "practice" }] }; const ev = evaluateMilestones(p); return ev.find((m) => m.id === "test-head").status === "done" && ev.find((m) => m.id === "test-practice").status === "done" && ev.find((m) => m.id === "test-interview").status !== "done"; })());

check("layoutMilestones: tidy tree (root top, depths descend), in-bounds, 0 edge crossings", (() => {
  const { w, h, positions: pos } = layoutMilestones();
  const ids = Object.keys(pos);
  const orient = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const edges = MILESTONES.filter((m) => m.parent).map((m) => [m.parent, m.id]);
  let crossings = 0;
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const [a, b] = edges[i]; const [c, d] = edges[j];
    if (a === c || a === d || b === c || b === d) continue; // shared endpoint
    const p1 = pos[a], p2 = pos[b], p3 = pos[c], p4 = pos[d];
    const o1 = orient(p1, p2, p3); const o2 = orient(p1, p2, p4);
    const o3 = orient(p3, p4, p1); const o4 = orient(p3, p4, p2);
    if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) crossings++;
  }
  return ids.length === MILESTONES.length && pos.root.depth === 0 && pos["python-basics"].depth === 1 && pos["python-basics"].y > pos.root.y && pos["dsa-core"].y > pos["python-basics"].y && ids.every((id) => pos[id].x >= 40 && pos[id].x <= w - 40 && pos[id].y >= 40 && pos[id].y <= h - 40) && crossings === 0;
})());

check("reminderSuggestion: second-weakest differs from today's suggestion (Priya/SDE ml)", reminderSuggestion(priya, TARGETS.sde).conceptId === "ml-basics" && reminderSuggestion(priya, TARGETS.sde).conceptId !== todaysSuggestion(priya, TARGETS.sde).conceptId);

check("seeded personas carry a year of activity history", PERSONAS.every((p) => (p.activityLog ?? []).length >= 250) && lastNDaysActivity(PERSONAS[0], 364).length === 364);

check("buildYearGrid: exact 53x7 rectangle, exactly one today cell", (() => { const t = new Date(2026, 11, 13); const g = buildYearGrid({ activityLog: [{ date: "2026-12-13", conceptId: "dsa" }] }, t); const flat = g.weeks.flat(); return g.weeks.length === 53 && g.weeks.every((w) => w.length === 7) && flat.length === 371 && flat.filter((d) => d.isToday).length === 1 && flat.find((d) => d.isToday).count === 1 && new Date(`${g.weeks[0][0].date}T12:00:00`).getDay() === 0; })());

check("seeded activity: irregular (many active days, no exact period-7 tiling)", (() => { const a = PERSONAS[0].activityLog; const counts = lastNDaysActivity(PERSONAS[0], 371); const active = counts.filter((d) => d.count > 0).length; const weekPattern = counts.slice(0, 14).map((d) => d.count).join(","); const weekPattern2 = counts.slice(7, 21).map((d) => d.count).join(","); return a.length >= 300 && active >= 120 && weekPattern !== weekPattern2; })());
check("mergeSeededHistory: per-key max of seed and stored counts", (() => { const merged = mergeSeededHistory({ activityLog: [{ date: "2026-12-13", conceptId: "dsa", source: "practice" }, { date: "2026-12-13", conceptId: "dsa", source: "practice" }, { date: "2026-12-13", conceptId: "dsa", source: "practice" }] }, [{ date: "2026-12-13", conceptId: "dsa", source: "practice" }, { date: "2026-12-12", conceptId: "sql", source: "quiz" }]); const on13 = merged.filter((e) => e.date === "2026-12-13").length; const on12 = merged.filter((e) => e.date === "2026-12-12").length; return on13 === 3 && on12 === 1; })());

check("recordTestWin: appends dated win, sanitize drops malformed", (() => { const next = recordTestWin(structuredClone(priya), "interview"); const s = sanitizeProfile({ concepts: {}, components: {}, testWins: [{ date: "2026-12-13", source: "practice" }, { date: "bad", source: "x" }, { date: "2026-12-13" }] }); return next.testWins.at(-1).source === "interview" && next.testWins.at(-1).date === isoDay(new Date()) && s.testWins.length === 1; })());

// Evidence ledger
const base = structuredClone(priya);
delete base.evidence;
const withPractice = applyConceptResult(base, "python", { scoreDelta: 4, source: "academics", excerpt: "Practice set 3/4" });
const practiceEvidence = evidenceFor(withPractice, "python");
check("practice appends platform evidence", practiceEvidence.length === 1 && practiceEvidence[0].type === "platform_assessed" && practiceEvidence[0].score === 72);
check("practice keeps original profile untouched", !Array.isArray(base.evidence) || base.evidence.length === 0);

const claim = addEvidence(withPractice, { conceptId: "python", type: "resume_claim", source: "Resume", excerpt: "Python, pandas", score: null, confidence: 0.9 });
const claimRows = evidenceFor(claim, "python");
check("resume claim logged but mastery unchanged", claimRows.length === 2 && getConcept(claim, "python").mastery === 72);
check("claim cannot inflate confidence above practice", getConcept(claim, "python").confidence <= 1);
const duplicateClaim = addEvidence(claim, { conceptId: "python", type: "resume_claim", source: "Resume", excerpt: "Python, pandas", score: null, confidence: 0.9 });
check("duplicate claim ignored", evidenceFor(duplicateClaim, "python").length === 2);

const blank = { ...structuredClone(base), evidence: [], concepts: { ...base.concepts, sql: { mastery: 35, attempts: 0, confidence: 0, trend: 0, source: "none", lastAttempt: null } } };
const claimOnBlank = addEvidence(blank, { conceptId: "sql", type: "resume_claim", source: "Resume", excerpt: "SQL project", score: null, confidence: 0.9 });
check("claim adds no mastery or confidence on a blank skill", getConcept(claimOnBlank, "sql").mastery === 35 && getConcept(claimOnBlank, "sql").confidence === 0);
const credential = addEvidence(blank, { conceptId: "sql", type: "credential_verified", source: "Certificate", excerpt: "SQL certificate", score: null, confidence: 0.9 });
check("credential raises confidence only", getConcept(credential, "sql").mastery === 35 && getConcept(credential, "sql").confidence === 0.9 && evidenceFor(credential, "sql")[0].type === "credential_verified");

const claimId = claimRows[0].id; // newest first
const edited = updateEvidence(claim, claimId, { excerpt: "Python and pandas, edited", source: "Resume v2" });
check("evidence edit changes the note only", evidenceFor(edited, "python")[0].excerpt === "Python and pandas, edited" && getConcept(edited, "python").mastery === 72);
const removed = removeEvidence(edited, claimId);
check("evidence remove keeps mastery and other records", evidenceFor(removed, "python").length === 1 && getConcept(removed, "python").mastery === 72);
check("evidence edit cannot change type or score", (() => {
  const bad = updateEvidence(claim, claimId, { type: "platform_assessed", score: 99 });
  const row = evidenceFor(bad, "python")[0];
  return row.type === "resume_claim" && row.score === null;
})());

const badEvidence = sanitizeProfile({
  ...structuredClone(priya),
  evidence: [
    { conceptId: "python", type: "made_up", source: 42, excerpt: 9, score: 900, confidence: 3 },
    { conceptId: "", type: "resume_claim" },
    { conceptId: "sql", type: "credential_verified", source: "Certificate", score: 70, confidence: 0.8 },
  ],
  orchestratorRuns: Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, score: 30 + i, concepts: { python: 50 } })),
});
check("invalid evidence type coerced, invalid rows dropped", badEvidence.evidence.length === 2 && badEvidence.evidence[0].type === "self_reported" && badEvidence.evidence[1].score === 70);
check("employer requirement never enters the student ledger", (() => {
  const rejected = addEvidence(blank, { conceptId: "sql", type: "employer_requirement", source: "Listing", excerpt: "SQL required" });
  const imported = sanitizeProfile({
    ...structuredClone(priya),
    evidence: [{ conceptId: "sql", type: "employer_requirement", source: "Listing", excerpt: "SQL required" }],
  });
  return rejected === blank && imported.evidence.length === 0;
})());

// P1.2 feedback loop: one completed activity creates platform evidence and a
// later comparison sees both the mastery change and the new record.
const loopBase = {
  ...structuredClone(blank),
  concepts: { ...blank.concepts, sql: { mastery: 30, attempts: 1, confidence: 0.4, trend: 0, source: "quiz", lastAttempt: null } },
  evidence: [],
};
const loopQuestion = practiceQuestionsFor("sql")[0];
const loopAfter = applyPractice(loopBase, [loopQuestion], { [loopQuestion.id]: loopQuestion.answerIndex });
const loopEvidence = evidenceFor(loopAfter, "sql");
check("one completed activity writes platform evidence with a score",
  loopEvidence.length === 1 && loopEvidence[0].type === "platform_assessed" &&
  loopEvidence[0].score === getConcept(loopAfter, "sql").mastery);
check("the activity changes mastery for the next run", getConcept(loopAfter, "sql").mastery === 36);
const loopPrior = {
  concepts: Object.fromEntries(CONCEPTS.map((c) => [c.id, getConcept(loopBase, c.id).mastery])),
  confidence: Object.fromEntries(CONCEPTS.map((c) => [c.id, getConcept(loopBase, c.id).confidence])),
  evidenceCount: 0,
  score: 40,
  createdAt: Date.now(),
};
const loopDiff = diffRuns(loopPrior, loopAfter);
check("a rerun diff names the mastery change and the new evidence",
  loopDiff.changes.some((c) => c.conceptId === "sql" && c.delta === 6) && loopDiff.evidenceDelta === 1);
check("a rerun diff also names the confidence change",
  loopDiff.confidenceChanges.some((c) => c.conceptId === "sql" && Math.abs(c.delta - 0.3) < 1e-9));
const claimOnlyDiff = diffRuns(loopPrior,
  addEvidence(loopBase, { conceptId: "sql", type: "resume_claim", source: "Resume", excerpt: "SQL dashboard project" }));
check("a claim alone changes evidence count but never mastery",
  claimOnlyDiff.changes.length === 0 && claimOnlyDiff.evidenceDelta === 1);
check("orchestrator runs capped at 8", badEvidence.orchestratorRuns.length === 8);

// R2.5 integration: plan -> one activity -> rerun moves only the intended concept.
const pythonBaseNow = getConcept(loopBase, "python").mastery;
const multiPlan = sanitizePlan({
  steps: [
    { conceptId: "sql", label: "SQL", mastery: 30, goal: 65, weeks: 3, tab: "academics", sources: [] },
    { conceptId: "python", label: "Python", mastery: pythonBaseNow, goal: 85, weeks: 2, tab: "academics", sources: [] },
  ],
  goals: { sql: 65, python: 85 },
});
const multiRun = { id: "multi", target: "sde", concepts: { sql: 30, python: pythonBaseNow }, plan: multiPlan };
const multiProfile = { ...loopBase, orchestratorRuns: [multiRun] };
check("integration: the plan is stale exactly after the planned activity", (() => {
  const after = { ...loopAfter, orchestratorRuns: multiProfile.orchestratorRuns };
  return planIsStale(multiRun, multiProfile) === false && planIsStale(multiRun, after) === true;
})());
check("integration: only the intended concept gap shrinks", (() => {
  const sqlGapBefore = 65 - getConcept(loopBase, "sql").mastery;
  const pythonGapBefore = 85 - getConcept(loopBase, "python").mastery;
  const sqlGapAfter = 65 - getConcept(loopAfter, "sql").mastery;
  const pythonGapAfter = 85 - getConcept(loopAfter, "python").mastery;
  return sqlGapBefore - sqlGapAfter === 6 && pythonGapBefore === pythonGapAfter;
})());
check("integration: a rebuilt run stores the sanitized plan", (() => {
  const summary = buildRunSummary(
    { goal: "become an SDE", target: "sde", match: { score: 50 }, plan: multiPlan },
    loopAfter
  );
  return summary.plan?.steps.length === 2 && summary.plan.total_weeks === 5 && latestPlanFor({ ...loopAfter, orchestratorRuns: [summary] }, "sde") !== null;
})());

// Demo and personal profiles must never share storage or leak into each other.
const memoryStore = new Map();
globalThis.localStorage = {
  getItem: (key) => (memoryStore.has(key) ? memoryStore.get(key) : null),
  setItem: (key, value) => memoryStore.set(key, String(value)),
  removeItem: (key) => memoryStore.delete(key),
};
const realProfile = { ...structuredClone(priya), mode: "real", personaId: "custom", name: "Real Student" };
const demoPerson = { ...structuredClone(priya), mode: "demo" };
check("storage keys are separate by mode", storageKeyFor(realProfile) === PROFILE_STORAGE_KEY && storageKeyFor(demoPerson) === DEMO_STORAGE_KEY);
saveProfile(realProfile);
const demoWithProgress = applyConceptResult(demoPerson, "python", { scoreDelta: 10, source: "academics" });
saveProfile(demoWithProgress);
check("demo operations leave the real profile unchanged", loadProfile("real").name === "Real Student" && getConcept(loadProfile("real"), "python").mastery === 68 && getConcept(loadProfile("demo"), "python").mastery === 78);
check("a demo record cannot load as a real profile", (() => {
  memoryStore.set(PROFILE_STORAGE_KEY, JSON.stringify(demoPerson));
  const result = loadProfile("real");
  saveProfile(realProfile);
  return result === null;
})());
check("seeded personas sanitize as demo data", sanitizeProfile(structuredClone(priya)).mode === "demo");

check("ml engineer target exists with goals", TARGETS["ml-engineer"]?.conceptTargets?.["ml-basics"] === 85);
check("new target scores without throwing", Number.isFinite(computeReadiness(arjun, "ml-engineer").index));

console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL PASS");
process.exitCode = failures ? 1 : 0;
