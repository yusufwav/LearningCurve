import { useEffect, useMemo, useState } from "react";
import {
  evaluateMilestones,
  layoutMilestones,
  loadManualMilestones,
  saveManualMilestones,
} from "../lib/knowledgeGraph.js";
import { loadEarnedCerts } from "../lib/certifications.js";

const KIND_LABELS = {
  skill: "Skill",
  academics: "Academics",
  build: "Build",
  cert: "Certificate",
  career: "Career",
};

export default function MilestoneGraph({ profile }) {
  const [manualDone, setManualDone] = useState(() => loadManualMilestones());
  const [earnedCerts, setEarnedCerts] = useState(() => loadEarnedCerts());
  // Certifications card (below on this page) dispatches this when toggled.
  useEffect(() => {
    const reload = () => setEarnedCerts(loadEarnedCerts());
    window.addEventListener("learningcurve-certs-changed", reload);
    return () => window.removeEventListener("learningcurve-certs-changed", reload);
  }, []);
  const milestones = useMemo(
    () => evaluateMilestones(profile, manualDone, earnedCerts),
    [profile, manualDone, earnedCerts]
  );
  const doneCount = milestones.filter((m) => m.status === "done" && m.id !== "root").length;
  const firstReady =
    milestones.find((m) => m.status === "ready") ?? milestones.find((m) => m.id === "internship");
  const [selectedId, setSelectedId] = useState(firstReady?.id ?? milestones[0].id);
  const selected = milestones.find((m) => m.id === selectedId) ?? milestones[0];
  const byId = Object.fromEntries(milestones.map((m) => [m.id, m]));
  const layout = useMemo(() => layoutMilestones(), []);
  const posOf = (m) => layout.positions[m.id] ?? { x: 500, y: 360 };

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
      <h3 className="fit-title" style={{ marginTop: 8 }}>Your career bingo card, as a graph</h3>
      <p className="adm-sub">
        Not a checklist: a tree of directions growing out of where you are today. White nodes are
        already earned from your profile evidence; black nodes are still ahead of you. Tap any
        node to see what it is, what it needs, and what it unlocks.
      </p>
      <p className="adm-note" style={{ marginTop: 10 }}>
        {doneCount} of {milestones.length - 1} milestones lit (white)
        {milestones.find((m) => m.status === "ready") &&
          ` · next up: ${milestones.find((m) => m.status === "ready").label}`}
      </p>

      <svg
        className="kg-svg"
        viewBox={`0 0 ${layout.w} ${layout.h}`}
        role="img"
        aria-label={`Career milestone tree. ${doneCount} of ${milestones.length - 1} milestones completed. Click a node for details.`}
      >
        {milestones
          .filter((m) => m.parent)
          .map((m) => {
            const a = posOf(byId[m.parent]);
            const b = posOf(m);
            const lit = m.status !== "locked" && byId[m.parent]?.status === "done";
            return (
              <line
                key={`${m.parent}-${m.id}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                className={lit ? "kg-edge lit" : "kg-edge"}
              />
            );
          })}
        {milestones.map((m) => {
          const p = posOf(m);
          const isSel = m.id === selectedId;
          return (
            <g
              key={m.id}
              className={`kg-node ${m.status}${isSel ? " selected" : ""}`}
              onClick={() => setSelectedId(m.id)}
              role="button"
              aria-label={`${m.label}: ${m.status}`}
            >
              <circle cx={p.x} cy={p.y} r={m.id === "root" ? 24 : 17} className="kg-main" />
            </g>
          );
        })}
      </svg>

      {selected && (
        <aside className="cert-detail kg-detail" aria-live="polite">
          <h4 className="cert-detail-title">{selected.label}</h4>
          <p className="job-panel-meta">
            {KIND_LABELS[selected.kind] ?? selected.kind} ·{" "}
            {selected.status === "done"
              ? "Earned"
              : selected.status === "ready"
                ? "Unlocked, ready to chase"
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
          {selected.kind === "cert" && (
            <p className="adm-note" style={{ marginTop: 16 }}>
              Earned one of these? Mark it on the Certifications card below and this node lights up.
            </p>
          )}
        </aside>
      )}
    </div>
  );
}
