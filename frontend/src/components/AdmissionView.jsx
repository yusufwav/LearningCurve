import { useEffect, useMemo, useState } from "react";
import { CONCEPTS, TARGETS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { applyDiagnostic, scoreDiagnostic, selectDiagnosticQuestions } from "../lib/diagnostic.js";

const STREAMS = ["BTech CSE", "BTech IT", "BTech ECE", "BTech Mechanical", "BTech Civil", "Other engineering"];
const MEDIUMS = ["english", "hindi", "other"];

const numOrNull = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export default function AdmissionView({ profile, setProfile, onTargetChange, onSeeOverview }) {
  const [stage, setStage] = useState("intake");
  const [form, setForm] = useState(() => ({
    name: profile.name ?? "",
    stream: profile.stream ?? "BTech CSE",
    year: String(profile.year ?? 2),
    cgpa: profile.cgpa ?? "",
    arrears: profile.arrears ?? "",
    attendance: profile.attendance ?? "",
    priorPercent: profile.priorPercent ?? "",
    studyHoursWeek: profile.studyHoursWeek ?? "",
    onTimeRatioPct: profile.onTimeRatio != null ? Math.round(profile.onTimeRatio * 100) : "",
    internetAccess: profile.context?.internetAccess == null ? "" : String(profile.context.internetAccess),
    tuition: profile.context?.tuition == null ? "" : String(profile.context.tuition),
    medium: profile.context?.medium ?? "english",
    commuteMinutes: profile.context?.commuteMinutes ?? "",
  }));
  const [answers, setAnswers] = useState({});
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState(null);
  const [preMastery, setPreMastery] = useState(null); // snapshot before applying diagnostic
  const [grown, setGrown] = useState(false);

  // Amber impression bars grow ~1s after results appear (immediately if reduced motion).
  useEffect(() => {
    if (stage !== "done" || !preMastery || grown) return undefined;
    const t = window.setTimeout(() => setGrown(true), 1000);
    return () => window.clearTimeout(t);
  }, [stage, preMastery, grown]);

  const questions = useMemo(() => selectDiagnosticQuestions(2), []);
  const question = questions[index];

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const saveIntake = () => {
    setProfile((prev) => ({
      ...prev,
      name: form.name.trim() || prev.name,
      stream: form.stream,
      year: Math.max(1, Math.floor(numOrNull(form.year) ?? 1)),
      cgpa: numOrNull(form.cgpa),
      arrears: numOrNull(form.arrears),
      attendance: numOrNull(form.attendance) ?? prev.attendance,
      priorPercent: numOrNull(form.priorPercent),
      studyHoursWeek: numOrNull(form.studyHoursWeek),
      onTimeRatio: (() => { const n = numOrNull(form.onTimeRatioPct); return n === null ? null : Math.min(1, Math.max(0, n / 100)); })(),
      context: {
        internetAccess: form.internetAccess === "" ? null : form.internetAccess === "true",
        tuition: form.tuition === "" ? null : form.tuition === "true",
        medium: form.medium || null,
        commuteMinutes: numOrNull(form.commuteMinutes),
      },
    }));
    setStage("quiz");
    setIndex(0);
  };

  const finish = () => {
    // Snapshot proven levels BEFORE applying — the white "before" bars.
    const pre = Object.fromEntries(CONCEPTS.map((c) => [c.id, getConcept(profile, c.id).mastery]));
    setPreMastery(pre);
    setGrown(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
    const scored = scoreDiagnostic(questions, answers);
    setResults(scored);
    setProfile((prev) => applyDiagnostic(prev, questions, answers));
    setStage("done");
  };

  const fitRows = useMemo(() => {
    if (stage !== "done") return [];
    return Object.entries(TARGETS)
      .map(([key, t]) => {
        const deficits = Object.entries(t.conceptTargets ?? {}).map(([cid, goal]) =>
          Math.max(0, goal - getConcept(profile, cid).mastery)
        );
        const avgDeficit = deficits.length ? Math.round(deficits.reduce((s, v) => s + v, 0) / deficits.length) : 0;
        return { key, label: t.label, avgDeficit };
      })
      .sort((a, b) => a.avgDeficit - b.avgDeficit);
  }, [stage, profile]);

  if (stage === "quiz" && question) {
    const progress = Math.round(((index + 1) / questions.length) * 100);
    return (
      <section className="card admission-card">
        <span className="eyebrow">Starter check</span>
        <h2 className="adm-title">A few quick questions</h2>
        <p className="adm-sub">
          Question {index + 1} of {questions.length} — no marks, this just sketches your starting point.
        </p>
        <div className="quiz-progress" aria-hidden="true">
          <i style={{ width: `${progress}%` }} />
        </div>

        <div className="quiz-question">
          <p className="quiz-concept">{CONCEPTS.find((c) => c.id === question.conceptId)?.label}</p>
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
        </div>

        <div className="quiz-nav">
          <button
            type="button"
            className="btn-ghost"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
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
              onClick={finish}
            >
              See my starting point
            </button>
          )}
        </div>
      </section>
    );
  }

  if (stage === "done" && results) {
    return (
      <section className="card admission-card">
        <span className="eyebrow">Your starting point</span>
        <div className="result-head">
          <div>
            <h2 className="adm-title">Here's your first snapshot</h2>
            <p className="adm-sub">Your skill map has been updated — have a look at Overview any time.</p>
          </div>
          <div className="result-score" aria-label={`Diagnostic score ${results.percent} out of 100`}>
            <strong>{results.percent}</strong>
            <span>/ 100</span>
          </div>
        </div>
        <p className="result-line">
          You got {results.correct} of {results.total} right. This is a starting sketch, not a verdict —
          your map will keep updating as you practise.
        </p>

        <div className="result-list">
          {CONCEPTS.map(({ id, label }) => {
            const r = results.perConcept[id];
            if (!r) return null;
            return (
              <div className="result-row" key={id}>
                <span>{label}</span>
                <span className="result-count">{r.correct}/{r.total}</span>
              </div>
            );
          })}
        </div>

        {preMastery && (
          <div className="compare-box">
            <h3 className="fit-title">How you came across</h3>
            <p className="adm-sub">
              White is your level before the quiz. Yellow is the impression from these questions —
              roughly, only 2 per topic.
            </p>
            <div className="compare-list">
              {CONCEPTS.map(({ id, label }) => {
                const r = results.perConcept[id];
                if (!r) return null;
                const est = Math.round((r.correct / r.total) * 100);
                const pre = preMastery[id] ?? 0;
                return (
                  <div className="imp-row" key={id}>
                    <span className="imp-label">{label}</span>
                    <div className="imp-track" role="img"
                         aria-label={`${label}: before ${pre} out of 100, quiz impression ${est} out of 100`}>
                      <i className="imp-white" style={{ width: `${pre}%` }} />
                      <i className="imp-amber" style={{ width: grown ? `${est}%` : "0%" }} />
                    </div>
                    <span className="imp-nums">{pre} → {est}</span>
                  </div>
                );
              })}
            </div>
            {(() => {
              const diffs = CONCEPTS.map(({ id }) => {
                const r = results.perConcept[id];
                const est = r ? Math.round((r.correct / r.total) * 100) : 0;
                return est - (preMastery[id] ?? 0);
              });
              const ahead = diffs.filter((d) => d >= 20).length;
              const behind = diffs.filter((d) => d <= -20).length;
              const msg = ahead && behind
                ? "Mixed picture: in some topics you came across stronger than your level, in others your knowledge didn't surface yet. Both gaps shrink with practice."
                : ahead
                  ? "In a few topics you came across stronger than your saved level — great for interviews. Practice will make the white bar catch up."
                  : behind
                    ? "In a few topics you know more than this quiz showed. Practising explaining out loud will help it come out under pressure."
                    : "What you showed and what you've built are close — a solid starting picture.";
              return <p className="impression-note">{msg}</p>;
            })()}
          </div>
        )}

        <h3 className="fit-title">Which direction fits you best right now?</h3>
        <p className="adm-sub">Based on how far each goal is from where you stand today (smaller gap = closer fit).</p>
        <div className="fit-list">
          {fitRows.map((row, i) => (
            <div className="fit-row" key={row.key}>
              <span className="fit-label">
                {row.label}
                {i === 0 && <span className="fit-best">closest fit</span>}
              </span>
              <span className="fit-gap">gap {row.avgDeficit} pts</span>
              <button type="button" className="btn-ghost" onClick={() => onTargetChange(row.key)}>
                Aim for this
              </button>
            </div>
          ))}
        </div>

        <div className="quiz-nav">
          <button type="button" className="btn-ghost" onClick={() => { setStage("intake"); setAnswers({}); setIndex(0); setPreMastery(null); setGrown(false); }}>
            Edit my details
          </button>
          <button type="button" className="btn-primary" onClick={onSeeOverview}>
            See my skill map
          </button>
        </div>
      </section>
    );
  }

  // intake stage
  const field = (label, node) => (
    <label className="adm-field">
      <span>{label}</span>
      {node}
    </label>
  );
  return (
    <section className="card admission-card">
      <span className="eyebrow">Admission check-in</span>
      <h2 className="adm-title">Where you're starting from</h2>
      <p className="adm-sub">
        A few quick details and a short starter quiz. This only sketches your starting point —
        it never decides anything for you.
      </p>

      <div className="intake-grid">
        {field("Your name", <input value={form.name} onChange={setField("name")} placeholder="e.g. Priya Sharma" />)}
        {field("Course / stream", (
          <select value={form.stream} onChange={setField("stream")}>
            {STREAMS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        ))}
        {field("Year of study", (
          <select value={form.year} onChange={setField("year")}>
            {[1, 2, 3, 4].map((y) => <option key={y} value={String(y)}>Year {y}</option>)}
          </select>
        ))}
        {field("CGPA (out of 10)", <input type="number" min="0" max="10" step="0.1" value={form.cgpa} onChange={setField("cgpa")} placeholder="e.g. 6.4" />)}
        {field("Backlogs right now", <input type="number" min="0" step="1" value={form.arrears} onChange={setField("arrears")} placeholder="0" />)}
        {field("Attendance (%)", <input type="number" min="0" max="100" value={form.attendance} onChange={setField("attendance")} placeholder="e.g. 58" />)}
        {field("12th / prior marks (%)", <input type="number" min="0" max="100" value={form.priorPercent} onChange={setField("priorPercent")} placeholder="e.g. 71" />)}
        {field("Study hours per week", <input type="number" min="0" max="60" value={form.studyHoursWeek} onChange={setField("studyHoursWeek")} placeholder="e.g. 5" />)}
        {field("Assignments on time (%)", <input type="number" min="0" max="100" value={form.onTimeRatioPct} onChange={setField("onTimeRatioPct")} placeholder="e.g. 62" />)}
        {field("Internet access at home/study place", (
          <select value={form.internetAccess} onChange={setField("internetAccess")}>
            <option value="">Prefer not to say</option>
            <option value="true">Yes</option>
            <option value="false">Not really</option>
          </select>
        ))}
        {field("Taking extra classes / tuition", (
          <select value={form.tuition} onChange={setField("tuition")}>
            <option value="">Prefer not to say</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        ))}
        {field("Comfortable language for learning", (
          <select value={form.medium} onChange={setField("medium")}>
            {MEDIUMS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
          </select>
        ))}
        {field("Commute (minutes each way)", <input type="number" min="0" step="1" value={form.commuteMinutes} onChange={setField("commuteMinutes")} placeholder="e.g. 45" />)}
      </div>

      <div className="quiz-nav">
        <span className="adm-note">Saved on this device only. The next step is a 20-question starter quiz.</span>
        <button type="button" className="btn-primary" onClick={saveIntake}>
          Start the starter quiz
        </button>
      </div>
    </section>
  );
}
