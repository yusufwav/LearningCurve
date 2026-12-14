import { useEffect, useMemo, useRef, useState } from "react";
import { CONCEPTS } from "../lib/data.js";
import { getConcept, recordTestWin } from "../lib/profile.js";
import { anchorJudgeScore, applyHardCaps, applyInterviewAnswer, resolveInterviewConcept, scoreInterviewAnswer, selectInterviewQuestion, weakestConceptForTarget } from "../lib/interview.js";
import { computeDeliveryMetrics, describeDelivery } from "../lib/voiceMetrics.js";
import { clearByokConfig, DECISION_PRESETS, judgeAnswer, loadByokConfig, saveByokConfig } from "../lib/aiJudge.js";
import DayInLife from "./DayInLife.jsx";

function estimatePitch(buf, sampleRate) {
  const step = 2;
  const n = Math.floor(buf.length / step);
  const sr = sampleRate / step;
  let energy = 0;
  for (let i = 0; i < n; i++) { const v = buf[i * step]; energy += v * v; }
  if (energy <= 0) return null;
  const minLag = Math.floor(sr / 400);
  const maxLag = Math.min(n - 1, Math.floor(sr / 50));
  let bestLag = -1;
  let bestCorr = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i < n - lag; i++) corr += buf[i * step] * buf[(i + lag) * step];
    corr /= energy;
    if (corr > bestCorr) { bestCorr = corr; bestLag = lag; }
  }
  return bestCorr >= 0.35 && bestLag > 0 ? sr / bestLag : null;
}

export default function InterviewView({ profile, setProfile, target, targetKey, initialConcept = null }) {
  const defaultConcept = useMemo(
    () => weakestConceptForTarget(profile, target),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [conceptId, setConceptId] = useState(() => resolveInterviewConcept(initialConcept, defaultConcept));
  const [askedIds, setAskedIds] = useState([]);
  const [question, setQuestion] = useState(() => selectInterviewQuestion(defaultConcept, []));
  const [answerText, setAnswerText] = useState("");
  const [mode, setMode] = useState("typed"); // "typed" | "speech"
  const [recording, setRecording] = useState(false);
  const [lastResult, setLastResult] = useState(null); // { scored, pre, question }
  const [grown, setGrown] = useState(false);
  const startRef = useRef(0);
  const recognitionRef = useRef(null);
  const audioRef = useRef(null); // { ctx, stream, analyser, interval }
  const voiceFramesRef = useRef([]);
  const deliveryRef = useRef(null);
  const wantsRecRef = useRef(false); // user intent: keep listening until they tap stop
  const fatalRecRef = useRef(false); // a fatal SR error happened, don't auto-restart
  const restartTimerRef = useRef(null);
  const restartCountRef = useRef(0);
  const [speechError, setSpeechError] = useState(null);
  const [byokOpen, setByokOpen] = useState(false);
  const [byokDraft, setByokDraft] = useState(
    () =>
      loadByokConfig() ?? {
        baseUrl: "https://openrouter.ai/api/v1",
        model: "",
        apiKey: "",
      }
  );
  const [hasKey, setHasKey] = useState(() => loadByokConfig()?.apiKey != null);
  const [useAi, setUseAi] = useState(() => loadByokConfig()?.apiKey != null);
  const [judging, setJudging] = useState(false);

  // Stop recognition + mic analysis when leaving the view.
  useEffect(
    () => () => {
      wantsRecRef.current = false;
      window.clearTimeout(restartTimerRef.current);
      try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
      const a = audioRef.current;
      if (a) {
        window.clearInterval(a.interval);
        a.stream.getTracks().forEach((t) => t.stop());
        a.ctx.close().catch(() => {});
        audioRef.current = null;
      }
    },
    []
  );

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

  const startSpeech = async () => {
    // Voice-delivery analysis (best-effort): mic stream -> loudness/pitch frames.
    // If the mic is denied, speech recognition below may still work; delivery
    // metrics simply stay unavailable and scoring falls back to content only.
    voiceFramesRef.current = [];
    deliveryRef.current = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      const buf = new Float32Array(2048);
      const interval = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        const rms = Math.sqrt(sum / buf.length);
        voiceFramesRef.current.push({
          rms,
          pitch: rms >= 0.02 ? estimatePitch(buf, ctx.sampleRate) : null,
        });
      }, 100);
      audioRef.current = { ctx, stream, analyser, interval };
    } catch {
      audioRef.current = null;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = "en-IN";
    const FATAL = {
      "not-allowed": "Microphone access was blocked for speech recognition. Allow the mic in your browser's site settings, then try again, or just type your answer.",
      "service-not-allowed": "Speech recognition isn't allowed here. Typing works exactly the same for scoring.",
      "audio-capture": "No working microphone was found. Plug one in, allow mic access, or type your answer.",
      network: "The browser's speech service couldn't be reached (it needs internet). Typing works offline.",
      "service-not-available": "Speech recognition isn't available in this browser right now (Edge/Firefox often can't). Chrome handles it best, or type your answer.",
    };
    rec.onresult = (event) => {
      restartCountRef.current = 0;
      let picked = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) picked += `${event.results[i][0].transcript} `;
      }
      if (picked.trim()) setAnswerText((t) => `${t} ${picked}`.trim());
    };
    rec.onerror = (event) => {
      const code = event?.error ?? "";
      if (Object.hasOwn(FATAL, code)) {
        fatalRecRef.current = true;
        wantsRecRef.current = false;
        setSpeechError(FATAL[code]);
      }
      // "no-speech" / "aborted" are non-fatal: onend below restarts if wanted.
    };
    rec.onend = () => {
      // Chrome/Edge end recognition sessions on their own after a moment of
      // silence even with continuous=true. While the user still wants to
      // record, quietly restart instead of dropping out (budgeted).
      if (wantsRecRef.current && !fatalRecRef.current && recognitionRef.current === rec) {
        restartCountRef.current += 1;
        if (restartCountRef.current > 40) {
          wantsRecRef.current = false;
          setRecording(false);
          setSpeechError("Speech recognition kept stopping on its own. Typing your answer works exactly the same, or try Chrome.");
          return;
        }
        restartTimerRef.current = window.setTimeout(() => {
          try { rec.start(); } catch { /* restart raced; next onend retries */ }
        }, 120);
        return;
      }
      setRecording(false);
    };
    recognitionRef.current = rec;
    wantsRecRef.current = true;
    fatalRecRef.current = false;
    restartCountRef.current = 0;
    setSpeechError(null);
    startRef.current = performance.now();
    setAnswerText("");
    setRecording(true);
    try { rec.start(); } catch { setRecording(false); }
  };

  const stopVoiceAnalysis = () => {
    const a = audioRef.current;
    if (!a) return deliveryRef.current;
    window.clearInterval(a.interval);
    a.stream.getTracks().forEach((t) => t.stop());
    a.ctx.close().catch(() => {});
    audioRef.current = null;
    const metrics = computeDeliveryMetrics(voiceFramesRef.current);
    deliveryRef.current = metrics;
    return metrics;
  };

  const stopSpeech = () => {
    wantsRecRef.current = false;
    window.clearTimeout(restartTimerRef.current);
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    recognitionRef.current = null;
    setRecording(false);
    stopVoiceAnalysis();
  };

  const submit = async () => {
    if (!question || !answerText.trim() || judging) return;
    stopSpeech();
    const durationSec = startRef.current ? (performance.now() - startRef.current) / 1000 : 0;
    const base = scoreInterviewAnswer(answerText, question, { durationSec, mode });
    const deliveryNow = deliveryRef.current;
    // Spoken answers: impression blends content with measured delivery.
    const blendWithDelivery = (contentScore) =>
      deliveryNow?.deliveryScore != null && mode === "speech"
        ? Math.round((contentScore + deliveryNow.deliveryScore) / 2)
        : contentScore;
    let scored = { ...base, score: applyHardCaps(base, blendWithDelivery(base.score)) };
    let judge = null;
    let judgeError = null;
    const cfg = loadByokConfig();
    if (useAi && cfg?.apiKey) {
      setJudging(true);
      try {
        judge = await judgeAnswer(cfg, question, answerText);
        const anchored = anchorJudgeScore(base, judge.score);
        scored = {
          ...base,
          score: applyHardCaps(base, blendWithDelivery(anchored)),
          aiScore: judge.score,
          aiAnchoredScore: anchored,
          aiFeedback: judge.feedback,
          offTopic: base.offTopic || judge.relevant === false,
        };
      } catch (err) {
        judgeError = err?.message ?? "unknown error";
      } finally {
        setJudging(false);
      }
    }
    const pre = getConcept(profile, question.conceptId).mastery;
    setLastResult({ scored, pre, question, answer: answerText, delivery: deliveryNow, judge, judgeError });
    setGrown(Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches));
    setProfile((prev) => {
      const next = applyInterviewAnswer(prev, question, scored);
      return scored.score >= 80 ? recordTestWin(next, "interview") : next;
    });
  };

  if (!question) return null;
  const conceptLabel = CONCEPTS.find((c) => c.id === conceptId)?.label ?? conceptId;
  const diff = lastResult ? lastResult.scored.score - lastResult.pre : 0;

  return (
    <>
    <section className="card interview-card">
      <button
        type="button"
        className={byokOpen ? "byok-gear open" : "byok-gear"}
        onClick={() => setByokOpen((o) => !o)}
        aria-expanded={byokOpen}
        aria-label="AI marking settings (BYOK)"
        title="AI marking settings (BYOK)"
      >
        ⚙
      </button>
      <span className="eyebrow">Interview practice</span>
      <h2 className="adm-title">Calm interview practice</h2>
      <p className="adm-sub">
        One question at a time, on your weakest goal topic. Answer out loud if you can.
      </p>

      <label className="adm-field interview-topic">
        <select aria-label="Practice topic" value={conceptId} onChange={(e) => pickConcept(e.target.value)}>
          {CONCEPTS.map(({ id, label }) => (
            <option key={id} value={id}>{label} · {getConcept(profile, id).mastery}/100 now</option>
          ))}
        </select>
      </label>

      {!lastResult && byokOpen && (
        <div className="byok-panel">
            <div>
              <p className="adm-note" style={{ marginTop: 10, lineHeight: 1.55 }}>
                Bring your own API key (BYOK). Your key is stored in this browser&apos;s local storage
                and is sent only to the provider you choose, directly from this browser. It is not
                sent to the LearningCurve backend. When AI marking is on, your answer or resume text
                goes to that provider for scoring; the provider&apos;s privacy terms apply. Any
                OpenAI-compatible endpoint works, e.g. OpenRouter. Without a key, the built-in
                checklist marker is used.
              </p>
              <div className="byok-presets">
                <span className="adm-note">Decision-model presets:</span>
                {DECISION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn-ghost"
                    title={p.hint}
                    onClick={() =>
                      setByokDraft((d) => ({ ...d, baseUrl: p.baseUrl, model: p.model }))
                    }
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="intake-grid">
                <label className="adm-field">
                  <span>Base URL</span>
                  <input
                    type="url"
                    value={byokDraft.baseUrl}
                    onChange={(e) => setByokDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                    placeholder="https://openrouter.ai/api/v1"
                    autoComplete="off"
                  />
                </label>
                <label className="adm-field">
                  <span>Model</span>
                  <input
                    type="text"
                    value={byokDraft.model}
                    onChange={(e) => setByokDraft((d) => ({ ...d, model: e.target.value }))}
                    placeholder="e.g. deepseek/deepseek-chat"
                    autoComplete="off"
                  />
                </label>
                <label className="adm-field">
                  <span>API key</span>
                  <input
                    type="password"
                    value={byokDraft.apiKey}
                    onChange={(e) => setByokDraft((d) => ({ ...d, apiKey: e.target.value }))}
                    placeholder="sk-…"
                    autoComplete="off"
                  />
                </label>
                <label className="adm-field">
                  <span>When an answer is submitted</span>
                  <span>
                    <input
                      type="checkbox"
                      checked={useAi}
                      onChange={(e) => setUseAi(e.target.checked)}
                      style={{ marginRight: 8 }}
                    />
                    Use AI marking (falls back to checklist if it fails)
                  </span>
                </label>
              </div>
              <div className="quiz-nav" style={{ marginTop: 14 }}>
                <span className="adm-note">
                  {hasKey ? "Key saved in this browser." : "No key saved yet, checklist marking only."}
                </span>
                <span style={{ display: "flex", gap: 10 }}>
                  {hasKey && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        clearByokConfig();
                        setHasKey(false);
                        setUseAi(false);
                        setByokDraft((d) => ({ ...d, apiKey: "" }));
                      }}
                    >
                      Remove key
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      if (saveByokConfig(byokDraft)) {
                        setHasKey(Boolean(byokDraft.apiKey));
                        setUseAi(Boolean(byokDraft.apiKey));
                      }
                    }}
                  >
                    Save key
                  </button>
                </span>
              </div>
            </div>
        </div>
      )}

      {!lastResult ? (
        <div className="interview-box">
          <p className="quiz-concept">{conceptLabel}</p>
          <h3 className="interview-q">{question.prompt}</h3>
          <p className="source-line">{question.source}</p>

          <div className="rubric-block">
            <p className="rubric-title">How this answer is judged</p>
            <ul className="rubric-chips" aria-label="Rubric ideas">
              {question.keywords.map((k) => (
                <li key={k} className="rubric-chip">{k}</li>
              ))}
            </ul>
            <p className="rubric-note">
              Typed answers are scored on how many of these ideas you cover. Spoken answers also
              weigh pace and filler words. The score is practice feedback, not a prediction of a
              hiring decision, and no model can promise an interview outcome.
            </p>
          </div>

          <div className="quiz-nav interview-mode-row">
            <div className="persona-switch">
              <button
                type="button"
                className={mode === "typed" ? "pill-btn active" : "pill-btn"}
                onClick={() => { stopSpeech(); setSpeechError(null); setMode("typed"); }}
              >
                Type it
              </button>
              <button
                type="button"
                className={mode === "speech" ? "pill-btn active" : "pill-btn"}
                disabled={!speechSupported}
                title={speechSupported ? "Use your microphone" : "Speech recognition isn't available in this browser, typing works the same"}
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

          {speechError && mode === "speech" && (
            <p className="risk-error speech-error" role="alert">{speechError}</p>
          )}

          <label className="adm-field resume-label">
            <span>{mode === "speech" ? "What you said (you can also type or edit)" : "Your answer"}</span>
            <textarea
              className="resume-textarea interview-answer"
              rows={5}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Go ahead…"
            />
          </label>

          <div className="quiz-nav">
            <span className="adm-note">Take your time, aiming for roughly a minute of talking.</span>
            <button type="button" className="btn-primary" disabled={!answerText.trim() || judging} onClick={submit}>
              {judging ? "Asking AI judge…" : "See how I did"}
            </button>
          </div>
        </div>
      ) : (
        <div className="interview-feedback" aria-live="polite">
          <div className="impression-box">
            <h3 className="imp-title">How you came across</h3>
            <p className="imp-sub">
              White is your level before this answer. Yellow is the impression from this answer, roughly.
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
              {lastResult.scored.offTopic &&
                "This answer drifted off-topic, so it scored low no matter how it was delivered. Re-try the same question and aim your words at what was actually asked."}
              {!lastResult.scored.offTopic && diff >= 20 &&
                "You came across stronger than your proven level, interviewers will like that. Keep practising so the white bar catches up."}
              {!lastResult.scored.offTopic && diff <= -20 &&
                "You know more than this answer showed. Practising out loud will help it come out under pressure."}
              {!lastResult.scored.offTopic && Math.abs(diff) < 20 &&
                "What you showed and what you've built are close, a solid, honest answer."}
            </p>
          </div>

          <div className="feedback-block answer-block">
            <h4>Your answer</h4>
            <p className="answer-quote">{lastResult.answer?.trim() || "No answer recorded."}</p>
            <p className="rubric-note">
              Rubric: {lastResult.scored.matched.length} of {lastResult.question.keywords.length} ideas covered
              ({lastResult.scored.coveragePct}% coverage)
              {lastResult.scored.offTopic ? ", topic check failed" : ", topic check passed"}
              {lastResult.scored.wpm != null ? `, ${lastResult.scored.wpm} words a minute` : ", typed answer"}
              {lastResult.scored.tooShort ? ", too short to demonstrate coverage" : ""}
              {lastResult.scored.contradictory ? ", self-contradicting" : ""}
              {lastResult.judge ? ". An AI marker also reviewed the wording; its mark is anchored to the checklist ceiling and can never override the rubric silently." : ". Scored by the deterministic checklist, no model key needed."}
            </p>
            {lastResult.judge && lastResult.scored.aiAnchoredScore != null
              && lastResult.scored.aiAnchoredScore !== lastResult.scored.aiScore && (
                <p className="rubric-note">
                  The AI mark was {lastResult.scored.aiScore}, but the checklist ceiling for this answer is{" "}
                  {lastResult.scored.aiAnchoredScore}. The lower number is shown, so a keyword list or an
                  off-topic answer cannot inflate the score.
                </p>
              )}
          </div>

          <div className="feedback-grid">
            <div className="feedback-block">
              <h4>
                Key points you covered
                {lastResult.judge
                  ? " (AI marker)"
                  : ` (${lastResult.scored.matched.length}/${lastResult.question.keywords.length})`}
              </h4>
              <p className="feedback-covered">
                {(lastResult.judge?.covered?.length ? lastResult.judge.covered : lastResult.scored.matched).join(", ") ||
                  "No key points spotted yet."}
              </p>
              {(lastResult.judge?.missing?.length ? lastResult.judge.missing : lastResult.scored.missing).length > 0 && (
                <p className="feedback-missing">
                  Worth adding: {(lastResult.judge?.missing?.length ? lastResult.judge.missing : lastResult.scored.missing).join(", ")}
                </p>
              )}
              {lastResult.scored.aiFeedback && (
                <p className="feedback-covered">
                  <strong>AI marker:</strong> {lastResult.scored.aiFeedback}
                </p>
              )}
              {lastResult.judgeError && (
                <p className="feedback-missing">
                  AI judge unavailable ({lastResult.judgeError}), checklist score shown instead.
                </p>
              )}
              {lastResult.scored.offTopic && (
                <p className="feedback-missing">
                  Topic check: this sounded like a different topic, only {lastResult.scored.topicHits}{" "}
                  {conceptLabel} idea{lastResult.scored.topicHits === 1 ? "" : "s"} spotted. Try answering
                  the actual question head-on.
                </p>
              )}
            </div>
            <div className="feedback-block">
              <h4>How it sounded</h4>
              <p className="feedback-covered">
                {lastResult.scored.wpm != null
                  ? `${lastResult.scored.wpm} words a minute, ${lastResult.scored.wpm < 80 ? "a bit slow, add a little energy" : lastResult.scored.wpm > 170 ? "a bit rushed, slow down" : "a comfortable pace"}.`
                  : "Typed answer, pace isn't scored here. Try “Speak it” to practise delivery."}
              </p>
              <p className="feedback-covered">
                Filler words (um, like…): {lastResult.scored.fillerCount}
                {lastResult.scored.fillerCount > 3 ? ", pauses are fine; try replacing fillers with a short pause." : "."}
              </p>
              {lastResult.delivery?.deliveryScore != null && (
                <>
                  <p className="feedback-covered">
                    Delivery: {lastResult.delivery.deliveryScore}/100
                    {lastResult.delivery.pitchMean != null && ` · pitch around ${lastResult.delivery.pitchMean} Hz`}
                    {lastResult.delivery.longestPauseSec >= 5 && ` · longest pause ~${Math.round(lastResult.delivery.longestPauseSec)}s`}
                  </p>
                  <p className="feedback-covered">{describeDelivery(lastResult.delivery)?.summary}</p>
                </>
              )}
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

    <section className="daylife-section" aria-label="Day in the life simulator">
      <DayInLife setProfile={setProfile} targetKey={targetKey} />
    </section>
    </>
  );
}
