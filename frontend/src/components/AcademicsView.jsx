import { useEffect, useMemo, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { getConcept, recordTestWin } from "../lib/profile.js";
import { applyPractice, practiceQuestionsFor, weakestConceptForTarget } from "../lib/practice.js";
import { scoreDiagnostic } from "../lib/diagnostic.js";
import {
  UCI_DATASET_NOTE,
  academicComponentFromRisk,
  buildRealModel1Features,
  buildRealModel1Provenance,
} from "../lib/features.js";
import { API_BASE } from "../lib/apiBase.js";

const API = API_BASE;

export default function AcademicsView({ profile, setProfile, target, initialConcept = null }) {
  const [conceptId, setConceptId] = useState(() =>
    initialConcept && CONCEPTS.some((c) => c.id === initialConcept)
      ? initialConcept
      : weakestConceptForTarget(profile, target)
  );
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [index, setIndex] = useState(0);
  const [studyHours, setStudyHours] = useState(profile.studyHoursWeek ?? "");
  const [onTimePct, setOnTimePct] = useState(profile.onTimeRatio != null ? Math.round(profile.onTimeRatio * 100) : "");
  const [risk, setRisk] = useState({ state: "idle", data: null });
  const [uciDraft, setUciDraft] = useState(() => ({
    ageAtEnrollment: profile.uciInputs?.ageAtEnrollment ?? "",
    sem1Enrolled: profile.uciInputs?.sem1Enrolled ?? "",
    sem1Approved: profile.uciInputs?.sem1Approved ?? "",
    sem1Evaluations: profile.uciInputs?.sem1Evaluations ?? "",
    sem1WithoutEvaluations: profile.uciInputs?.sem1WithoutEvaluations ?? "",
    sem1Grade: profile.uciInputs?.sem1Grade ?? "",
    admissionGrade: profile.uciInputs?.admissionGrade ?? "",
    prevQualGrade: profile.uciInputs?.prevQualGrade ?? "",
    tuitionUpToDate: profile.uciInputs?.tuitionUpToDate ?? null,
    scholarshipHolder: profile.uciInputs?.scholarshipHolder ?? null,
  }));
  const [impression, setImpression] = useState(null); // { pre, estimate, conceptId }
  const [grown, setGrown] = useState(false);

  // Amber impression bar grows ~1s after results appear (immediately if reduced motion,
  // decided at submit time below, the effect only owns the timer).
  useEffect(() => {
    if (!submitted || !impression || grown) return undefined;
    const t = window.setTimeout(() => setGrown(true), 1000);
    return () => window.clearTimeout(t);
  }, [submitted, impression, grown]);

  const questions = useMemo(() => practiceQuestionsFor(conceptId), [conceptId]);
  const question = questions[index];
  const score = useMemo(() => scoreDiagnostic(questions, answers), [questions, answers]);

  const pickConcept = (id) => {
    setConceptId(id);
    setAnswers({});
    setSubmitted(false);
    setIndex(0);
    setImpression(null);
    setGrown(false);
  };

  const resetPractice = () => {
    setAnswers({});
    setSubmitted(false);
    setIndex(0);
    setImpression(null);
    setGrown(false);
  };

  const submitPractice = () => {
    // Snapshot proven mastery BEFORE applying results, the white bar.
    const pre = getConcept(profile, conceptId).mastery;
    const estimate = scoreDiagnostic(questions, answers).percent;
    setImpression({ pre, estimate, conceptId });
    setGrown(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
    setProfile((prev) => {
      const next = applyPractice(prev, questions, answers);
      return estimate >= 80 ? recordTestWin(next, "practice") : next;
    });
    setSubmitted(true);
  };

  const saveHabits = () => {
    const hours = Number(studyHours);
    const pct = Number(onTimePct);
    setProfile((prev) => ({
      ...prev,
      studyHoursWeek: studyHours === "" || !Number.isFinite(hours) ? null : Math.min(60, Math.max(0, hours)),
      onTimeRatio: onTimePct === "" || !Number.isFinite(pct) ? null : Math.min(1, Math.max(0, pct / 100)),
    }));
  };

  const checkRisk = async () => {
    setRisk({ state: "loading", data: null });
    const numberOrNull = (v) => {
      if (v === "" || v == null) return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const mergedInputs = {
      ageAtEnrollment: numberOrNull(uciDraft.ageAtEnrollment),
      sem1Enrolled: numberOrNull(uciDraft.sem1Enrolled),
      sem1Approved: numberOrNull(uciDraft.sem1Approved),
      sem1Evaluations: numberOrNull(uciDraft.sem1Evaluations),
      sem1WithoutEvaluations: numberOrNull(uciDraft.sem1WithoutEvaluations),
      sem1Grade: numberOrNull(uciDraft.sem1Grade),
      admissionGrade: numberOrNull(uciDraft.admissionGrade),
      prevQualGrade: numberOrNull(uciDraft.prevQualGrade),
      tuitionUpToDate: uciDraft.tuitionUpToDate,
      scholarshipHolder: uciDraft.scholarshipHolder,
    };
    const mergedProfile = { ...profile, uciInputs: mergedInputs };
    const payload = buildRealModel1Features(mergedProfile);
    if (!payload) {
      setRisk({ state: "missing", data: null });
      return;
    }
    setProfile((prev) => ({ ...prev, uciInputs: mergedInputs }));
    try {
      const res = await fetch(`${API}/predict-real`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setProfile((prev) => ({
        ...prev,
        components: { ...prev.components, academic: academicComponentFromRisk(data.dropout_probability) },
      }));
      setRisk({ state: "done", data, provenance: buildRealModel1Provenance(mergedProfile) });
    } catch {
      setRisk({ state: "error", data: null });
    }
  };

  const draftComplete =
    [uciDraft.ageAtEnrollment, uciDraft.admissionGrade, uciDraft.prevQualGrade,
      uciDraft.sem1Enrolled, uciDraft.sem1Approved, uciDraft.sem1Evaluations,
      uciDraft.sem1WithoutEvaluations, uciDraft.sem1Grade]
      .every((v) => v !== "" && v != null && Number.isFinite(Number(v))) &&
    typeof uciDraft.tuitionUpToDate === "boolean" &&
    typeof uciDraft.scholarshipHolder === "boolean";

  const riskWords = (band) =>
    band === "high" ? "Worth attention soon" : band === "medium" ? "Keep an eye on this" : "Looking steady";

  return (
    <section className="card academics-card">
      <span className="eyebrow">Academics</span>
      <h2 className="adm-title">Practise a topic, gently</h2>
      <p className="adm-sub">Pick a topic and answer its questions. Your skill map updates as you go.</p>

      <div className="concept-grid" role="group" aria-label="Choose a topic to practise">
        {CONCEPTS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={id === conceptId ? "concept-chip selected" : "concept-chip"}
            aria-pressed={id === conceptId}
            onClick={() => pickConcept(id)}
          >
            {label}
            <small>{getConcept(profile, id).mastery}/100 now</small>
          </button>
        ))}
      </div>

      {!submitted && question && (
        <div className="quiz-question practice-quiz">
          <p className="quiz-concept">
            {CONCEPTS.find((c) => c.id === conceptId)?.label} · question {index + 1} of {questions.length}
          </p>
          <h3>{question.prompt}</h3>
          <div className="choices">
            {question.choices.map((choice, i) => (
              <button
                key={choice}
                type="button"
                className={answers[question.id] === i ? "choice-btn selected" : "choice-btn"}
                aria-pressed={answers[question.id] === i}
                onClick={() => setAnswers((a) => ({ ...a, [question.id]: i }))}
              >
                {choice}
              </button>
            ))}
          </div>
          <div className="quiz-nav">
            <button type="button" className="btn-ghost" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>
              Back
            </button>
            {index < questions.length - 1 ? (
              <button
                type="button"
                className="btn-primary"
                disabled={answers[question.id] === undefined}
                onClick={() => setIndex((i) => i + 1)}
              >
                Next question
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                disabled={answers[question.id] === undefined}
                onClick={submitPractice}
              >
                See how I did
              </button>
            )}
          </div>
        </div>
      )}

      {submitted && (
        <div className="practice-review">
          <p className="result-line">
            You got {score.correct} of {score.total} right. Your map has been updated ,
            have a look at Overview any time.
          </p>
          {impression && (
            <div className="impression-box">
              <h3 className="imp-title">How you came across</h3>
              <p className="imp-sub">
                White is your level over time. Yellow is the impression from this quiz, roughly.
                Interviews mostly see the yellow.
              </p>
              <div className="imp-row">
                <span className="imp-label">{CONCEPTS.find((c) => c.id === impression.conceptId)?.label}</span>
                <div
                  className="imp-track"
                  role="img"
                  aria-label={`${CONCEPTS.find((c) => c.id === impression.conceptId)?.label}: proven level ${impression.pre} out of 100, quiz impression ${impression.estimate} out of 100`}
                >
                  <i className="imp-white" style={{ width: `${impression.pre}%` }} />
                  <i
                    className="imp-amber"
                    style={{ width: grown ? `${impression.estimate}%` : "0%" }}
                  />
                </div>
                <span className="imp-nums">{impression.pre} → {impression.estimate}</span>
              </div>
              <p className="impression-note">
                {impression.estimate - impression.pre >= 20 &&
                  "You came across stronger than your foundations yet, great for interviews. Now back the impression up with practice so the white bar catches up."}
                {impression.estimate - impression.pre <= -20 &&
                  "You know more than this quiz showed. Practising explaining out loud will help it come out under pressure."}
                {Math.abs(impression.estimate - impression.pre) < 20 &&
                  "Your impression and your proven level are close, what you show is what you've built."}
              </p>
            </div>
          )}
          {questions.map((q) => {
            const chosen = answers[q.id];
            const ok = chosen === q.answerIndex;
            return (
              <div key={q.id} className={`review-item ${ok ? "correct" : "wrong"}`}>
                <p className="review-prompt">{q.prompt}</p>
                <p className="review-answer">
                  <span className="review-mark">{ok ? "✓ Right" : "✗ Not quite"}</span>
                  {!ok && <>, answer was: {q.choices[q.answerIndex]}</>}
                </p>
                <p className="review-explain">{q.explanation}</p>
              </div>
            );
          })}
          <div className="quiz-nav">
            <button
              type="button"
              className="btn-ghost"
              onClick={resetPractice}
            >
              Practise again
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={resetPractice}
            >
              Pick another topic
            </button>
          </div>
        </div>
      )}

      <div className="risk-panel">
        <h3 className="fit-title">Study habits &amp; risk check</h3>
        <p className="adm-sub">
          How your study patterns compare with 4,424 real students. An early heads-up only.
        </p>
        <div className="intake-grid habits-grid">
          <label className="adm-field">
            <span>Study hours per week</span>
            <input type="number" min="0" max="60" value={studyHours} onChange={(e) => setStudyHours(e.target.value)} placeholder="e.g. 5" />
          </label>
          <label className="adm-field">
            <span>Assignments on time (%)</span>
            <input type="number" min="0" max="100" value={onTimePct} onChange={(e) => setOnTimePct(e.target.value)} placeholder="e.g. 62" />
          </label>
        </div>

        <details className="uci-inputs" open={!draftComplete}>
          <summary>First-semester inputs for the real-data check</summary>
          <p className="adm-note">
            These are the exact fields the UCI model was trained on. We ask instead of guessing,
            so the risk number is not built on invented data. The UCI dataset is from Portuguese
            higher education; it is a research check, not an India-calibrated prediction.
          </p>
          <div className="intake-grid">
            <label className="adm-field">
              <span>Age at enrolment</span>
              <input
                type="number" min="16" max="80"
                value={uciDraft.ageAtEnrollment}
                onChange={(e) => setUciDraft((d) => ({ ...d, ageAtEnrollment: e.target.value }))}
                placeholder="e.g. 19"
              />
            </label>
            <label className="adm-field">
              <span>Admission grade (0–200)</span>
              <input
                type="number" min="0" max="200"
                value={uciDraft.admissionGrade}
                onChange={(e) => setUciDraft((d) => ({ ...d, admissionGrade: e.target.value }))}
                placeholder="e.g. 142"
              />
            </label>
            <label className="adm-field">
              <span>Previous qualification grade (0–200)</span>
              <input
                type="number" min="0" max="200"
                value={uciDraft.prevQualGrade}
                onChange={(e) => setUciDraft((d) => ({ ...d, prevQualGrade: e.target.value }))}
                placeholder="e.g. 142"
              />
            </label>
            <label className="adm-field">
              <span>Semester units enrolled</span>
              <input
                type="number" min="0" max="60"
                value={uciDraft.sem1Enrolled}
                onChange={(e) => setUciDraft((d) => ({ ...d, sem1Enrolled: e.target.value }))}
                placeholder="e.g. 6"
              />
            </label>
            <label className="adm-field">
              <span>Semester units approved</span>
              <input
                type="number" min="0" max="60"
                value={uciDraft.sem1Approved}
                onChange={(e) => setUciDraft((d) => ({ ...d, sem1Approved: e.target.value }))}
                placeholder="e.g. 5"
              />
            </label>
            <label className="adm-field">
              <span>Semester evaluations received</span>
              <input
                type="number" min="0" max="100"
                value={uciDraft.sem1Evaluations}
                onChange={(e) => setUciDraft((d) => ({ ...d, sem1Evaluations: e.target.value }))}
                placeholder="e.g. 78"
              />
            </label>
            <label className="adm-field">
              <span>Units without evaluations</span>
              <input
                type="number" min="0" max="60"
                value={uciDraft.sem1WithoutEvaluations}
                onChange={(e) => setUciDraft((d) => ({ ...d, sem1WithoutEvaluations: e.target.value }))}
                placeholder="e.g. 1"
              />
            </label>
            <label className="adm-field">
              <span>First-semester grade (UCI 0–20 scale)</span>
              <input
                type="number" min="0" max="20" step="0.1"
                value={uciDraft.sem1Grade}
                onChange={(e) => setUciDraft((d) => ({ ...d, sem1Grade: e.target.value }))}
                placeholder="e.g. 12.8"
              />
              <small className="adm-hint">
                Enter the grade on this scale directly. It is not converted from a 10-point CGPA.
              </small>
            </label>
            <label className="adm-field">
              <span>Tuition up to date</span>
              <select
                value={uciDraft.tuitionUpToDate === null ? "" : uciDraft.tuitionUpToDate ? "yes" : "no"}
                onChange={(e) => setUciDraft((d) => ({
                  ...d,
                  tuitionUpToDate: e.target.value === "" ? null : e.target.value === "yes",
                }))}
              >
                <option value="">Not answered</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
            <label className="adm-field">
              <span>Scholarship holder</span>
              <select
                value={uciDraft.scholarshipHolder === null ? "" : uciDraft.scholarshipHolder ? "yes" : "no"}
                onChange={(e) => setUciDraft((d) => ({
                  ...d,
                  scholarshipHolder: e.target.value === "" ? null : e.target.value === "yes",
                }))}
              >
                <option value="">Not answered</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </label>
          </div>
        </details>

        <div className="quiz-nav">
          <button type="button" className="btn-ghost" onClick={saveHabits}>
            Save habits
          </button>
          <button type="button" className="btn-primary" onClick={checkRisk} disabled={risk.state === "loading"}>
            {risk.state === "loading" ? "Checking…" : "Check my risk"}
          </button>
        </div>

        {risk.state === "missing" && (
          <p className="risk-error">
            Fill in the first-semester inputs above first. Without them the real-data model has nothing honest to score.
          </p>
        )}
        {risk.state === "error" && (
          <p className="risk-error">
            Couldn't reach the risk checker just now. Your progress is saved on this device ,
            try again when the backend is on (Overview shows Connected/Offline at the top).
          </p>
        )}
        {risk.state === "done" && risk.data && (
          <div className="risk-result" aria-live="polite">
            <div className="risk-head">
              <div>
                <p className="risk-big">{Math.round(risk.data.dropout_probability * 100)}%</p>
                <p className="risk-words">{riskWords(risk.data.risk_band)}</p>
              </div>
              <p className="risk-note">
                A first-semester pattern check from the UCI research dataset. {UCI_DATASET_NOTE}
                {" "}Your studies score on the journey card has been updated.
              </p>
            </div>
            <div className="risk-drivers">
              {risk.data.drivers.map((d) => (
                <div className="result-row" key={d.factor}>
                  <span>{d.factor}</span>
                  <span className="result-count">{d.value}</span>
                </div>
              ))}
            </div>
            {risk.provenance?.length > 0 && (
              <details className="risk-provenance">
                <summary>Model inputs and where they come from</summary>
                <ul>
                  {risk.provenance.map((p) => (
                    <li key={p.field}>
                      <span className="prov-label">{p.label}</span>
                      <span className="prov-value">{String(p.value)}</span>
                      <span className={`prov-kind ${p.kind}`}>{p.kind}</span>
                    </li>
                  ))}
                </ul>
                <p className="adm-note">
                  Collected fields come from your intake. Derived fields are computed from them and labelled.
                  Nothing is silently defaulted, and your CGPA is never converted into a UCI grade.
                </p>
              </details>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
