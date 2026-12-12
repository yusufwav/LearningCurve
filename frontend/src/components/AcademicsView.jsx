import { useMemo, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { applyPractice, practiceQuestionsFor, weakestConceptForTarget } from "../lib/practice.js";
import { scoreDiagnostic } from "../lib/diagnostic.js";
import { academicComponentFromRisk, buildRealModel1Features } from "../lib/features.js";

const API = "http://localhost:8000";

export default function AcademicsView({ profile, setProfile, target }) {
  const [conceptId, setConceptId] = useState(() => weakestConceptForTarget(profile, target));
  const [answers, setAnswers] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [index, setIndex] = useState(0);
  const [studyHours, setStudyHours] = useState(profile.studyHoursWeek ?? "");
  const [onTimePct, setOnTimePct] = useState(profile.onTimeRatio != null ? Math.round(profile.onTimeRatio * 100) : "");
  const [risk, setRisk] = useState({ state: "idle", data: null });

  const questions = useMemo(() => practiceQuestionsFor(conceptId), [conceptId]);
  const question = questions[index];
  const score = useMemo(() => scoreDiagnostic(questions, answers), [questions, answers]);

  const pickConcept = (id) => {
    setConceptId(id);
    setAnswers({});
    setSubmitted(false);
    setIndex(0);
  };

  const submitPractice = () => {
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
              onClick={() => { setAnswers({}); setSubmitted(false); setIndex(0); }}
            >
              Practise again
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => { setAnswers({}); setSubmitted(false); setIndex(0); }}
            >
              Pick another topic
            </button>
          </div>
        </div>
      )}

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
