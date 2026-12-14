// Career milestone TREE ("CS bingo as a graph"): single-parent branches
// from a central start node, no loops, no crossings. Branches: Programming,
// Building, Academics, Certifications, Test Scoring. Auto nodes read live
// profile evidence (mastery, counts, testWins); cert nodes light up from
// certifications marked earned on the Certifications card; a few nodes
// (hackathon, selling, first offer) are self-marked.
import { getConcept } from "./profile.js";

const M = (id, label, kind, parent, check, manual = false) => ({
  id, label, kind, parent, check, manual,
});

// Which earned certification ids light up which graph cert nodes.
export const CERT_NODE_CERTS = {
  "cloud-cert": ["aws-cp", "az900", "aws-cp-its"],
  "data-cert": ["google-da", "pl300", "aws-de", "google-da-govt"],
  "govt-cert": ["ccc", "swayam", "tally-gst"],
};

const hasWin = (p, source) => (p?.testWins ?? []).some((w) => w.source === source);
const winCount = (p, source) => (p?.testWins ?? []).filter((w) => w.source === source).length;

export const MILESTONES = [
  M("root", "You today", "career", null,
    () => ({ done: true, evidence: "Your starting point, every branch grows from here." })),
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
  M("opensource", "Open-source PR merged", "build", "backend-api",
    (p) => ({ done: (p?.experienceCounts?.projects ?? 0) >= 3, evidence: `${p?.experienceCounts?.projects ?? 0} project(s) logged (goal: 3+ incl. contributions)` })),
  M("write-public", "Write in public", "career", "backend-api",
    (p) => ({ done: getConcept(p, "communication").mastery >= 65, evidence: `Communication mastery ${getConcept(p, "communication").mastery}/100 (goal 65), evidence of explaining in public` })),
  M("ml-first", "First ML model", "skill", "sql-fluent",
    (p) => ({ done: getConcept(p, "ml-basics").mastery >= 60, evidence: `ML Basics mastery ${getConcept(p, "ml-basics").mastery}/100 (goal 60)` })),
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
  // Certifications branch (head: first certificate earned anywhere)
  M("certs-head", "First certificate", "cert", "root",
    () => ({ done: false, evidence: "Earn any certificate below and mark it on the Certifications card" })),
  M("cloud-cert", "Cloud certificate", "cert", "certs-head",
    () => ({ done: false, evidence: "Mark an AWS/Azure cloud certificate as earned on the Certifications card" })),
  M("data-cert", "Data certificate", "cert", "certs-head",
    () => ({ done: false, evidence: "Mark a data certificate as earned on the Certifications card" })),
  M("govt-cert", "Govt-recognised cert", "cert", "certs-head",
    () => ({ done: false, evidence: "Mark CCC/SWAYAM/Tally as earned on the Certifications card" })),
  // Each certificate branch continues into a project and a way it reaches
  // an employer, so the branch is as tall as the programming one.
  M("cloud-project", "Deploy a project", "build", "cloud-cert",
    () => ({ done: false, evidence: "Self-marked: one app or job deployed on a cloud free tier" }), true),
  M("cloud-live", "Live link on resume", "career", "cloud-project",
    () => ({ done: false, evidence: "Self-marked: the live URL is on your resume" }), true),
  M("data-story", "Publish an analysis", "build", "data-cert",
    () => ({ done: false, evidence: "Self-marked: one public analysis or notebook using the certificate's tools" }), true),
  M("data-dashboard", "Share a dashboard", "career", "data-story",
    () => ({ done: false, evidence: "Self-marked: a dashboard you can send to an employer" }), true),
  M("govt-use", "Apply with the cert", "career", "govt-cert",
    () => ({ done: false, evidence: "Self-marked: the certificate was named in one real application" }), true),
  M("govt-call", "Shortlist or interview", "career", "govt-use",
    () => ({ done: false, evidence: "Self-marked: a shortlist or interview call followed that application" }), true),
  // Test scoring branch (head: any 8/10+ result)
  M("test-head", "Score 8/10+", "test", "root",
    (p) => ({ done: (p?.testWins ?? []).length >= 1, evidence: `${(p?.testWins ?? []).length} result(s) at 8/10 or higher` })),
  M("test-practice", "Practice test 8/10+", "test", "test-head",
    (p) => ({ done: hasWin(p, "practice"), evidence: hasWin(p, "practice") ? "Logged from Academics practice" : "Score 80+ in Academics practice" })),
  M("test-interview", "Interview 8/10+", "test", "test-head",
    (p) => ({ done: hasWin(p, "interview"), evidence: hasWin(p, "interview") ? "Logged from Interview practice" : "Score 80+ on an interview answer" })),
  M("test-resume", "Resume check 8/10+", "test", "test-head",
    (p) => ({ done: hasWin(p, "resume"), evidence: hasWin(p, "resume") ? "Logged from the Resume analyser" : "Reach 80+ in the Resume analyser's backed-skills score" })),
  M("practice-repeat", "Two practice 80+", "test", "test-practice",
    (p) => ({ done: winCount(p, "practice") >= 2, evidence: `${winCount(p, "practice")} practice result(s) at 80+` })),
  M("practice-three", "Three practice 80+", "test", "practice-repeat",
    (p) => ({ done: winCount(p, "practice") >= 3, evidence: `${winCount(p, "practice")} practice result(s) at 80+` })),
  M("interview-repeat", "Two interview 80+", "test", "test-interview",
    (p) => ({ done: winCount(p, "interview") >= 2, evidence: `${winCount(p, "interview")} interview answer(s) at 80+` })),
  M("interview-mock", "Mock with a peer", "career", "interview-repeat",
    () => ({ done: false, evidence: "Self-marked: one mock interview run with another person" }), true),
  M("resume-repeat", "Two resume checks 80+", "test", "test-resume",
    (p) => ({ done: winCount(p, "resume") >= 2, evidence: `${winCount(p, "resume")} resume check(s) at 80+` })),
  M("resume-feedback", "Recruiter feedback", "career", "resume-repeat",
    () => ({ done: false, evidence: "Self-marked: a recruiter or mentor reviewed the resume" }), true),
];

const byId = Object.fromEntries(MILESTONES.map((m) => [m.id, m]));

/**
 * Evaluate every milestone against the profile.
 * status: "done" (evidence, earned cert, or self-marked) · "ready" (parent done) · "locked".
 */
export function evaluateMilestones(profile, manualDone = new Set(), earnedCerts = new Set()) {
  const evaluated = new Map();
  const evaluate = (node) => {
    if (evaluated.has(node.id)) return evaluated.get(node.id);
    const { done: autoDone, evidence } = node.check(profile);
    const certDone = (CERT_NODE_CERTS[node.id] ?? []).some((id) => earnedCerts.has(id));
    const headDone = node.id === "certs-head" && earnedCerts.size > 0;
    const done = autoDone || certDone || headDone || manualDone.has(node.id);
    const parent = node.parent ? evaluate(byId[node.parent]) : null;
    const status = done ? "done" : !parent || parent.status === "done" ? "ready" : "locked";
    const entry = {
      ...node,
      status,
      evidence:
        certDone || headDone
          ? "Earned, marked on the Certifications card"
          : manualDone.has(node.id)
            ? "Marked earned by you"
            : evidence,
      prereqLabels: parent ? [parent.label] : [],
      unlocks: MILESTONES.filter((m) => m.parent === node.id).map((m) => m.label),
    };
    evaluated.set(node.id, entry);
    return entry;
  };
  return MILESTONES.map(evaluate);
}

/**
 * Tidy-tree layout (static, computed from the fixed tree): leaves take
 * sequential x slots in DFS order, each parent centres over its leaf range,
 * depth becomes the row. Planar by construction, edges cannot cross.
 */
export function layoutMilestones() {
  const children = new Map(MILESTONES.map((m) => [m.id, []]));
  for (const m of MILESTONES) {
    if (m.parent && children.has(m.parent)) children.get(m.parent).push(m.id);
  }
  const positions = {};
  let leafSlot = 0;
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
  const rowH = maxDepth > 0 ? 480 / maxDepth : 0;
  const h = Math.round(70 + maxDepth * rowH + 60);
  const out = {};
  for (const [id, p] of Object.entries(positions)) {
    out[id] = {
      x: Math.round(50 + (p.slot / Math.max(1, leaves - 1)) * (w - 100)),
      y: Math.round(70 + p.depth * rowH),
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
    /* private mode, marks last this visit only */
  }
}
