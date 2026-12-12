import { useEffect, useMemo, useRef, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { applyInterviewAnswer, scoreInterviewAnswer, selectInterviewQuestion, weakestConceptForTarget } from "../lib/interview.js";

export default function InterviewView({ profile, setProfile, target }) {
  const defaultConcept = useMemo(
    () => weakestConceptForTarget(profile, target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [conceptId, setConceptId] = useState(defaultConcept);
  const [askedIds, setAskedIds] = useState([]);
  const [question, setQuestion] = useState(() => selectInterviewQuestion(defaultConcept, []));
  const [answerText, setAnswerText] = useState("");
  const [mode, setMode] = useState("typed"); // "typed" | "speech"
  const [recording, setRecording] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { scored, pre, question }
  const [grown, setGrown] = useState(false);
  const startRef = useRef(0);
  const recognitionRef = useRef(null);

  const speechSupported = typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  // Amber impression bar grows ~1s after feedback appears (immediately if reduced motion).
  useEffect(() => {
    if (!lastResult || grown) return undefined;
    const t = window.setTimeout(() => setGrown(true), 1000);
    return () => window.clearTimeout(t);
  }, [lastResult, grown]);

  const pickConcept = (id) => {
    setConceptId(id);
    setQuestion(selectInterviewQuestion(id, []));
    setAskedIds([]);
    setAnswerText("");
    setLastResult(null);
    setGrown(false);
    setMode("typed");
    stopSpeech();
  };

  const nextQuestion = () => {
    if (!question) return;
    const asked = [...askedIds, question.id];
    setAskedIds(asked);
    setQuestion(selectInterviewQuestion(conceptId, asked));
    setAnswerText("");
    setLastResult(null);
    setGrown(false);
    setMode("typed");
  };

  const startSpeech = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      const picked = [...event.results].map((r) => r[0].transcript).join(" ");
      setAnswerText((t) => `${t} ${picked}`.trim());
    };
    rec.onend = () => setRecording(false);
    rec.onerror = () => setRecording(false);
    recognitionRef.current = rec;
    startRef.current = performance.now();
    setAnswerText("");
    setRecording(true);
    try { rec.start(); } catch { setRecording(false); }
  };

  const stopSpeech = () => {
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    recognitionRef.current = null;
    setRecording(false);
  };

  const submit = () => {
    if (!question || !answerText.trim()) return;
    stopSpeech();
    const durationSec = startRef.current ? (performance.now() - startRef.current) / 1000 : 0;
    const scored = scoreInterviewAnswer(answerText, question, { durationSec, mode });
    const pre = getConcept(profile, question.conceptId).mastery;
    setLastResult({ scored, pre, question });
    setGrown(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
    setProfile((prev) => applyInterviewAnswer(prev, question, scored));
  };

  if (!question) return null;
  const conceptLabel = CONCEPTS.find((c) => c.id === conceptId)?.label ?? conceptId;
  const diff = lastResult ? lastResult.scored.score - lastResult.pre : 0;

  return (
    <section className="card interview-card">
      <span className="eyebrow">Interview practice</span>
      <h2 className="adm-title">Calm interview practice</h2>
      <p className="adm-sub">
        One question at a time, focused on what's weakest for your goal. Answer out loud
        if you can — interviews judge what comes out of your mouth, not what's in your head.
      </p>

      <label className="adm-field interview-topic">
        <span>Topic</span>
        <select value={conceptId} onChange={(e) => pickConcept(e.target.value)}>
          {CONCEPTS.map(({ id, label }) => (
            <option key={id} value={id}>{label} · {getConcept(profile, id).mastery}/100 now</option>
          ))}
        </select>
      </label>

      {!lastResult ? (
        <div className="interview-box">
          <p className="quiz-concept">{conceptLabel}</p>
          <h3 className="interview-q">{question.prompt}</h3>
          <p className="source-line">{question.source}</p>

          <div className="quiz-nav interview-mode-row">
            <div className="persona-switch">
              <button
                type="button"
                className={mode === "typed" ? "pill-btn active" : "pill-btn"}
                onClick={() => { stopSpeech(); setMode("typed"); }}
              >
                Type it
              </button>
              <button
                type="button"
                className={mode === "speech" ? "pill-btn active" : "pill-btn"}
                disabled={!speechSupported}
                title={speechSupported ? "Use your microphone" : "Speech recognition isn't available in this browser — typing works the same"}
                onClick={() => setMode("speech")}
              >
                Speak it
              </button>
            </div>
            {mode === "speech" && speechSupported && (
              recording ? (
                <button type="button" className="btn-primary" onClick={stopSpeech}>
                  <span className="rec-dot" aria-hidden="true" /> Listening… tap when done
                </button>
              ) : (
                <button type="button" className="btn-primary" onClick={startSpeech}>
                  Start speaking
                </button>
              )
            )}
          </div>

          <label className="adm-field resume-label">
            <span>{mode === "speech" ? "What you said (you can also type or edit)" : "Your answer"}</span>
            <textarea
              className="resume-textarea interview-answer"
              rows={5}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder={mode === "speech" ? "Tap “Start speaking” and talk through your answer…" : "Type your answer in your own words…"}
            />
          </label>

          <div className="quiz-nav">
            <span className="adm-note">Take your time — aiming for roughly a minute of talking.</span>
            <button type="button" className="btn-primary" disabled={!answerText.trim()} onClick={submit}>
              See how I did
            </button>
          </div>
        </div>
      ) : (
        <div className="interview-feedback" aria-live="polite">
          <div className="impression-box">
            <h3 className="imp-title">How you came across</h3>
            <p className="imp-sub">
              White is your level before this answer. Yellow is the impression from this answer — roughly.
              Interviews mostly see the yellow.
            </p>
            <div className="imp-row">
              <span className="imp-label">{conceptLabel}</span>
              <div
                className="imp-track"
                role="img"
                aria-label={`${conceptLabel}: before ${lastResult.pre} out of 100, answer impression ${lastResult.scored.score} out of 100`}
              >
                <i className="imp-white" style={{ width: `${lastResult.pre}%` }} />
                <i className="imp-amber" style={{ width: grown ? `${lastResult.scored.score}%` : "0%" }} />
              </div>
              <span className="imp-nums">{lastResult.pre} → {lastResult.scored.score}</span>
            </div>
            <p className="impression-note">
              {diff >= 20 &&
                "You came across stronger than your proven level — interviewers will like that. Keep practising so the white bar catches up."}
              {diff <= -20 &&
                "You know more than this answer showed. Practising out loud will help it come out under pressure."}
              {Math.abs(diff) < 20 &&
                "What you showed and what you've built are close — a solid, honest answer."}
            </p>
          </div>

          <div className="feedback-grid">
            <div className="feedback-block">
              <h4>Key points you covered ({lastResult.scored.matched.length}/{lastResult.question.keywords.length})</h4>
              <p className="feedback-covered">
                {lastResult.scored.matched.length ? lastResult.scored.matched.join(", ") : "No key points spotted yet."}
              </p>
              {lastResult.scored.missing.length > 0 && (
                <p className="feedback-missing">Worth adding: {lastResult.scored.missing.join(", ")}</p>
              )}
            </div>
            <div className="feedback-block">
              <h4>How it sounded</h4>
              <p className="feedback-covered">
                {lastResult.scored.wpm != null
                  ? `${lastResult.scored.wpm} words a minute — ${lastResult.scored.wpm < 80 ? "a bit slow, add a little energy" : lastResult.scored.wpm > 170 ? "a bit rushed, slow down" : "a comfortable pace"}.`
                  : "Typed answer — pace isn't scored here. Try “Speak it” to practise delivery."}
              </p>
              <p className="feedback-covered">
                Filler words (um, like…): {lastResult.scored.fillerCount}
                {lastResult.scored.fillerCount > 3 ? " — pauses are fine; try replacing fillers with a short pause." : "."}
              </p>
            </div>
          </div>
          <p className="source-line">{lastResult.question.source}</p>

          <div className="quiz-nav">
            <button type="button" className="btn-ghost" onClick={() => pickConcept(conceptId)}>
              Try another topic
            </button>
            <button type="button" className="btn-primary" onClick={nextQuestion}>
              Next question
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
