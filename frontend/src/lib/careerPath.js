// Career & Path logic (pure): prerequisite-ordered study path from the
// target's concept goals, plus placement "what-if" scenarios for Model 2.
import { CONCEPT_MAP } from "./data.js";
import { getConcept } from "./profile.js";
import { buildPlacementFeatures } from "./features.js";

const NEXT_ACTIONS = {
  python: "Run short Academics practice sets, then explain one idea aloud in Interview.",
  aptitude: "Drill timed sets in Academics, percentages, ratios and series first.",
  communication: "Practise spoken answers in Interview; aim for a calm one-minute answer.",
  dsa: "Practise in Academics, then explain your approach out loud in Interview.",
  dbms: "Practise in Academics; sketch one normalisation example from memory.",
  os: "Practise in Academics; say one process-vs-thread answer out loud.",
  sql: "Write and check queries in Academics practice rounds.",
  "web-react": "Build one small component, then describe its state flow aloud.",
  "backend-apis": "Sketch one REST endpoint end-to-end (request, auth, errors).",
  "ml-basics": "Practise in Academics, then explain one model idea in Interview.",
};

function depthOf(conceptId, seen = new Set()) {
  const concept = CONCEPT_MAP[conceptId];
  if (!concept || !concept.prerequisites?.length || seen.has(conceptId)) return 0;
  seen.add(conceptId);
  return 1 + Math.max(...concept.prerequisites.map((p) => depthOf(p, seen)));
}

/**
 * Build the study path for a target: only concepts the target cares about,
 * foundations before dependents, biggest gaps first within the same layer.
 * effortWeeks is a rough planning estimate (~15 mastery points/week of
 * focused practice, minimum 1). Concepts at/above goal are reported ready.
 */
export function generateCareerPath(profile, target) {
  const goals = target?.conceptTargets ?? {};
  const rows = Object.entries(goals).map(([conceptId, goal]) => {
    const mastery = getConcept(profile, conceptId).mastery;
    const prerequisites = (CONCEPT_MAP[conceptId]?.prerequisites ?? [])
      .filter((p) => p in goals)
      .map((p) => ({
        conceptId: p,
        label: CONCEPT_MAP[p]?.label ?? p,
        mastery: getConcept(profile, p).mastery,
        goal: goals[p],
        ready: getConcept(profile, p).mastery >= goals[p],
      }));
    return {
      conceptId,
      label: CONCEPT_MAP[conceptId]?.label ?? conceptId,
      mastery,
      goal,
      gap: goal - mastery,
      depth: depthOf(conceptId),
      prerequisites,
      effortWeeks: Math.max(1, Math.ceil(Math.max(0, goal - mastery) / 15)),
      action: NEXT_ACTIONS[conceptId] ?? "Practise this topic in Academics.",
      tab: conceptId === "communication" ? "interview" : "academics",
    };
  });
  const steps = rows
    .filter((r) => r.gap > 0)
    .sort((a, b) => a.depth - b.depth || b.gap - a.gap || a.label.localeCompare(b.label));
  const ready = rows.filter((r) => r.gap <= 0).sort((a, b) => a.label.localeCompare(b.label));
  return {
    steps,
    ready,
    totalGap: steps.reduce((s, r) => s + r.gap, 0),
    totalWeeks: steps.reduce((s, r) => s + r.effortWeeks, 0),
  };
}

/**
 * "What if" scenarios for the placement model (/counterfactual).
 * Each is one honest, actionable change to the current profile features.
 */
export function placementScenarios(profile) {
  const built = buildPlacementFeatures(profile);
  if (!built.ok) return { ok: false, missing: built.missing, base: null, scenarios: [] };
  const base = built.features;
  const scenarios = [
    {
      id: "internship",
      label: "Land 1 internship",
      detail: `Internships ${base.internships} → ${base.internships + 1}`,
      changes: { internships: base.internships + 1 },
    },
  ];
  if (base.historyOfBacklogs) {
    scenarios.push({
      id: "clear-arrears",
      label: "Clear your arrears",
      detail: "Finish active backlogs so the record shows none",
      changes: { historyOfBacklogs: false },
    });
  }
  if (base.cgpa < 10) {
    const next = Math.min(10, Math.round((base.cgpa + 0.5) * 10) / 10);
    scenarios.push({
      id: "cgpa",
      label: "Raise CGPA by 0.5",
      detail: `CGPA ${base.cgpa} → ${next}`,
      changes: { cgpa: next },
    });
  }
  return { ok: true, missing: [], base, scenarios };
}
