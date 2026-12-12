import { CONCEPTS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";

const TIERS = [
  ["foundations", "Foundations"],
  ["core", "Core"],
  ["career", "Career-ready"],
];

export default function SkillGraph({ profile, target }) {
  return (
    <section className="card">
      <h2>Skill graph — current vs {target?.label ?? "target"}</h2>
      <div className="tier-grid">
        {TIERS.map(([tier, label]) => (
          <div key={tier}>
            <h3>{label}</h3>
            {CONCEPTS.filter((c) => c.tier === tier).map((concept) => {
              const state = getConcept(profile, concept.id);
              const targetVal = target?.conceptTargets?.[concept.id];
              const gap = targetVal !== undefined ? targetVal - state.mastery : null;
              return (
                <div className="node" key={concept.id}>
                  <div className="node-head">
                    <span>{concept.label}</span>
                    <b className={gap !== null && gap > 25 ? "gap" : ""}>
                      {state.mastery}
                      {targetVal !== undefined ? ` → ${targetVal}` : ""}
                    </b>
                  </div>
                  <div className="bar">
                    <i style={{ width: `${state.mastery}%` }} />
                    {targetVal !== undefined && <b className="tick" style={{ left: `${targetVal}%` }} />}
                  </div>
                  <small>
                    {state.attempts} attempts · trend {state.trend > 0 ? "+" : ""}{state.trend} · {state.source}
                    {gap !== null && gap > 25 ? " · GAP" : ""}
                  </small>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="hint">White tick = target mastery for the selected role. Red = gap &gt; 25 points.</p>
    </section>
  );
}
