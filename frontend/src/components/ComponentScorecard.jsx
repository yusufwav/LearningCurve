import { COMPONENT_LABELS } from "../lib/scoring.js";

export default function ComponentScorecard({ result }) {
  if (!result) return null;
  const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));

  return (
    <section className="card">
      <h2>
        Career readiness — {result.targetLabel}: <span className="index-num">{result.index}</span>
        <small className="muted"> /100 · confidence {Math.round(result.confidence * 100)}%</small>
      </h2>

      {result.gatesApplied.map((g) => (
        <p className="gate" key={g.id}>⛔ {g.message} (cap {g.cap})</p>
      ))}
      {result.gatesConsidered
        ?.filter((g) => !g.binding)
        .map((g) => (
          <p className="hint" key={g.id}>✓ Gate checked — {g.id} (cap {g.cap}): passed</p>
        ))}

      {Object.entries(COMPONENT_LABELS).map(([key, label]) => {
        const c = byKey[key];
        return (
          <div className="comp-row" key={key}>
            <span>{label}</span>
            {c ? (
              <>
                <div className="bar"><i style={{ width: `${c.score}%` }} /></div>
                <em>{c.score} · w{Math.round(c.weight * 100)}% · conf {Math.round(c.confidence * 100)}%</em>
              </>
            ) : (
              <>
                <div className="bar empty" />
                <em>no evidence yet</em>
              </>
            )}
          </div>
        );
      })}

      {result.drivers.length > 0 && (
        <p className="drivers">
          {result.drivers.map((d) => (
            <span key={`${d.kind}-${d.key}`} className={`chip ${d.kind}`}>
              {d.kind === "weakest" ? "Weakest" : "Strength"}: {d.label} {d.score}
            </span>
          ))}
        </p>
      )}
      <p className="hint">Weighted geometric mean over available evidence — a near-zero component drags the index down; gates cap it regardless.</p>
    </section>
  );
}
