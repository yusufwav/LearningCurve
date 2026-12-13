// Pure scoring engine: gated weighted-geometric readiness index.
// No fetch, no ML — Models 1/2 will feed components in from outside later.

import { TARGETS } from "./data.js";
import { getConcept } from "./profile.js";

export const COMPONENT_LABELS = {
  admissionPrior: "Admission readiness (prior)",
  academic: "Academic standing",
  validatedSkills: "Validated skills",
  documents: "Documents",
  interview: "Interview",
  experience: "Experience",
};

const clampScore = (v) => Math.min(100, Math.max(0, v));
const finiteOrNull = (v) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const GATES = [
  {
    id: "academic-eligibility",
    cap: 55,
    // Missing CGPA/arrears evidence must NOT trip the gate (missing != failing).
    applies: (profile) => {
      const arrears = finiteOrNull(profile?.arrears);
      const cgpa = finiteOrNull(profile?.cgpa);
      return (arrears !== null && arrears >= 2) || (cgpa !== null && cgpa < 6.0);
    },
    message: "Academic eligibility gate: CGPA < 6.0 or ≥2 active arrears caps readiness (mirrors placement screening).",
  },
  {
    id: "communication-floor",
    cap: 65,
    // Only evidence-backed communication mastery (attempts > 0) can trip this.
    applies: (profile, target) => {
      if (!target.clientFacing) return false;
      const comm = getConcept(profile, "communication");
      return comm.attempts > 0 && comm.mastery < 40;
    },
    message: "Communication floor: below 40 for a client-facing target caps readiness at 65.",
  },
];

export function computeReadiness(profile, targetKey = "sde") {
  const safeProfile = profile && typeof profile === "object" ? profile : { components: {}, concepts: {} };
  const resolvedTargetKey = TARGETS[targetKey] ? targetKey : "sde";
  const target = TARGETS[resolvedTargetKey];
  const keys = Object.keys(COMPONENT_LABELS);

  // Admission prior decays with stage + accumulated evidence: it seeds the
  // profile at intake, then real semester evidence takes over (renormalised).
  const yearN = finiteOrNull(safeProfile.year);
  const year = yearN === null ? 2 : Math.max(1, Math.floor(yearN));
  const stageFactor = year <= 1 ? 1 : year === 2 ? 0.8 : year === 3 ? 0.55 : 0.4;
  const totalAttempts = Object.values(safeProfile.concepts ?? {}).reduce(
    (s, c) => s + (finiteOrNull(c?.attempts) ?? 0), 0);
  const evidenceFactor = Math.max(0.15, 1 / (1 + totalAttempts / 30));

  const available = keys
    .map((key) => {
      const comp = safeProfile.components?.[key] ?? { score: null, confidence: 0 };
      const rawScore = finiteOrNull(comp.score);
      const conf = finiteOrNull(comp.confidence);
      const rawWeight = Number(target.weights?.[key] ?? 0);
      return {
        key,
        label: COMPONENT_LABELS[key],
        score: rawScore === null ? null : clampScore(rawScore),
        confidence: conf === null ? 0 : Math.min(1, Math.max(0, conf)),
        baseWeight: key === "admissionPrior" ? rawWeight * stageFactor * evidenceFactor : rawWeight,
      };
    })
    .filter((c) => c.score !== null && c.baseWeight > 0);

  const totalWeight = available.reduce((s, c) => s + c.baseWeight, 0) || 1;
  const components = available.map((c) => ({ ...c, weight: c.baseWeight / totalWeight }));

  let index = 0;
  if (components.length) {
    const logSum = components.reduce((s, c) => s + c.weight * Math.log(Math.max(c.score, 1)), 0);
    index = Math.round(Math.exp(logSum));
  }

  const gatesApplied = [];
  const gatesConsidered = [];
  for (const gate of GATES) {
    if (gate.applies(safeProfile, target)) {
      const binding = index > gate.cap;
      gatesConsidered.push({ id: gate.id, cap: gate.cap, binding, message: gate.message });
      if (binding) {
        gatesApplied.push({ id: gate.id, cap: gate.cap, message: gate.message });
        index = Math.min(index, gate.cap);
      }
    }
  }

  const sorted = [...components].sort((a, b) => b.score - a.score);
  const strengths = sorted.slice(0, 2);
  const strengthKeys = new Set(strengths.map((c) => c.key));
  const weakest = sorted.slice(-2).reverse().filter((c) => !strengthKeys.has(c.key));
  const drivers = [
    ...strengths.map((c) => ({ kind: "strength", ...c })),
    ...weakest.map((c) => ({ kind: "weakest", ...c })),
  ];

  return {
    index,
    targetKey: resolvedTargetKey,
    targetLabel: target.label,
    components,
    gatesApplied,
    gatesConsidered,
    drivers,
    confidence: components.length
      ? Math.round(components.reduce((s, c) => s + c.weight * c.confidence, 0) * 100) / 100
      : 0,
  };
}
