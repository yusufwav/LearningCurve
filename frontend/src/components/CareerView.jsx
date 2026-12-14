import { useMemo, useState } from "react";
import { placementScenarios } from "../lib/careerPath.js";
import { CONCEPT_MAP, TARGETS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { latestPlanFor } from "../lib/orchestrator.js";
import { API_BASE } from "../lib/apiBase.js";
import JobsMap from "./JobsMap.jsx";

const API = API_BASE;

const bandWords = (band) =>
  band === "likely" ? "Looking likely" : band === "possible" ? "Possible, worth pushing" : "An uphill one for now";

export default function CareerView({ profile, target, targetKey, result, onNavigate, onPracticeConcept }) {
  const canonical = useMemo(() => latestPlanFor(profile, targetKey), [profile, targetKey]);
  const otherTargetPlan = useMemo(
    () => (canonical ? null : latestPlanFor(profile)),
    [canonical, profile]
  );
  const ready = useMemo(
    () =>
      Object.entries(target?.conceptTargets ?? {})
        .map(([conceptId, goal]) => ({
          conceptId,
          label: CONCEPT_MAP[conceptId]?.label ?? conceptId,
          mastery: getConcept(profile, conceptId).mastery,
          goal,
        }))
        .filter((r) => r.mastery >= r.goal)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [profile, target]
  );
  const placementInputs = useMemo(() => placementScenarios(profile), [profile]);
  const [placement, setPlacement] = useState({ state: "idle", data: null, base: null, scenarios: [] });

  // The card shows what happened to records that scored like this, not the raw
  // score: the score ranks, the band rate is measured.
  const cal = placement.data?.calibration ?? null;
  const calBand = cal?.band ?? null;
  const scorePct = placement.data ? Math.round(placement.data.placement_probability * 100) : 0;
  const observedPct = calBand ? Math.round(calBand.observed * 100) : scorePct;

  const checkPlacement = async () => {
    if (!placementInputs.ok) {
      setPlacement({ state: "missing", data: null, base: null, scenarios: [], missing: placementInputs.missing });
      return;
    }
    const { base, scenarios } = placementInputs;
    setPlacement({ state: "loading", data: null, base, scenarios: [] });
    try {
      const res = await fetch(`${API}/placement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(base),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      // What-if steps: each asks the model "with this one change, what happens?"
      const evaluated = await Promise.all(
        scenarios.map(async (scenario) => {
          try {
            const cfRes = await fetch(`${API}/counterfactual`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ base, changes: scenario.changes }),
            });
            if (!cfRes.ok) throw new Error(`HTTP ${cfRes.status}`);
            return { ...scenario, cf: await cfRes.json() };
          } catch {
            return { ...scenario, cf: null };
          }
        })
      );
      evaluated.sort((a, b) => (b.cf?.delta ?? -Infinity) - (a.cf?.delta ?? -Infinity));
      setPlacement({ state: "done", data, base, scenarios: evaluated });
    } catch {
      setPlacement({ state: "error", data: null, base, scenarios: [] });
    }
  };

  return (
    <>
    <section className="card career-card">
      <h2 className="adm-title">Your career path</h2>
      <p className="adm-sub">
        <strong>Readiness</strong> is this app&apos;s gated score. <strong>Placement chance</strong> below
        comes from a separate model on real records.
      </p>

      {(() => {
        const lastDay = [...(profile.suggestions ?? [])]
          .filter((s) => s.type === "day-in-life" && s.status === "completed")
          .at(-1);
        const rating = lastDay ? Math.round((lastDay.actualGain ?? 0) / 20) : 0;
        if (!rating) return null;
        return (
          <p className="adm-note" style={{ marginTop: 14, lineHeight: 1.6 }}>
            {rating <= 2 &&
              `Your last day-in-the-life rating was ${rating}/5: worth sampling another target's day (in the Interview tab) before committing to this path.`}
            {rating === 3 &&
              "Your last day-in-the-life rating was 3/5: a maybe. One more sample day on a different target will clarify more than guessing."}
            {rating >= 4 &&
              `Your last day-in-the-life rating was ${rating}/5: strong signal for this direction. Let it steer your practice priorities below.`}
          </p>
        );
      })()}

      {result.gatesConsidered?.length > 0 && (
        <div className="gate-list" aria-live="polite">
          {result.gatesConsidered.map((g) => (
            <p key={g.id} className={g.binding ? "gate-line binding" : "gate-line"}>
              {g.binding ? "Heads-up, " : "Checked, "}
              {g.message}
            </p>
          ))}
        </div>
      )}

      <h3 className="fit-title career-section-title">
        Your path to {target.label}
        {canonical?.plan.steps.length > 0 && (
          <span className="career-total">
            {" "}· {canonical.plan.steps.length} steps · about {canonical.plan.total_weeks} weeks of focused practice
          </span>
        )}
      </h3>

      {!canonical ? (
        <div className="risk-panel" style={{ marginBottom: 18 }}>
          <p className="result-line" style={{ marginTop: 0 }}>
            No validated plan for this target yet. Intelligence builds the order from a dated
            listing snapshot, your gaps and your latest evidence; this tab only shows that plan.
          </p>
          {otherTargetPlan && (
            <p className="adm-note">
              Your latest plan is for {TARGETS[otherTargetPlan.run.target]?.label ?? otherTargetPlan.run.target},
              not {target.label}. Switch the target above, or run Intelligence again for this one.
            </p>
          )}
          <button type="button" className="btn-primary" onClick={() => onNavigate?.("intelligence")}>
            Build my plan in Intelligence
          </button>
        </div>
      ) : (
        <>
          {canonical.stale && (
            <p className="adm-note" role="status">
              Your profile changed after this plan was generated, so the order may be out of date.
              Re-run Intelligence to compare and refresh it.{" "}
              <button type="button" className="text-link" onClick={() => onNavigate?.("intelligence")}>
                Re-run now
              </button>
            </p>
          )}
          {canonical.plan.steps.length === 0 ? (
            <p className="result-line">
              Every {target.label} topic is already at its goal in this plan. Keep things warm with
              light practice so nothing slips, then re-run to confirm.
            </p>
          ) : (
            <ol className="path-list">
              {canonical.plan.steps.map((step) => (
                <li key={step.conceptId} className="path-step">
                  <span className="path-num" aria-hidden="true">{step.order}</span>
                  <div className="path-main">
                    <div className="imp-row path-row">
                      <span className="imp-label">{step.label}</span>
                      <div
                        className="imp-track"
                        role="img"
                        aria-label={`${step.label}: now ${step.mastery} out of 100, goal ${step.goal}`}
                      >
                        <i className="imp-white" style={{ width: `${step.mastery}%` }} />
                        <i className="goal-tick" style={{ left: `${step.goal}%` }} aria-hidden="true" />
                      </div>
                      <span className="imp-nums">{step.mastery} → {step.goal}</span>
                    </div>
                    <p className="path-meta">
                      Gap {step.gap} · about {step.weeks} week{step.weeks === 1 ? "" : "s"} · {step.requirement}
                      {step.illustrative ? " · demo scenario" : ""}
                    </p>
                    <p className="path-action">{step.action}</p>
                    <p className="adm-note">{step.why}</p>
                    <details className="plan-detail">
                      <summary>Objective, expected output and completion check</summary>
                      <p className="adm-note">{step.objective}</p>
                      <p className="adm-note">{step.expected_output}</p>
                      <p className="adm-note">{step.completion_check}</p>
                      {step.sources.length > 0 && (
                        <ul className="plan-sources">
                          {step.sources.map((src) => (
                            <li key={src.url || `${step.conceptId}-${src.title}`}>
                              {src.synthetic ? (
                                <>
                                  <strong>{src.title}</strong> · Demo scenario
                                  {src.scenario_note ? `: ${src.scenario_note}` : ""}
                                </>
                              ) : (
                                <a href={src.url} target="_blank" rel="noreferrer">{src.title}</a>
                              )}
                              {src.company ? ` · ${src.company}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </details>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost path-btn"
                    onClick={() => onPracticeConcept?.(step.conceptId, step.tab)}
                  >
                    {step.tab === "interview" ? "Practise speaking" : "Practise now"}
                  </button>
                </li>
              ))}
            </ol>
          )}
        </>
      )}

      {ready.length > 0 && (
        <p className="adm-note career-ready">
          Already at goal: {ready.map((r) => `${r.label} (${r.mastery}/${r.goal})`).join(" · ")}
        </p>
      )}

      <div className="risk-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Placement estimate</h3>
        <p className="adm-sub">
          Trained on 1,137 real placement records. Uses CGPA, internships, backlog history and
          stream. Never gender, caste or income. The score only ranks students, so we check it
          against what actually happened and show the placed rate of past students who scored in
          the same band. That is a dataset-level observation, not a probability that you
          personally will be hired.
        </p>
        {!placementInputs.ok && (
          <p className="adm-note" role="status">
            Add these before we can call the model: <strong>{placementInputs.missing.join(", ")}</strong>.
            No value is filled in for you.
          </p>
        )}
        <div className="quiz-nav" style={{ marginTop: 16 }}>
          <span className="adm-note">Needs the backend on, the study path above works either way.</span>
          <button
            type="button"
            className="btn-primary"
            onClick={checkPlacement}
            disabled={placement.state === "loading" || !placementInputs.ok}
          >
            {placement.state === "loading" ? "Asking the model…" : "Check the historical estimate"}
          </button>
        </div>

        {placement.state === "missing" && (
          <p className="risk-error" role="alert">
            The model was not called. Missing or unrecognised: {placement.missing?.join(", ")}.
          </p>
        )}

        {placement.state === "error" && (
          <p className="risk-error">
            Couldn&apos;t reach the placement model just now. Start the backend (Overview shows
            Connected/Offline at the top) and tap again, your study path above is unaffected.
          </p>
        )}

        {placement.state === "done" && placement.data && (
          <div aria-live="polite">
            <div className="risk-result" style={{ marginTop: 18 }}>
              <div className="risk-head">
                <div>
                  <p className="risk-big">{observedPct}%</p>
                  <p className="risk-words">{bandWords(placement.data.placement_band)}</p>
                  {calBand && (
                    <p className="risk-words risk-band">
                      of {calBand.n} comparable students were placed
                    </p>
                  )}
                </div>
                <p className="risk-note">
                  {calBand ? (
                    <>
                      Model score {scorePct}%. In the 1,137 deduplicated records, {calBand.n} students
                      scored {Math.round(calBand.lo * 100)}–{Math.round(calBand.hi * 100)}% and{" "}
                      {observedPct}% were placed. That measured rate is the figure on the left;
                      the score only ranks students. Brier {cal.brier?.toFixed(2)} against{" "}
                      {cal.no_skill_brier?.toFixed(2)} for guessing the base rate, AUC{" "}
                      {placement.data.model_holdout_auc?.toFixed(3) ?? "-"}.
                    </>
                  ) : (
                    <>
                      Estimated from CGPA {placement.base.cgpa}, {placement.base.internships}{" "}
                      internship{placement.base.internships === 1 ? "" : "s"}, backlog history{" "}
                      {placement.base.historyOfBacklogs ? "yes" : "no"}, stream {placement.base.stream}.
                      Model holdout accuracy check (AUC) {placement.data.model_holdout_auc?.toFixed(3) ?? "-"}.
                    </>
                  )}
                </p>
              </div>

              {cal?.bins?.length > 0 && (
                <>
                  <div className="calib-strip" role="img" aria-label="Placement rate per model-score band, lowest to highest">
                    {cal.bins.map((b) => (
                      <span
                        key={b.index}
                        className={b.index === calBand?.index ? "calib-bar current" : "calib-bar"}
                        style={{ height: `${Math.max(6, Math.round(b.observed * 100))}%` }}
                        title={`Score ${Math.round(b.lo * 100)}–${Math.round(b.hi * 100)}%: ${Math.round(b.observed * 100)}% placed (n=${b.n})`}
                      />
                    ))}
                  </div>
                  <p className="calib-caption">
                    Each bar is one score band, lowest to highest; height is the share actually
                    placed. The yellow bar is yours.
                  </p>
                </>
              )}

              <div className="risk-drivers">
                {placement.data.drivers?.map((d) => (
                  <div className="result-row" key={d.factor}>
                    <span>{d.factor}</span>
                    <span className="result-count">
                      {d.factor.startsWith("stream:")
                        ? d.value > 0
                          ? "your stream"
                          : "-"
                        : d.factor === "backlog history"
                          ? d.value > 0
                            ? "yes"
                            : "no"
                          : d.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <h4 className="career-sub">If you changed one thing</h4>
            <div className="scenario-grid">
              {placement.scenarios.map((s) => (
                <article key={s.id} className="scenario-card">
                  <h5>{s.label}</h5>
                  <p className="scenario-detail">{s.detail}</p>
                  {s.cf ? (
                    <p className="scenario-delta">
                      {Math.round(s.cf.base_probability * 100)}% → {Math.round(s.cf.counterfactual_probability * 100)}%
                      <span className={s.cf.delta > 0 ? "delta-up" : "delta-flat"}>
                        {" "}({s.cf.delta > 0 ? "+" : ""}{Math.round(s.cf.delta * 100)} pts)
                      </span>
                    </p>
                  ) : (
                    <p className="scenario-detail">Not available right now.</p>
                  )}
                </article>
              ))}
            </div>
            <p className="adm-note">
              These are model estimates for similar past students, guidance for choosing your next
              move, not a promise about you. The arrows are scores, so read the direction and size
              of a change rather than the absolute number.
            </p>
          </div>
        )}
      </div>

    </section>

    <section className="jobsmap-section" aria-label="Jobs explorer map">
      <JobsMap profile={profile} onPracticeConcept={onPracticeConcept} />
    </section>
    </>
  );
}
