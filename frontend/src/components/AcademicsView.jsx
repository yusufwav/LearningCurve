import { useEffect, useMemo, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { applyPractice, practiceQuestionsFor, weakestConceptForTarget } from "../lib/practice.js";
import { scoreDiagnostic } from "../lib/diagnostic.js";
import { academicComponentFromRisk, buildRealModel1Features } from "../lib/features.js";
import { CONCEPT_RESOURCES } from "../lib/daily.js";

const API = "http://localhost:8000";

export default function AcademicsView({ profile, setProfile, target }) {
  const [conceptId, setConceptId] = useState(() => weakestConceptForTarget(profile, target));
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [index, setIndex] = useState(0);
  const [studyHours, setStudyHours] = useState(profile.studyHoursWeek ?? "");
  const [onTimePct, setOnTimePct] = useState(profile.onTimeRatio != null ? Math.round(profile.onTimeRatio * 100) : "");
  const [risk, setRisk] = useState({ state: "idle", data: null });
  const [impression, setImpression] = useState(null); // { pre, estimate, conceptId }
  const [grown, setGrown] = useState(false);

  // Amber impression bar grows ~1s after results appear (immediately if reduced motion,
  // decided at submit time below — the effect only owns the timer).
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
    // Snapshot proven mastery BEFORE applying results — the white bar.
    const pre = getConcept(profile, conceptId).mastery;
    const estimate = scoreDiagnostic(questions, answers).percent;
    setImpression({ pre, estimate, conceptId });
    setGrown(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
    setProfile((prev) => applyPractice(prev, questions, answers));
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
    try {
      const res = await fetch(`${API}/predict-real`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildRealModel1Features(profile)),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setProfile((prev) => ({
        ...prev,
        components: { ...prev.components, academic: academicComponentFromRisk(data.dropout_probability) },
      }));
      setRisk({ state: "done", data });
    } catch {
      setRisk({ state: "error", data: null });
    }
  };

  const riskWords = (band) =>
    band === "high" ? "Worth attention soon" : band === "medium" ? "Keep an eye on this" : "Looking steady";

  return (
    <section className="card academics-card">
      <span className="eyebrow">Academics</span>
      <h2 className="adm-title">Practise a topic, gently</h2>
      <p className="adm-sub">
        Pick a topic, answer its questions, and your skill map updates straight away.
        No marks, no pressure — just your next step.
      </p>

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
            You got {score.correct} of {score.total} right. Your map has been updated —
            have a look at Overview any time.
          </p>
          {impression && (
            <div className="impression-box">
              <h3 className="imp-title">How you came across</h3>
              <p className="imp-sub">
                White is your level over time. Yellow is the impression from this quiz — roughly.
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
                  "You came across stronger than your foundations yet — great for interviews. Now back the impression up with practice so the white bar catches up."}
                {impression.estimate - impression.pre <= -20 &&
                  "You know more than this quiz showed. Practising explaining out loud will help it come out under pressure."}
                {Math.abs(impression.estimate - impression.pre) < 20 &&
                  "Your impression and your proven level are close — what you show is what you've built."}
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
                  {!ok && <> — answer was: {q.choices[q.answerIndex]}</>}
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
        <h3 className="fit-title" style={{ marginTop: 0 }}>Learn interactively, elsewhere</h3>
        <p className="adm-sub">
          Hand-picked practice sites for {CONCEPTS.find((c) => c.id === conceptId)?.label} — they
          open in a new tab, and your progress here still counts.
        </p>
        <div className="doc-list" style={{ marginTop: 10 }}>
          {(CONCEPT_RESOURCES[conceptId] ?? []).map((r) => (
            <div className="doc-row" key={r.url}>
              <span>
                <a href={r.url} target="_blank" rel="noreferrer" className="resource-link">
                  {r.name} ↗
                </a>
                <span className="claim-terms">
                  {r.blurb} · {r.free ? "Free" : "Free tier / paid"}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="risk-panel">
        <h3 className="fit-title">Study habits &amp; risk check</h3>
        <p className="adm-sub">
          Tell us how you're studying, then check how your first-semester patterns compare
          with 4,424 real university students. This never decides anything for you —
          it's an early heads-up so you can adjust while there's still time.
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
        <div className="quiz-nav">
          <button type="button" className="btn-ghost" onClick={saveHabits}>
            Save habits
          </button>
          <button type="button" className="btn-primary" onClick={checkRisk} disabled={risk.state === "loading"}>
            {risk.state === "loading" ? "Checking…" : "Check my risk"}
          </button>
        </div>

        {risk.state === "error" && (
          <p className="risk-error">
            Couldn't reach the risk checker just now. Your progress is saved on this device —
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
                Chance of struggling to finish based on first-semester patterns of real students.
                Your studies score on the journey card has been updated.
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
          </div>
        )}
      </div>
    </section>
  );
}
