// Career milestone graph ("CS bingo as a graph"): nodes are milestones,
// edges are "unlocks". Auto nodes read live profile evidence; manual nodes
// (certs earned, hackathon, selling) are self-marked and persisted by the UI.
import { getConcept } from "./profile.js";

const M = (id, label, kind, x, y, requires, check, manual = false) => ({
  id, label, kind, x, y, requires, check, manual,
});

export const MILESTONES = [
  M("python-basics", "Python basics", "skill", 140, 620, [],
    (p) => ({ done: getConcept(p, "python").mastery >= 70, evidence: `Python mastery ${getConcept(p, "python").mastery}/100 (goal 70)` })),
  M("cgpa", "CGPA 7.5+", "academics", 320, 655, [],
    (p) => ({ done: p?.cgpa != null && p.cgpa >= 7.5, evidence: p?.cgpa != null ? `CGPA ${p.cgpa}` : "CGPA not recorded yet" })),
  M("clear-backlogs", "Zero backlogs", "academics", 500, 655, [],
    (p) => ({ done: p?.arrears === 0, evidence: p?.arrears == null ? "Backlogs not recorded yet" : `${p.arrears} active backlog(s)` })),
  M("sql-fluent", "SQL fluent", "skill", 660, 620, ["python-basics"],
    (p) => ({ done: getConcept(p, "sql").mastery >= 70, evidence: `SQL mastery ${getConcept(p, "sql").mastery}/100 (goal 70)` })),
  M("dsa-core", "DSA core", "skill", 140, 470, ["python-basics"],
    (p) => ({ done: getConcept(p, "dsa").mastery >= 70, evidence: `DSA mastery ${getConcept(p, "dsa").mastery}/100 (goal 70)` })),
  M("web-built", "Ship a web app", "build", 330, 480, ["python-basics"],
    (p) => ({ done: (p?.experienceCounts?.projects ?? 0) >= 1, evidence: `${p?.experienceCounts?.projects ?? 0} project(s) logged` })),
  M("backend-api", "Build a REST API", "build", 520, 470, ["sql-fluent", "web-built"],
    (p) => ({ done: getConcept(p, "backend-apis").mastery >= 65, evidence: `Backend APIs mastery ${getConcept(p, "backend-apis").mastery}/100 (goal 65)` })),
  M("ml-first", "First ML model", "skill", 700, 470, ["sql-fluent"],
    (p) => ({ done: getConcept(p, "ml-basics").mastery >= 60, evidence: `ML Basics mastery ${getConcept(p, "ml-basics").mastery}/100 (goal 60)` })),
  M("portfolio", "Portfolio site live", "build", 330, 330, ["web-built"],
    (p) => ({ done: getConcept(p, "web-react").mastery >= 60 && (p?.experienceCounts?.projects ?? 0) >= 1, evidence: `Web (React) ${getConcept(p, "web-react").mastery}/100 · ${p?.experienceCounts?.projects ?? 0} project(s)` })),
  M("sell", "Sell what you build", "career", 165, 330, ["portfolio", "backend-api"],
    () => ({ done: false, evidence: "Self-marked: first paid project, freelance client, or product sale" }), true),
  M("cloud-cert", "Cloud certificate", "cert", 520, 330, ["backend-api"],
    () => ({ done: false, evidence: "Self-marked when earned (see Certifications tab)" }), true),
  M("data-cert", "Data certificate", "cert", 700, 330, ["sql-fluent"],
    () => ({ done: false, evidence: "Self-marked when earned (see Certifications tab)" }), true),
  M("opensource", "Open-source PR merged", "build", 520, 200, ["backend-api"],
    (p) => ({ done: (p?.experienceCounts?.projects ?? 0) >= 3, evidence: `${p?.experienceCounts?.projects ?? 0} project(s) logged (goal: 3+ incl. contributions)` })),
  M("hackathon", "Hackathon podium", "career", 330, 200, ["web-built", "dsa-core"],
    () => ({ done: false, evidence: "Self-marked: won or placed in a hackathon" }), true),
  M("write-public", "Write in public", "career", 700, 200, ["backend-api"],
    (p) => ({ done: getConcept(p, "communication").mastery >= 65, evidence: `Communication mastery ${getConcept(p, "communication").mastery}/100 (goal 65) — evidence of explaining in public` })),
  M("internship", "Land an internship", "career", 430, 100, ["dsa-core", "web-built"],
    (p) => ({ done: (p?.experienceCounts?.internships ?? 0) >= 1, evidence: `${p?.experienceCounts?.internships ?? 0} internship(s) logged` })),
  M("first-offer", "First offer", "career", 660, 100, ["internship"],
    () => ({ done: false, evidence: "Self-marked: first job/internship offer accepted" }), true),
];

const byId = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));

/**
 * Layered layout (adapted from the graph-theory lab's level presets):
 * depth = longest prerequisite chain; foundations at the bottom row,
 * goals rise toward the top. Coordinates in a 1000x740 space.
 */
export function layoutMilestones() {
  const depthOf = (id, seen) => {
    const node = byId[id];
    if (!node || !node.requires.length || seen.has(id)) return 0;
    seen.add(id);
    return 1 + Math.max(...node.requires.map((r) => depthOf(r, seen)));
  };
  const levels = new Map();
  for (const m of MILESTONES) {
    const d = depthOf(m.id, new Set());
    if (!levels.has(d)) levels.set(d, []);
    levels.get(d).push(m.id);
  }
  const maxLevel = Math.max(...levels.keys());
  const out = {};
  for (const [level, ids] of levels) {
    const y = maxLevel === 0 ? 370 : 650 - level * (540 / maxLevel);
    ids.forEach((id, i) => {
      const x = ids.length === 1 ? 500 : 90 + (i * 820) / (ids.length - 1);
      out[id] = { x: Math.round(x), y: Math.round(y), level };
    });
  }
  return out;
}

/**
 * Evaluate every milestone against the profile.
 * status: "done" (evidence or self-marked) · "ready" (prerequisites met) · "locked".
 */
export function evaluateMilestones(profile, manualDone = new Set()) {
  const evaluated = new Map();
  const evaluate = (node) => {
    if (evaluated.has(node.id)) return evaluated.get(node.id);
    const { done: autoDone, evidence } = node.check(profile);
    const done = autoDone || manualDone.has(node.id);
    const prereqs = node.requires.map((id) => evaluate(byId[id]));
    const status = done ? "done" : prereqs.every((p) => p.status === "done") ? "ready" : "locked";
    const entry = {
      ...node,
      status,
      evidence: manualDone.has(node.id) ? "Marked earned by you" : evidence,
      prereqLabels: node.requires.map((id) => byId[id]?.label ?? id),
      unlocks: MILESTONES.filter((m) => m.requires.includes(node.id)).map((m) => m.label),
    };
    evaluated.set(node.id, entry);
    return entry;
  };
  return MILESTONES.map(evaluate);
}

export const MILESTONE_STORAGE_KEY = "learningcurve-milestones-v1";

export function loadManualMilestones() {
  try {
    const raw = localStorage.getItem(MILESTONE_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.filter((id) => byId[id]) : []);
  } catch {
    return new Set();
  }
}

export function saveManualMilestones(set) {
  try {
    localStorage.setItem(MILESTONE_STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    /* private mode — marks last this visit only */
  }
}
