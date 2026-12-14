import { useEffect, useMemo, useState } from "react";
import { PERSONAS } from "../lib/data.js";
import { proposeIntervention, simulateFollowUp, supportSignal, summariseFairnessSlices } from "../lib/faculty.js";
import { loadByokConfig, summariseCohortWithAi } from "../lib/aiJudge.js";
import { API_BASE } from "../lib/apiBase.js";

const API = API_BASE;

const FACTOR_LABELS = {
  prev_percent: "Previous semester %",
  attendance: "Attendance",
  study_hours_week: "Weekly study hours",
  quiz_avg: "Quiz average",
  on_time_ratio: "On-time assignment rate",
  mastery_avg: "Average skill mastery",
  backlogs: "Active backlogs",
};

const pct = (v, digits = 0) =>
  v === null || v === undefined ? "-" : `${(v * 100).toFixed(digits)}%`;

export default function FacultyView() {
  const [cohort, setCohort] = useState({ state: "loading", data: null });
  const [fairness, setFairness] = useState({ state: "loading", data: null });
  const [aiSummary, setAiSummary] = useState(null); // { text } | { error }
  const [aiBusy, setAiBusy] = useState(false);
  const [followedUp, setFollowedUp] = useState(() => new Set());

  const summariseWithAi = async () => {
    const cfg = loadByokConfig();
    if (!cfg?.apiKey) {
      setAiSummary({
        error:
          "No AI key saved yet. Add one in the Interview tab's BYOK gear menu; the same key works here.",
      });
      return;
    }
    setAiBusy(true);
    try {
      const text = await summariseCohortWithAi(cfg, cohort.data, fairness.data);
      setAiSummary({ text });
    } catch (err) {
      setAiSummary({ error: `AI summary failed (${err?.message ?? "unknown error"}). The aggregates above are unaffected.` });
    } finally {
      setAiBusy(false);
    }
  };

  const fetchPanels = () => {
    fetch(`${API}/cohort-summary`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => setCohort({ state: "done", data }))
      .catch(() => setCohort({ state: "error", data: null }));
    fetch(`${API}/fairness-summary`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => setFairness({ state: "done", data }))
      .catch(() => setFairness({ state: "error", data: null }));
  };

  useEffect(() => {
    fetchPanels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = () => {
    setCohort({ state: "loading", data: null });
    setFairness({ state: "loading", data: null });
    fetchPanels();
  };

  const fairnessSummary = useMemo(
    () => summariseFairnessSlices(fairness.data?.slices ?? []),
    [fairness.data]
  );

  // Synthetic intervention cases are built from the seeded demo students.
  // They never read or write the active profile.
  const cases = useMemo(
    () =>
      PERSONAS.map((persona) => {
        const proposal = proposeIntervention(persona);
        return {
          id: persona.personaId,
          name: persona.name,
          stream: persona.stream,
          year: persona.year,
          signal: supportSignal(persona),
          proposal,
          followUp: simulateFollowUp(persona, proposal),
        };
      }),
    []
  );

  const importanceRows = useMemo(() => {
    const imp = cohort.data?.feature_importances ?? {};
    return Object.entries(imp)
      .map(([factor, value]) => ({ factor, label: FACTOR_LABELS[factor] ?? factor, value }))
      .sort((a, b) => b.value - a.value);
  }, [cohort.data]);

  return (
    <section className="card faculty-card">
      <span className="eyebrow">Simulated faculty view · demo</span>
      <h2 className="adm-title">The class picture, without naming anyone</h2>
      <p className="adm-sub">
        Aggregate patterns only. No student is ranked or labelled here. There is no authenticated
        college student store in this demo; the cohort below is synthetic and kept apart from your profile.
      </p>

      <div className="faculty-student">
        <h3 className="fit-title" style={{ marginTop: 0 }}>
          Intervention simulator: synthetic students only
        </h3>
        <p className="adm-sub">
          Each case is built from a seeded demo profile. The proposal is never applied automatically,
          and the follow-up is a simulation. Nothing here reads or changes your personal profile.
        </p>
        {cases.map((row) => {
          const after = followedUp.has(row.id);
          const shown = after ? row.followUp.signal : row.signal;
          return (
            <div className="case-card" key={row.id}>
              <div className="case-head">
                <strong>{row.name} (synthetic)</strong>
                <span className={`intel-badge ${shown.level === "high" ? "failed" : ""}`}>
                  Signal: {shown.level}
                </span>
              </div>
              <p className="adm-note">
                Year {row.year} · {row.stream}. Support signal is a prompt for a conversation, not a label.
              </p>
              <ul className="support-notes">
                {shown.reasons.map((reason) => (
                  <li key={reason.measure}>
                    <strong>{reason.measure}: {reason.value}</strong> · {reason.why}
                  </li>
                ))}
              </ul>
              {row.proposal ? (
                <div className="case-proposal">
                  <p className="adm-note">
                    Proposed: <strong>{row.proposal.label}</strong>. {row.proposal.detail}
                  </p>
                  {!after ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => setFollowedUp((prev) => new Set(prev).add(row.id))}
                    >
                      Simulate follow-up
                    </button>
                  ) : (
                    <p className="adm-note" aria-live="polite">
                      Simulated after four weeks: signal is now <strong>{row.followUp.signal.level}</strong>.
                      The original demo record was not changed.
                    </p>
                  )}
                </div>
              ) : (
                <p className="adm-note">No support signal in this synthetic case. No intervention proposed.</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="risk-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Where the class needs support</h3>
        <p className="adm-sub">
          Demo cohort: 3,000 synthetic students. This shows the shape of the mentor view.
        </p>

        {cohort.state === "loading" && <p className="result-line">Loading class summary…</p>}
        {cohort.state === "error" && (
          <div>
            <p className="risk-error">
              Couldn&apos;t reach the class summary just now. Start the backend and try again.
            </p>
            <div className="quiz-nav">
              <span />
              <button type="button" className="btn-primary" onClick={load}>Try again</button>
            </div>
          </div>
        )}
        {cohort.state === "done" && cohort.data && (
          <div aria-live="polite">
            <div className="risk-result faculty-risk">
              <div className="risk-head">
                <div>
                  <p className="risk-big">{pct(cohort.data.at_risk_rate)}</p>
                  <p className="risk-words">currently flagged at-risk</p>
                </div>
                <p className="risk-note">
                  Across {cohort.data.n_students.toLocaleString()} students in the simulator
                  cohort. The flag is an early-warning pattern, not a judgement on any person.
                </p>
              </div>
            </div>
            <div className="support-bars">
              {cohort.data.support_shares?.map((s) => (
                <div className="imp-row support-row" key={s.factor}>
                  <span className="imp-label">{s.label}</span>
                  <div
                    className="imp-track"
                    role="img"
                    aria-label={`${s.label}: ${Math.round(s.share * 100)} percent of students`}
                  >
                    <i className="imp-white" style={{ width: `${Math.round(s.share * 100)}%` }} />
                  </div>
                  <span className="imp-nums support-numbers">
                    <span className="support-pct">{Math.round(s.share * 100)}%</span>
                    <span className="support-count">{s.count.toLocaleString()} students</span>
                  </span>
                </div>
              ))}
            </div>

            <h4 className="career-sub">What drives the flag</h4>
            <div className="risk-drivers" style={{ marginTop: 8 }}>
              {importanceRows.map((r) => (
                <div className="result-row" key={r.factor}>
                  <span>{r.label}</span>
                  <span className="result-count">{pct(r.value, 1)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="risk-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Fairness audit, real data</h3>
        <p className="adm-sub">
          On 726 held-out real students, does the model flag struggling students equally in each
          group? Recall = share of true dropouts flagged.
        </p>

        {fairness.state === "loading" && <p className="result-line">Loading fairness audit…</p>}
        {fairness.state === "error" && (
          <p className="risk-error">
            The fairness summary isn&apos;t available right now, it needs the backend&apos;s UCI
            metrics file. The class panel above is unaffected.
          </p>
        )}
        {fairness.state === "done" && fairness.data && (
          <div aria-live="polite">
            <div className="fair-head">
              <span>Group</span><span>Students</span><span>Dropout rate</span><span>Model AUC</span><span>Recall</span>
            </div>
            {fairnessSummary.gender.map((g) => (
              <div className="fair-row" key={g.key}>
                <span>{g.label}</span>
                <span>{g.n.toLocaleString()}</span>
                <span>{g.dropoutPct}%</span>
                <span>{g.aucPct}%</span>
                <strong>{g.recallPct}%</strong>
              </div>
            ))}
            <p className="result-line">
              Gender gap in recall:{" "}
              <strong>{fairnessSummary.genderRecallGapPts} pts</strong>, the model catches
              struggling students at the same rate in both groups, even though the underlying
              dropout rates differ.
              {fairnessSummary.courseCount > 0 && fairnessSummary.courseRecall && (
                <>
                  {" "}Across {fairnessSummary.courseCount} programme slices, recall ranges{" "}
                  {Math.round(fairnessSummary.courseRecall.min * 100)}–
                  {Math.round(fairnessSummary.courseRecall.max * 100)}% and AUC{" "}
                  {Math.round((fairnessSummary.courseAuc?.min ?? 0) * 100)}–
                  {Math.round((fairnessSummary.courseAuc?.max ?? 0) * 100)}% (small programmes
                  swing more, that&apos;s expected with few students).
                </>
              )}
            </p>
            <p className="adm-note" style={{ marginTop: 10 }}>
              Overall on held-out data: AUC {pct(fairness.data.primary.holdout_auc, 1)}, accuracy{" "}
              {pct(fairness.data.primary.accuracy, 1)}, dropout recall{" "}
              {pct(fairness.data.primary.dropout_recall, 1)}. {fairness.data.dataset}.
            </p>
          </div>
        )}

        <div className="quiz-nav" style={{ marginTop: 20 }}>
          <span className="adm-note">Turns the aggregates above into one mentor paragraph (your BYOK key).</span>
          <button
            type="button"
            className="btn-primary"
            onClick={summariseWithAi}
            disabled={aiBusy || cohort.state !== "done"}
          >
            {aiBusy ? "Summarising…" : "Summarise with my AI"}
          </button>
        </div>
        {aiSummary?.text && <p className="result-line" aria-live="polite">{aiSummary.text}</p>}
        {aiSummary?.error && <p className="risk-error">{aiSummary.error}</p>}
      </div>
    </section>
  );
}
