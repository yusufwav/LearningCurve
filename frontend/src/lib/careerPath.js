// Career & Path logic (pure): placement "what-if" scenarios for Model 2.
// The study plan itself is produced by the backend job_intel.build_plan and
// stored with each Intelligence run; this module must never regenerate it.
import { buildPlacementFeatures } from "./features.js";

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
