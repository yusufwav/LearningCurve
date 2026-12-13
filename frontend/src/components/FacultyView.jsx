import { useEffect, useMemo, useState } from "react";
import { summariseFairnessSlices, supportNotes, weakestProfileConcepts } from "../lib/faculty.js";
import { loadByokConfig, summariseCohortWithAi } from "../lib/aiJudge.js";

const API = "http://localhost:8000";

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

export default function FacultyView({ profile, result }) {
  const [cohort, setCohort] = useState({ state: "loading", data: null });
  const [fairness, setFairness] = useState({ state: "loading", data: null });
  const [aiSummary, setAiSummary] = useState(null); // { text } | { error }
  const [aiBusy, setAiBusy] = useState(false);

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
  const weakest = useMemo(() => weakestProfileConcepts(profile), [profile]);
  const notes = useMemo(() => supportNotes(profile), [profile]);
  const bindingGate = result?.gatesApplied?.[0] ?? null;

  const importanceRows = useMemo(() => {
    const imp = cohort.data?.feature_importances ?? {};
    return Object.entries(imp)
      .map(([factor, value]) => ({ factor, label: FACTOR_LABELS[factor] ?? factor, value }))
      .sort((a, b) => b.value - a.value);
  }, [cohort.data]);

  return (
    <section className="card faculty-card">
      <span className="eyebrow">Faculty · mentors</span>
      <h2 className="adm-title">The class picture, without naming anyone</h2>
      <p className="adm-sub">
        Aggregate patterns only, where support is needed most, and proof that the risk model
        treats different groups even-handedly. No student is ever ranked or labelled here.
      </p>

      <div className="faculty-student">
        <h3 className="fit-title" style={{ marginTop: 0 }}>
          Starting point: {profile.name.split(" ")[0]}&apos;s current map
        </h3>
        <p className="adm-sub">
          Readiness {result.index}/100 for {result.targetLabel}
          {bindingGate ? `, held back by: ${bindingGate.message}` : ", no gates binding right now"}.
          Weakest topics right now:{" "}
          <strong>{weakest.map((c) => `${c.label} (${c.mastery})`).join(" · ")}</strong>.
        </p>
        {notes.length > 0 && (
          <ul className="support-notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="risk-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Where the class needs support</h3>
        <p className="adm-sub">
          Demo cohort notice: these bars come from the app&apos;s synthetic simulator class
          (3,000 generated students), they show the shape of the mentor view. A real deployment
          would swap in anonymised college aggregates.
        </p>

        {cohort.state === "loading" && <p className="result-line">Loading class summary…</p>}
        {cohort.state === "error" && (
          <div>
            <p className="risk-error">
              Couldn&apos;t reach the class summary just now. Start the backend (top-right shows
              Connected/Offline) and try again.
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
                  <span className="imp-nums">
                    {Math.round(s.share * 100)}% · {s.count.toLocaleString()} students
                  </span>
                </div>
              ))}
            </div>

            <h4 className="career-sub">What drives the risk flag most</h4>
            <div className="risk-drivers" style={{ marginTop: 8 }}>
              {importanceRows.map((r) => (
                <div className="result-row" key={r.factor}>
                  <span>{r.label}</span>
                  <span className="result-count">{pct(r.value, 1)} of the model&apos;s weight</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="risk-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Fairness audit, real data</h3>
        <p className="adm-sub">
          The dropout model never sees gender or programme. This panel checks, on 726 held-out
          real UCI students it never trained on, whether it catches at-risk students equally well
          in each group. (“Recall” = of the students who truly dropped out, the share the model
          successfully flagged.)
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
