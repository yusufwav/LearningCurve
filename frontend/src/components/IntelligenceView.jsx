import { useState } from "react";
import { applyEvidenceUpdates, buildRunSummary, diffRuns, runOrchestrator } from "../lib/orchestrator.js";

const PRESETS = [
  "I want to become a machine learning engineer. What am I missing?",
  "Get me interview-ready for a data analyst role.",
  "Check my admission readiness for an SDE internship.",
  "What does my resume really prove?",
];

const STATUS_LABEL = {
  gap: "Gap",
  unknown: "Unknown",
  partial: "Partial",
  strong: "Strong",
};

function formatDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function summaryCount(counts, label) {
  if (!counts || !Object.keys(counts).length) return "";
  const body = Object.entries(counts)
    .map(([key, value]) => `${value} ${String(key).replaceAll("_", " ")}`)
    .join(", ");
  return label ? `${label}: ${body}.` : `${body}.`;
}

export default function IntelligenceView({ profile, setProfile, targetKey, onNavigate, onPracticeConcept }) {
  const [goal, setGoal] = useState(PRESETS[0]);
  const [hours, setHours] = useState("6");
  const [resumeText, setResumeText] = useState("");
  const [dataScope, setDataScope] = useState("demo");
  const [run, setRun] = useState({ state: "idle", result: null, error: "" });
  const [diff, setDiff] = useState(null);
  const [applyNote, setApplyNote] = useState("");

  const execute = async (e) => {
    e?.preventDefault?.();
    if (!goal.trim()) return;
    setRun({ state: "loading", result: null, error: "" });
    setApplyNote("");
    try {
      const result = await runOrchestrator({
        profile,
        targetKey,
        goal: goal.trim(),
        hours: Number(hours) || 6,
        resumeText,
        dataScope,
      });
      const prior = (profile?.orchestratorRuns ?? []).at(-1) ?? null;
      setDiff(diffRuns(prior, profile));
      setRun({ state: "done", result, error: "" });
      setProfile((current) => ({
        ...current,
        orchestratorRuns: [
          ...(current.orchestratorRuns ?? []),
          buildRunSummary(result, current),
        ].slice(-8),
      }));
    } catch (err) {
      setRun({ state: "error", result: null, error: err?.message || "The engine could not finish." });
    }
  };

  const applyClaims = () => {
    const updates = run.result?.proposed_profile_updates ?? [];
    if (!updates.length) return;
    const { profile: next, applied } = applyEvidenceUpdates(profile, updates);
    setProfile(next);
    setApplyNote(
      applied
        ? `${applied} claim record(s) added. Mastery did not change; claims stay visible as unverified.`
        : "Those claims are already in your evidence ledger."
    );
  };

  const practiceTarget = (step) => {
    onPracticeConcept?.(step.conceptId, step.tab);
  };

  const result = run.result;
  const verification = result?.verification ?? {};
  const planner = result?.planner;
  const match = result?.match;
  const requirements = result?.requirements;
  const plan = result?.plan;
  const practice = result?.practice;
  const resume = result?.resume;

  return (
    <section className="card intel-card">
      <span className="eyebrow">Intelligence engine</span>
      <h2 className="adm-title">One goal, every capability</h2>
      <p className="adm-sub">
        Ask once. It reads your evidence, checks dated listings, finds the gaps and builds the next step.
        Scoring and ordering stay deterministic; AI may select tools from the fixed
        registry, review verified resume excerpts and write a grounded note.
      </p>

      <form onSubmit={execute} className="intel-form">
        <label className="intel-goal">
          <span className="control-label">Your goal</span>
          <textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={2}
            maxLength={800}
            placeholder="e.g. I want to become a machine learning engineer"
          />
        </label>

        <div className="intel-presets" role="group" aria-label="Example goals">
          {PRESETS.map((preset) => (
            <button key={preset} type="button" className="pill-btn" onClick={() => setGoal(preset)}>
              {preset.replace(/\.$/, "")}
            </button>
          ))}
        </div>

        <div className="intel-presets" role="group" aria-label="Data mode">
          <button
            type="button"
            className={dataScope === "demo" ? "pill-btn active" : "pill-btn"}
            onClick={() => setDataScope("demo")}
          >
            Demo scenarios
          </button>
          <button
            type="button"
            className={dataScope === "real" ? "pill-btn active" : "pill-btn"}
            onClick={() => setDataScope("real")}
          >
            Real listings only
          </button>
        </div>
        <p className="adm-note">
          Demo adds clearly labelled synthetic scenarios when real data is thin. Real uses only
          collected listings, so a thin family may return insufficient.
        </p>

        <div className="intel-controls">
          <label className="adm-field">
            <span>Hours per week</span>
            <select value={hours} onChange={(e) => setHours(e.target.value)}>
              {[3, 6, 10, 15].map((h) => (
                <option key={h} value={h}>
                  {h} hours
                </option>
              ))}
            </select>
          </label>
          <label className="adm-field intel-resume">
            <span>Resume text (optional, only for this run)</span>
            <input
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              placeholder="Paste a few lines to separate claims from evidence"
              maxLength={12000}
            />
          </label>
          <button type="submit" className="btn-primary intel-run" disabled={run.state === "loading"}>
            {run.state === "loading" ? "Working through the tools…" : "Run the intelligence loop"}
          </button>
        </div>
      </form>

      <p className="adm-note intel-mode">
        {result?.mode_note
          || "Scoring and verification are deterministic. Your BYOK key stays in this browser and is not sent to this endpoint; Interview and Resume use it browser-direct."}
      </p>

      {run.state === "loading" && (
        <div className="intel-loading" role="status">
          <span className="status-dot amber" aria-hidden="true" /> Reading profile, listings, gaps and plan…
        </div>
      )}

      {run.state === "error" && (
        <p className="risk-error" role="alert">
          {run.error} Your saved progress is unchanged.
        </p>
      )}

      {run.state === "done" && result && (
        <div className="intel-results">
          {verification.status === "failed" && (
            <div className="intel-failed" role="alert">
              <strong>This run did not pass verification.</strong>
              <p>
                {verification.errors?.length ?? 0} trust check(s) failed, so the numbers below are incomplete.
                Do not treat this as a result; open the checks to see what went wrong.
              </p>
            </div>
          )}

          {planner && (
            <div className="planner-block">
              <div className="planner-head">
                <span className="control-label">Planner</span>
                <span className={`intel-badge ${planner.mode === "llm_planned" ? "ai" : ""}`}>
                  {planner.mode === "llm_planned"
                    ? "LLM-planned (validated)"
                    : planner.mode === "rule_based_fallback"
                      ? "Rule-based fallback"
                      : "Rule-based planner"}
                </span>
                <span className="intel-badge">{planner.workflow?.replaceAll("_", " ")}</span>
              </div>
              <p className="adm-note">{planner.note}</p>
              {planner.fallback_reason && (
                <p className="adm-note">Rejected plan reason: {planner.fallback_reason}</p>
              )}
              <div className="req-chips">
                {(planner.selected_tools ?? []).map((tool) => (
                  <span key={tool} className="intel-chip">{tool.replaceAll("_", " ")}</span>
                ))}
              </div>
              {(planner.skipped ?? []).length > 0 && (
                <details className="intel-refs">
                  <summary>Skipped capabilities ({planner.skipped.length})</summary>
                  <ul>
                    {planner.skipped.map((row) => (
                      <li key={row.tool}>
                        {String(row.tool).replaceAll("_", " ")} · {row.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {match && (
            <div className="match-head">
              <div>
                <span className="control-label">Evidence coverage</span>
                <p className="match-score">
                  {match.score}<span>/100</span>
                </p>
                <p className="adm-note">
                  {match.counts?.strong ?? 0} strong · {match.counts?.partial ?? 0} partial ·{" "}
                  {match.counts?.gap ?? 0} gaps · {match.counts?.unknown ?? 0} unknown
                </p>
              </div>
              <div className="match-meta">
                <span className={`intel-badge ${planner?.mode === "llm_planned" ? "ai" : ""}`}>
                  {planner?.mode === "llm_planned" ? "LLM-planned" : "Rule-based planner"}
                </span>
                {result.ai_flags?.resume_extraction && <span className="intel-badge ai">AI resume excerpts</span>}
                {result.ai_flags?.coach_narrative && <span className="intel-badge ai">AI note</span>}
                <span className="intel-badge">{result.targetLabel}</span>
                <span className={`intel-badge ${verification.status === "failed" ? "failed" : ""}`}>
                  {verification.tool_calls ?? 0} tool calls ·{" "}
                  {verification.status === "passed"
                    ? "checks passed"
                    : verification.status === "passed_with_warnings"
                      ? `${verification.warnings?.length ?? 0} warning(s)`
                      : "checks failed"}
                </span>
              </div>
            </div>
          )}

          <p className="intel-summary">{result.summary}</p>
          {result.coach_note && <p className="intel-coach">{result.coach_note}</p>}
          <p className="adm-note">{result.disclaimer}</p>

          {result.academic_check && (
            <div className="intel-req">
              <h3 className="fit-title">Academic profile check</h3>
              <p className="adm-note">
                CGPA {result.academic_check.collected?.cgpa ?? "not given"} · backlogs{" "}
                {result.academic_check.collected?.arrears ?? "not given"} · attendance{" "}
                {result.academic_check.collected?.attendance ?? "not given"}%.
                {" "}Eligibility: not evaluated.
              </p>
              {(result.academic_check.missing_inputs ?? []).length > 0 ? (
                <p className="adm-note">
                  Missing: {result.academic_check.missing_inputs.join(", ")}.
                </p>
              ) : (
                <p className="adm-note">No missing profile inputs were detected.</p>
              )}
              <p className="adm-note">{result.academic_check.note}</p>
            </div>
          )}

          {diff && (
            <div className="intel-diff">
              <span className="control-label">Since your last run ({formatDate(diff.since)})</span>
              {diff.changes.length === 0 && diff.evidenceDelta === 0 ? (
                <p className="adm-note">No skill or evidence changes yet. Complete the next activity, then re-run.</p>
              ) : (
                <p className="adm-note">
                  {(diff.changes.length ? diff.changes.slice(0, 4).map((c) => `${c.label} ${c.delta > 0 ? "+" : ""}${c.delta}`).join(" · ") : "No mastery change")}
                  {diff.confidenceChanges?.length
                    ? ` · confidence ${diff.confidenceChanges.slice(0, 3).map((c) => `${c.label} ${c.from.toFixed(2)} → ${c.to.toFixed(2)}`).join(", ")}`
                    : ""}
                  {diff.evidenceDelta ? ` · evidence ${diff.evidenceDelta > 0 ? "+" : ""}${diff.evidenceDelta}` : ""}
                  {diff.previousScore != null && match ? ` · coverage ${diff.previousScore} → ${match.score}` : ""}
                </p>
              )}
            </div>
          )}

          <div className="trace-block">
            <h3 className="fit-title">What the engine did</h3>
            <ol className="trace-list">
              {(result.tool_trace ?? []).map((step) => (
                <li key={step.tool} className={step.status === "success" ? "trace-item" : "trace-item failed"}>
                  <span className="trace-check" aria-hidden="true">{step.status === "success" ? "✓" : "!"}</span>
                  <span className="trace-tool">{step.tool.replaceAll("_", " ")}</span>
                  <span className="trace-summary">{step.summary}</span>
                </li>
              ))}
            </ol>
            <details className="intel-verify">
              <summary>
                Verification checks
                {verification.status === "passed_with_warnings" ? ` (${verification.warnings?.length ?? 0} warning(s))` : ""}
              </summary>
              <ul>
                {(verification.checks ?? []).map((check, i) => (
                  <li key={`${check.check}-${i}`} className={check.passed ? "" : `check-${check.severity}`}>
                    {check.passed ? "✓" : check.severity === "warning" ? "!" : "✗"} {check.check}
                    {!check.passed && check.detail ? ` (${check.detail})` : ""}
                  </li>
                ))}
              </ul>
            </details>
          </div>

          {requirements && (
            <div className="intel-req">
              <h3 className="fit-title">Where the requirements come from</h3>
              <p className="adm-note">
                {requirements.benchmark_listings ?? requirements.listings_considered} benchmark listings for this target
                ({requirements.real_benchmark_listings ?? 0} real, {requirements.synthetic_benchmark_listings ?? 0} demo scenarios)
                from a dated snapshot ({formatDate(Date.parse(requirements.retrieved_at))}).
                {" "}{requirements.freshness}
              </p>
              <p className="adm-note intel-demo-note">
                {requirements.data_scope === "real"
                  ? "Real listings only. No synthetic scenarios are used in this run; a thin family returns insufficient instead of a relaxed sample."
                  : "This demonstration combines real public listings with clearly identified synthetic job scenarios. Synthetic scenarios show the workflow without claiming available vacancies or market demand. Results are illustrative patterns, not market statistics."}
              </p>
              <p className="adm-note">
                Sample: {requirements.scope}. {requirements.scope_note} {summaryCount(requirements.geography_counts)}
                {" "}{summaryCount(requirements.seniority_counts, "seniority")}
                {" "}{summaryCount(requirements.audit?.employment_type_counts, "employment type")}
              </p>
              <div className="req-chips">
                {(requirements.required ?? []).map((req) => (
                  <span key={req.conceptId} className="intel-chip essential" title={req.evidence}>
                    {req.label} · required: {req.requiredReal} real + {req.requiredSynthetic} demo
                  </span>
                ))}
                {(requirements.preferred ?? []).map((req) => (
                  <span key={req.conceptId} className="intel-chip" title={req.evidence}>
                    {req.label} · preferred: {req.preferredReal} real + {req.preferredSynthetic} demo
                  </span>
                ))}
                {(requirements.frequent ?? []).map((req) => (
                  <span key={req.conceptId} className="intel-chip frequent" title={req.evidence}>
                    {req.label} · mentioned: {req.realListings} real + {req.syntheticListings} demo
                  </span>
                ))}
              </div>
              {(requirements.baseline ?? []).length > 0 && (
                <p className="adm-note">
                  {requirements.baseline.length} platform baseline goal(s) are labelled assumptions, not market claims.
                </p>
              )}
            </div>
          )}

          {(result.gaps ?? []).length > 0 && (
            <div className="intel-gaps">
              <h3 className="fit-title">Gaps and evidence</h3>
              <ul className="gap-list">
              {(result.gaps ?? []).map((gap) => (
                <li key={gap.conceptId} className={`gap-row ${gap.status}`}>
                  <div className="gap-main">
                    <span className="gap-label">{gap.label}</span>
                    <span className={`gap-status ${gap.status}`}>{STATUS_LABEL[gap.status] ?? gap.status}</span>
                    <span className="gap-req">
                      {gap.requirement}{gap.illustrative ? " · demo scenario" : ""}
                    </span>
                  </div>
                  <p className="gap-why">
                    {gap.mastery} → {gap.goal} goal. {gap.why}
                  </p>
                  {gap.sources?.length > 0 && (
                    <details className="gap-sources">
                      <summary>Source listings</summary>
                      <ul>
                        {gap.sources.map((src) => (
                          <li key={src.url || `${gap.conceptId}-${src.title}`}>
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
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </div>
          )}

          {plan && (
            <div className="intel-plan">
              <h3 className="fit-title">Your next steps</h3>
              <ol className="plan-list">
                {plan.steps.map((step) => (
                  <li key={step.conceptId} className="plan-step">
                    <span className="plan-num">{step.order}</span>
                    <div className="plan-body">
                      <div className="plan-head">
                        <strong>{step.label}</strong>
                        <span className="plan-weeks">~{step.weeks} week{step.weeks === 1 ? "" : "s"}</span>
                      </div>
                      <p className="adm-note">
                        {step.mastery} → {step.goal} · {step.requirement}
                        {step.illustrative ? " · demo scenario" : ""} · {step.why}
                      </p>
                      <p className="plan-action">{step.action}</p>
                      <p className="adm-note">{step.objective}</p>
                      <details className="plan-detail">
                        <summary>Expected output and completion check</summary>
                        <p className="adm-note">{step.expected_output}</p>
                        <p className="adm-note">{step.completion_check}</p>
                        {(step.sources ?? []).length > 0 && (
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
                      <button type="button" className="text-link" onClick={() => practiceTarget(step)}>
                        {step.tab === "interview" ? "Practise in Interview →" : "Practise in Academics →"}
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
              <p className="adm-note">{plan.estimate_note} {plan.replan_note}</p>
            </div>
          )}

          {practice && (
            <div className="intel-next">
              <div>
                <span className="control-label">Next activity</span>
                <p className="intel-next-label">{practice.label}</p>
                <p className="adm-note">{practice.activity}</p>
              </div>
              <button
                type="button"
                className="btn-primary"
                onClick={() => (practice.tab === "interview" ? onNavigate?.("interview") : onPracticeConcept?.(practice.conceptId))}
              >
                Start {practice.label}
              </button>
            </div>
          )}

          {resume && resume.claims?.length > 0 && (
            <div className="intel-resume-block">
              <h3 className="fit-title">Claims found in your resume</h3>
              <ul className="claim-list">
                {resume.claims.map((claim) => (
                  <li key={claim.conceptId}>
                    <span className="claim-skill">{claim.label}</span>
                    <span className="claim-status">{claim.evidenceStatus.replaceAll("_", " ")}</span>
                    <p className="claim-excerpt">“{claim.excerpt}”</p>
                  </li>
                ))}
              </ul>
              <div className="claim-actions">
                <button type="button" className="btn-primary" onClick={applyClaims}>
                  Add claims to evidence ledger
                </button>
                <span className="adm-note">Claim records only. Mastery does not move until an assessment backs them.</span>
              </div>
              {applyNote && <p className="adm-note">{applyNote}</p>}
            </div>
          )}

          {result.evidence_references?.length > 0 && (
            <details className="intel-refs">
              <summary>Source references ({result.evidence_references.length})</summary>
              <ul>
                {result.evidence_references.map((ref) => (
                  <li key={ref.url || `${ref.label}-${ref.scenario_note || ""}`}>
                    {ref.synthetic ? (
                      <>
                        <strong>{ref.label}</strong> · Demo scenario
                        {ref.scenario_note ? `: ${ref.scenario_note}` : ""}
                      </>
                    ) : (
                      <a href={ref.url} target="_blank" rel="noreferrer">{ref.label}</a>
                    )}
                    {ref.company ? ` · ${ref.company}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
