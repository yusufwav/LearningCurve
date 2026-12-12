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

export const GATES = [
  {
    id: "academic-eligibility",
    cap: 55,
    applies: (profile) => Number(profile.arrears ?? 0) >= 2 || Number(profile.cgpa ?? 0) < 6.0,
    message: "Academic eligibility gate: CGPA < 6.0 or ≥2 active arrears caps readiness (mirrors placement screening).",
  },
  {
    id: "communication-floor",
    cap: 65,
    applies: (profile, target) =>
      target.clientFacing && getConcept(profile, "communication").mastery < 40,
    message: "Communication floor: below 40 for a client-facing target caps readiness at 65.",
  },
];

export function computeReadiness(profile, targetKey = "sde") {
  const target = TARGETS[targetKey] ?? TARGETS.sde;
  const keys = Object.keys(COMPONENT_LABELS);

  const available = keys
    .map((key) => {
      const comp = profile?.components?.[key] ?? { score: null, confidence: 0 };
      return {
        key,
        label: COMPONENT_LABELS[key],
        score: comp.score === null || comp.score === undefined ? null : Number(comp.score),
        confidence: Number(comp.confidence ?? 0),
        baseWeight: Number(target.weights?.[key] ?? 0),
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
  for (const gate of GATES) {
    if (gate.applies(profile, target) && index > gate.cap) {
      gatesApplied.push({ id: gate.id, cap: gate.cap, message: gate.message });
      index = Math.min(index, gate.cap);
    }
  }

  const sorted = [...components].sort((a, b) => b.score - a.score);
  const drivers = [
    ...sorted.slice(0, 2).map((c) => ({ kind: "strength", ...c })),
    ...(sorted.length > 2 ? [{ kind: "weakest", ...sorted[sorted.length - 1] }] : []),
  ];

  return {
    index,
    targetKey,
    targetLabel: target.label,
    components,
    gatesApplied,
    drivers,
    confidence: components.length
      ? Math.round(components.reduce((s, c) => s + c.weight * c.confidence, 0) * 100) / 100
      : 0,
  };
}
