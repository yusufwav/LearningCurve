import { useMemo, useState } from "react";
import {
  evaluateMilestones,
  loadManualMilestones,
  saveManualMilestones,
} from "../lib/knowledgeGraph.js";

const KIND_LABELS = {
  skill: "Skill",
  academics: "Academics",
  build: "Build",
  cert: "Certificate",
  career: "Career",
};

export default function MilestoneGraph({ profile }) {
  const [manualDone, setManualDone] = useState(() => loadManualMilestones());
  const milestones = useMemo(
    () => evaluateMilestones(profile, manualDone),
    [profile, manualDone]
  );
  const doneCount = milestones.filter((m) => m.status === "done").length;
  const firstReady =
    milestones.find((m) => m.status === "ready") ?? milestones.find((m) => m.id === "internship");
  const [selectedId, setSelectedId] = useState(firstReady?.id ?? milestones[0].id);
  const selected = milestones.find((m) => m.id === selectedId) ?? milestones[0];
  const byId = Object.fromEntries(milestones.map((m) => [m.id, m]));

  const toggleManual = (id) => {
    setManualDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveManualMilestones(next);
      return next;
    });
  };

  return (
    <div className="card kg-card">
      <span className="eyebrow">Career map · the long game</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Your career bingo card — as a graph</h3>
      <p className="adm-sub">
        Not a checklist: a web of directions. White nodes are already earned from your profile
        evidence, amber nodes are unlocked and ready to chase, dark nodes are still behind their
        prerequisites. Tap any node to see what it takes and what it unlocks.
      </p>
      <p className="adm-note" style={{ marginTop: 10 }}>
        {doneCount} of {milestones.length} milestones lit
        {milestones.find((m) => m.status === "ready") &&
          ` · next up: ${milestones.find((m) => m.status === "ready").label}`}
      </p>

      <svg
        className="kg-svg"
        viewBox="0 0 860 720"
        role="img"
        aria-label={`Career milestone graph. ${doneCount} of ${milestones.length} milestones completed.`}
      >
        {milestones.flatMap((m) =>
          m.requires.map((reqId) => {
            const from = byId[reqId];
            if (!from) return null;
            const lit = m.status !== "locked" && from.status === "done";
            return (
              <line
                key={`${reqId}-${m.id}`}
                x1={from.x}
                y1={from.y}
                x2={m.x}
                y2={m.y}
                className={lit ? "kg-edge lit" : "kg-edge"}
              />
            );
          })
        )}
        {milestones.map((m) => (
          <g
            key={m.id}
            className={`kg-node ${m.status}${m.id === selectedId ? " selected" : ""}`}
            onClick={() => setSelectedId(m.id)}
            role="button"
            aria-label={`${m.label}: ${m.status}`}
          >
            <circle cx={m.x} cy={m.y} r="30" />
            <text x={m.x} y={m.y + 52} textAnchor="middle" className="kg-label">
              {m.label}
            </text>
          </g>
        ))}
      </svg>

      {selected && (
        <aside className="cert-detail kg-detail" aria-live="polite">
          <h4 className="cert-detail-title">{selected.label}</h4>
          <p className="job-panel-meta">
            {KIND_LABELS[selected.kind] ?? selected.kind} ·{" "}
            {selected.status === "done"
              ? "Earned"
              : selected.status === "ready"
                ? "Unlocked — ready to chase"
                : "Still locked"}
          </p>
          <p className="cert-section-head">Evidence on your map</p>
          <p className="feedback-covered">{selected.evidence}</p>
          {selected.prereqLabels.length > 0 && (
            <>
              <p className="cert-section-head">Needs first</p>
              <p className="feedback-covered">{selected.prereqLabels.join(" · ")}</p>
            </>
          )}
          {selected.unlocks.length > 0 && (
            <>
              <p className="cert-section-head">Unlocks</p>
              <p className="feedback-covered">{selected.unlocks.join(" · ")}</p>
            </>
          )}
          {selected.manual && (
            <div className="quiz-nav" style={{ marginTop: 16 }}>
              <span className="adm-note">Self-marked milestones are saved on this device only.</span>
              <button
                type="button"
                className="btn-primary"
                onClick={() => toggleManual(selected.id)}
              >
                {manualDone.has(selected.id) ? "Unmark earned" : "Mark as earned"}
              </button>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
