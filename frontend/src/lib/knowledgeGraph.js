// Career milestone TREE ("CS bingo as a graph"): single-parent branches
// from a central start node — no loops, no crossings. Auto nodes read live
// profile evidence; manual nodes (certs earned, hackathon, selling) are
// self-marked and persisted by the UI.
import { getConcept } from "./profile.js";

const M = (id, label, kind, parent, check, manual = false) => ({
  id, label, kind, parent, check, manual,
});

export const MILESTONES = [
  M("root", "You today", "career", null,
    () => ({ done: true, evidence: "Your starting point — every branch grows from here." })),
  // Programming branch (head: Python)
  M("python-basics", "Python basics", "skill", "root",
    (p) => ({ done: getConcept(p, "python").mastery >= 70, evidence: `Python mastery ${getConcept(p, "python").mastery}/100 (goal 70)` })),
  M("dsa-core", "DSA core", "skill", "python-basics",
    (p) => ({ done: getConcept(p, "dsa").mastery >= 70, evidence: `DSA mastery ${getConcept(p, "dsa").mastery}/100 (goal 70)` })),
  M("hackathon", "Hackathon podium", "career", "dsa-core",
    () => ({ done: false, evidence: "Self-marked: won or placed in a hackathon" }), true),
  M("sql-fluent", "SQL fluent", "skill", "python-basics",
    (p) => ({ done: getConcept(p, "sql").mastery >= 70, evidence: `SQL mastery ${getConcept(p, "sql").mastery}/100 (goal 70)` })),
  M("backend-api", "Build a REST API", "build", "sql-fluent",
    (p) => ({ done: getConcept(p, "backend-apis").mastery >= 65, evidence: `Backend APIs mastery ${getConcept(p, "backend-apis").mastery}/100 (goal 65)` })),
  M("cloud-cert", "Cloud certificate", "cert", "backend-api",
    () => ({ done: false, evidence: "Self-marked when earned (see Certifications card below)" }), true),
  M("opensource", "Open-source PR merged", "build", "backend-api",
    (p) => ({ done: (p?.experienceCounts?.projects ?? 0) >= 3, evidence: `${p?.experienceCounts?.projects ?? 0} project(s) logged (goal: 3+ incl. contributions)` })),
  M("write-public", "Write in public", "career", "backend-api",
    (p) => ({ done: getConcept(p, "communication").mastery >= 65, evidence: `Communication mastery ${getConcept(p, "communication").mastery}/100 (goal 65) — evidence of explaining in public` })),
  M("ml-first", "First ML model", "skill", "sql-fluent",
    (p) => ({ done: getConcept(p, "ml-basics").mastery >= 60, evidence: `ML Basics mastery ${getConcept(p, "ml-basics").mastery}/100 (goal 60)` })),
  M("data-cert", "Data certificate", "cert", "ml-first",
    () => ({ done: false, evidence: "Self-marked when earned (see Certifications card below)" }), true),
  // Building branch (head: ship a web app)
  M("web-built", "Ship a web app", "build", "root",
    (p) => ({ done: (p?.experienceCounts?.projects ?? 0) >= 1, evidence: `${p?.experienceCounts?.projects ?? 0} project(s) logged` })),
  M("portfolio", "Portfolio site live", "build", "web-built",
    (p) => ({ done: getConcept(p, "web-react").mastery >= 60 && (p?.experienceCounts?.projects ?? 0) >= 1, evidence: `Web (React) ${getConcept(p, "web-react").mastery}/100 · ${p?.experienceCounts?.projects ?? 0} project(s)` })),
  M("sell", "Sell what you build", "career", "portfolio",
    () => ({ done: false, evidence: "Self-marked: first paid project, freelance client, or product sale" }), true),
  M("internship", "Land an internship", "career", "web-built",
    (p) => ({ done: (p?.experienceCounts?.internships ?? 0) >= 1, evidence: `${p?.experienceCounts?.internships ?? 0} internship(s) logged` })),
  M("first-offer", "First offer", "career", "internship",
    () => ({ done: false, evidence: "Self-marked: first job/internship offer accepted" }), true),
  // Academics branch (head: CGPA)
  M("cgpa", "CGPA 7.5+", "academics", "root",
    (p) => ({ done: p?.cgpa != null && p.cgpa >= 7.5, evidence: p?.cgpa != null ? `CGPA ${p.cgpa}` : "CGPA not recorded yet" })),
  M("clear-backlogs", "Zero backlogs", "academics", "cgpa",
    (p) => ({ done: p?.arrears === 0, evidence: p?.arrears == null ? "Backlogs not recorded yet" : `${p.arrears} active backlog(s)` })),
];

const byId = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));

/**
 * Evaluate every milestone against the profile.
 * status: "done" (evidence or self-marked) · "ready" (parent done) · "locked".
 */
export function evaluateMilestones(profile, manualDone = new Set()) {
  const evaluated = new Map();
  const evaluate = (node) => {
    if (evaluated.has(node.id)) return evaluated.get(node.id);
    const { done: autoDone, evidence } = node.check(profile);
    const done = autoDone || manualDone.has(node.id);
    const parent = node.parent ? evaluate(byId[node.parent]) : null;
    const status = done ? "done" : !parent || parent.status === "done" ? "ready" : "locked";
    const entry = {
      ...node,
      status,
      evidence: manualDone.has(node.id) ? "Marked earned by you" : evidence,
      prereqLabels: parent ? [parent.label] : [],
      unlocks: MILESTONES.filter((m) => m.parent === node.id).map((m) => m.label),
    };
    evaluated.set(node.id, entry);
    return entry;
  };
  return MILESTONES.map(evaluate);
}

/**
 * Tidy-tree layout (static, computed once per render from the fixed tree):
 * leaves take sequential x slots in DFS order, each parent centres over its
 * children, depth becomes the row. Planar by construction — subtrees never
 * interleave, so edges cannot cross.
 */
export function layoutMilestones() {
  const children = new Map(MILESTONES.map((m) => [m.id, []]));
  for (const m of MILESTONES) {
    if (m.parent && children.has(m.parent)) children.get(m.parent).push(m.id);
  }
  const positions = {};
  let leafSlot = 0;
  // Returns the subtree's leaf-slot range; nodes centre over their range.
  const place = (id, depth) => {
    const kids = children.get(id) ?? [];
    let range;
    if (!kids.length) {
      range = [leafSlot, leafSlot];
      leafSlot += 1;
    } else {
      const ranges = kids.map((k) => place(k, depth + 1));
      range = [ranges[0][0], ranges[ranges.length - 1][1]];
    }
    positions[id] = { slot: (range[0] + range[1]) / 2, depth };
    return range;
  };
  place("root", 0);
  const leaves = Math.max(1, leafSlot);
  const maxDepth = Math.max(...Object.values(positions).map((p) => p.depth));
  const w = 1000;
  const rowH = maxDepth > 0 ? 540 / maxDepth : 0;
  const h = Math.round(90 + maxDepth * rowH + 70);
  const out = {};
  for (const [id, p] of Object.entries(positions)) {
    out[id] = {
      x: Math.round(60 + (p.slot / Math.max(1, leaves - 1)) * (w - 120)),
      y: Math.round(90 + p.depth * rowH),
      depth: p.depth,
    };
  }
  return { w, h, positions: out };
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
