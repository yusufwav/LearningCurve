import { COMPONENT_LABELS } from "../lib/scoring.js";

const FRIENDLY_LABELS = {
  admissionPrior: "Where you're starting from",
  academic: "How your studies are going",
  validatedSkills: "Skills you've shown you have",
  documents: "Paperwork sorted",
  interview: "Interview practice",
  experience: "Real-world experience",
};

function getJourneyBandCopy(index) {
  if (index >= 75) return "You're in a strong spot — keep your steady rhythm.";
  if (index >= 55) return "You're building real momentum.";
  if (index >= 35) return "You're closer than yesterday.";
  return "Every starting point counts — one small step tonight helps.";
}

function getKnowledgeCopy(confidence) {
  if (confidence >= 0.75) return "based on lots of practice";
  if (confidence >= 0.45) return "based on a fair mix of checks";
  if (confidence > 0) return "based on a few checks";
  return "waiting on your first check";
}

function getComponentKnowledge(confidence) {
  if (confidence >= 0.75) return "well checked";
  if (confidence >= 0.45) return "some checks";
  if (confidence > 0) return "a few checks";
  return "early guess";
}

function getFriendlyGateCopy(gate) {
  if (gate.id === "academic-eligibility") {
    return `One thing is holding this back: you have 2+ backlogs or a CGPA below 6.0 (caps your score at ${gate.cap}). Fixing that lifts your ceiling.`;
  }
  if (gate.id === "communication-floor") {
    return `One thing is holding this back: communication is below 40 for this role (caps your score at ${gate.cap}). Practising that lifts your ceiling.`;
  }
  return `${gate.message} (caps at ${gate.cap})`;
}

export default function ComponentScorecard({ result }) {
  if (!result) return null;
  const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
  const knowledgePct = Math.round(result.confidence * 100);

  return (
    <section className="card scorecard-card">
      <div className="score-head">
        <div>
          <span className="eyebrow">Your journey so far</span>
          <h2>{result.targetLabel}</h2>
        </div>
        <div className="index-readout" aria-label={`Journey score ${result.index} out of 100`}>
          <span className="index-num">{result.index}</span>
          <span className="index-denom">/ 100</span>
        </div>
      </div>

      <p className="journey-band">{getJourneyBandCopy(result.index)}</p>
      <p className="knowledge-note" title={`How much we know overall: ${knowledgePct}%`}>
        What this reflects: {getKnowledgeCopy(result.confidence)}
      </p>

      {result.gatesApplied.length > 0 && (
        <div className="gates-stack">
          {result.gatesApplied.map((g) => (
            <p className="gate" key={g.id}>
              {getFriendlyGateCopy(g)}
            </p>
          ))}
        </div>
      )}

      {result.gatesConsidered
        ?.filter((g) => !g.binding)
        .map((g) => (
          <p
            className="gate-clear"
            key={g.id}
            title={`Check (${g.id}, ceiling ${g.cap}): not holding your score back right now`}
          >
            ✓ Checked — no blockers here.
          </p>
        ))}

      <div className="comp-list">
        {Object.keys(COMPONENT_LABELS).map((key) => {
          const label = FRIENDLY_LABELS[key] ?? COMPONENT_LABELS[key];
          const c = byKey[key];
          const weightPct = c ? Math.round(c.weight * 100) : 0;
          const confPct = c ? Math.round(c.confidence * 100) : 0;

          return (
            <div
              className="comp-row"
              key={key}
              title={
                c
                  ? `${label}: ${c.score}/100 · counts for ${weightPct}% of total · how much we know: ${confPct}%`
                  : `${label}: not checked yet`
              }
            >
              <div className="comp-head">
                <span className="comp-label">{label}</span>
                {c ? (
                  <span className="comp-value">
                    <strong>{c.score}</strong>
                    <span className="comp-knowledge"> · {getComponentKnowledge(c.confidence)}</span>
                  </span>
                ) : (
                  <span className="comp-empty">not checked yet</span>
                )}
              </div>
              <div className={c ? "bar bar-amber" : "bar empty"}>
                {c && <i style={{ width: `${c.score}%` }} />}
              </div>
            </div>
          );
        })}
      </div>

{/* Drivers deliberately not rendered: the bars themselves are the summary. */}

      <p className="card-foot-note">
        Every area works together — one very low spot pulls the overall number down, and eligibility rules can set a ceiling.
      </p>
    </section>
  );
}
