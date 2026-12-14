import { useEffect, useMemo, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { evidenceFor, getConcept, removeEvidence, updateEvidence } from "../lib/profile.js";

// Radar map (Versus-style): solid polygon = you now, dashed transparent
// polygon = the ideal skillset for the selected role. Tap an axis pill
// (or a gap row) to inspect that skill.

const W = 640;
const H = 500;
const CX = W / 2;
const CY = H / 2;
const R = 150;

const SOURCE_LABELS = {
  diagnostic: "from your starter check",  quiz: "from a quiz",
  project: "from a project",
  interview: "from practice",
  self: "self-rated",
};

function pointAt(index, total, fraction) {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return {
    x: CX + Math.cos(angle) * R * fraction,
    y: CY + Math.sin(angle) * R * fraction,
    angle,
  };
}

function polygonPoints(values) {
  return values
    .map((v, i) => {
      const p = pointAt(i, values.length, Math.max(0, Math.min(1, v / 100)));
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(" ");
}

function formatAttempts(attempts) {
  if (attempts <= 0) return "not practised yet";
  if (attempts === 1) return "practised once";
  return `practised ${attempts} times`;
}

function formatTrend(trend) {
  if (trend > 0) return "getting stronger";
  if (trend < 0) return "getting weaker";
  return "holding steady";
}

export default function SkillGraph({ profile, setProfile, target }) {
  const [selectedId, setSelectedId] = useState(CONCEPTS[0].id);
  // Narrow screens scale the radar down, so the labels need a wider ring.
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(max-width: 720px)").matches
      : false
  );

  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 720px)");
    if (!query) return undefined;
    const onChange = (event) => setNarrow(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  const rows = useMemo(
    () =>
      CONCEPTS.map((concept) => {
        const state = getConcept(profile, concept.id);
        const targetVal = target?.conceptTargets?.[concept.id];
        return {
          concept,
          state,
          targetVal,
          goal: targetVal !== undefined ? targetVal : state.mastery,
          gap: targetVal !== undefined ? targetVal - state.mastery : 0,
        };
      }),
    [profile, target]
  );

  const selected = rows.find((r) => r.concept.id === selectedId) ?? rows[0];
  const biggestGaps = [...rows].filter((r) => r.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3);

  const editEvidence = (entry) => {
    if (!setProfile) return;
    const next = window.prompt("Edit the note on this evidence record. Type and score stay fixed.", entry.excerpt);
    if (next === null) return;
    setProfile((current) => updateEvidence(current, entry.id, { excerpt: next.trim() }));
  };

  const deleteEvidence = (entry) => {
    if (!setProfile) return;
    if (!window.confirm("Remove this evidence record? Mastery will not change.")) return;
    setProfile((current) => removeEvidence(current, entry.id));
  };

  return (
    <section className="card skill-card">
      <div className="card-head">
        <div>
          <span className="eyebrow">Skill map</span>
          <h2>Where your skills stand</h2>
        </div>
        <p className="card-sub">Tap a skill to look closer.</p>
      </div>

      <div className="map-layout">
        <div className="radar-wrap">
          <svg className="radar-svg" viewBox={`0 0 ${W} ${H}`} role="img"
               aria-label={`Skill radar comparing current skills with the ${target?.label ?? "role"} goal`}>
            {[0.25, 0.5, 0.75, 1].map((f) => (
              <polygon key={f} className="radar-grid"
                       points={polygonPoints(CONCEPTS.map(() => f * 100))} />
            ))}
            {CONCEPTS.map((c, i) => {
              const p = pointAt(i, CONCEPTS.length, 1);
              return (
                <line key={c.id} className="radar-axis"
                      x1={CX} y1={CY} x2={p.x.toFixed(1)} y2={p.y.toFixed(1)} />
              );
            })}
            <polygon className="radar-ideal" points={polygonPoints(rows.map((r) => r.goal))} />
            <polygon className="radar-current" points={polygonPoints(rows.map((r) => r.state.mastery))} />
            {rows.map((r, i) => {
              const p = pointAt(i, CONCEPTS.length, Math.max(0, Math.min(1, r.state.mastery / 100)));
              return (
                <circle key={r.concept.id} className="radar-vertex"
                        cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={3.2} />
              );
            })}
          </svg>

          {CONCEPTS.map((concept, i) => {
            const p = pointAt(i, CONCEPTS.length, narrow ? 1.5 : 1.28);
            return (
              <button
                key={concept.id}
                type="button"
                className={concept.id === selected.concept.id ? "axis-pill active" : "axis-pill"}
                style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}
                aria-pressed={concept.id === selected.concept.id}
                aria-label={`${concept.label}: ${getConcept(profile, concept.id).mastery}${
                  target?.conceptTargets?.[concept.id] !== undefined
                    ? `, goal ${target.conceptTargets[concept.id]}`
                    : ""
                }`}
                onClick={() => setSelectedId(concept.id)}
              >
                {concept.label}
              </button>
            );
          })}
        </div>

        <div className="map-side">
          <div className="graph-detail" aria-live="polite">
            <h3>{selected.concept.label}</h3>
            <p className="detail-score">
              <strong>{selected.state.mastery}</strong>
              {selected.targetVal !== undefined && (
                <span className="detail-goal"> → {selected.targetVal} goal</span>
              )}
            </p>
            <div className="bar" title={`${selected.concept.label}: ${selected.state.mastery} out of 100`}>
              <i className={selected.gap > 25 ? "fill-gap" : "fill-normal"}
                 style={{ width: `${selected.state.mastery}%` }} />
              {selected.targetVal !== undefined && (
                <b className="tick" style={{ left: `${selected.targetVal}%` }} />
              )}
            </div>
            <p className="detail-meta">
              {formatAttempts(selected.state.attempts)}
              {selected.state.attempts > 0 ? ` · ${formatTrend(selected.state.trend)}` : ""}
              {SOURCE_LABELS[selected.state.source] ? ` · ${SOURCE_LABELS[selected.state.source]}` : ""}
            </p>
            {(() => {
              const rows = evidenceFor(profile, selected.concept.id).slice(0, 3);
              if (!rows.length) {
                return <p className="detail-evidence empty">No evidence logged yet. Practice or add a claim to start the ledger.</p>;
              }
              return (
                <div className="detail-evidence">
                  <span className="control-label">Evidence</span>
                  <ul>
                    {rows.map((e) => (
                      <li key={e.id}>
                        <span className="evidence-type">{e.type.replaceAll("_", " ")}</span>
                        {e.excerpt ? <span className="evidence-excerpt"> “{e.excerpt.slice(0, 90)}{e.excerpt.length > 90 ? "…" : ""}”</span> : null}
                        <span className="evidence-source"> · {e.source}</span>
                        {setProfile && (
                          <span className="evidence-actions">
                            <button type="button" className="text-link" onClick={() => editEvidence(e)}>Edit</button>
                            <button type="button" className="text-link" onClick={() => deleteEvidence(e)}>Remove</button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            {selected.gap > 25 && (
              <p className="detail-gap">Worth working on next, this is {selected.gap} points from the goal.</p>
            )}
            {selected.gap > 0 && selected.gap <= 25 && (
              <p className="detail-close">Close to the goal, a little practice should get you there.</p>
            )}

          </div>

          {biggestGaps.length > 0 && (
            <div className="gap-list">
              <h4>Biggest gaps right now</h4>
              {biggestGaps.map((r) => (
                <button
                  key={r.concept.id}
                  type="button"
                  className={r.concept.id === selected.concept.id ? "gap-row active" : "gap-row"}
                  onClick={() => setSelectedId(r.concept.id)}
                >
                  <span>{r.concept.label}</span>
                  <span className="gap-val">{r.state.mastery} → {r.targetVal} (+{r.gap})</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card-foot">
        <span className="legend-item">
          <span className="legend-swatch solid" aria-hidden="true" />
          You now
        </span>
        <span className="legend-item">
          <span className="legend-swatch dashed" aria-hidden="true" />
          Goal for {target?.label ?? "this role"}
        </span>
      </div>
    </section>
  );
}
