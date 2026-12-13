import { useState } from "react";
import { ROLE_BLURBS, DAY_SCENARIOS, scoreDayTask } from "../lib/dayInLife.js";
import { applyConceptResult } from "../lib/profile.js";
import { judgeAnswer, loadByokConfig } from "../lib/aiJudge.js";

const KIND_LABELS = {
  routine: "Routine work",
  tough: "The tough moment",
  unique: "The unique twist",
};

export default function DayInLife({ setProfile, targetKey }) {
  const scenarios = DAY_SCENARIOS[targetKey] ?? DAY_SCENARIOS.sde;
  const [phase, setPhase] = useState("intro"); // intro | tasks | reflection | done
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const [taskIndex, setTaskIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [taskResult, setTaskResult] = useState(null); // { scored, judge, judgeError }
  const [results, setResults] = useState([]);
  const [rating, setRating] = useState(0);
  const [reflection, setReflection] = useState("");
  const [judging, setJudging] = useState(false);

  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  const task = scenario.tasks[taskIndex];
  const average = results.length
    ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length)
    : 0;

  const startDay = () => {
    setPhase("tasks");
    setTaskIndex(0);
    setAnswer("");
    setTaskResult(null);
    setResults([]);
    setRating(0);
    setReflection("");
  };

  const submitTask = async () => {
    if (!answer.trim() || judging) return;
    const deterministic = scoreDayTask(answer, task);
    let scored = deterministic;
    let judge = null;
    let judgeError = null;
    const cfg = loadByokConfig();
    if (cfg?.apiKey) {
      setJudging(true);
      try {
        judge = await judgeAnswer(
          cfg,
          {
            prompt: `${task.title}. ${task.prompt}`,
            keywords: task.keywords,
            conceptId: task.conceptId,
          },
          answer
        );
        scored = { ...deterministic, score: judge.score, aiFeedback: judge.feedback };
      } catch (err) {
        judgeError = err?.message ?? "unknown error";
      } finally {
        setJudging(false);
      }
    }
    const delta = scored.score >= 70 ? 3 : scored.score >= 40 ? 1 : -1;
    setProfile((prev) =>
      applyConceptResult(prev, task.conceptId, {
        scoreDelta: delta,
        source: "day-in-life",
        confidence: 0.5,
      })
    );
    setTaskResult({ scored, judge, judgeError });
  };

  const nextTask = () => {
    if (!taskResult) return;
    const done = [...results, taskResult.scored];
    setResults(done);
    setAnswer("");
    setTaskResult(null);
    if (taskIndex + 1 < scenario.tasks.length) {
      setTaskIndex(taskIndex + 1);
    } else {
      setPhase("reflection");
    }
  };

  const finishDay = () => {
    const avg = results.length
      ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length)
      : 0;
    setProfile((prev) => ({
      ...prev,
      suggestions: [
        ...(prev.suggestions ?? []),
        {
          id: `day-${Date.now()}`,
          type: "day-in-life",
          conceptId: scenario.tasks[0].conceptId,
          predictedImpact: avg,
          effortWeeks: null,
          confidence: 0.6,
          status: "completed",
          actualGain: rating * 20,
          createdAt: Date.now(),
        },
      ],
    }));
    setPhase("done");
  };

  return (
    <div className="card daylife-card">
      <span className="eyebrow">Career intelligence · Day in the life</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Feel a real day in this job</h3>
      <p className="adm-sub">
        {ROLE_BLURBS[targetKey] ?? ROLE_BLURBS.sde} Pick a first day below, work its three
        moments — the routine bit, the tough bit, and the one nobody warns you about — then
        answer honestly: could you see yourself doing this for the foreseeable future?
      </p>

      {phase === "intro" && (
        <>
          <div className="scenario-grid" role="group" aria-label="Choose your first day">
            {scenarios.map((s) => (
              <button
                key={s.id}
                type="button"
                className={s.id === scenarioId ? "scenario-card day-pick selected" : "scenario-card day-pick"}
                aria-pressed={s.id === scenarioId}
                onClick={() => setScenarioId(s.id)}
              >
                <h5>{s.title}</h5>
                <p className="scenario-detail">{s.intro}</p>
              </button>
            ))}
          </div>
          <div className="quiz-nav">
            <span className="adm-note">
              Tasks are marked by the built-in checklist — or by your AI key (BYOK) if you saved one in Interview.
            </span>
            <button type="button" className="btn-primary" onClick={startDay}>
              Start your new day
            </button>
          </div>
        </>
      )}

      {phase === "tasks" && task && (
        <div className="day-task" aria-live="polite">
          <p className="quiz-concept">
            {scenario.title} · task {taskIndex + 1} of {scenario.tasks.length}
          </p>
          <div className="day-kind-row">
            <span className="day-kind-badge">{KIND_LABELS[task.kind]}</span>
          </div>
          <h4 className="day-task-title">{task.title}</h4>
          <p className="result-line">{task.brief}</p>
          <p className="day-task-prompt">{task.prompt}</p>

          {!taskResult ? (
            <>
              <label className="adm-field resume-label">
                <span>Your response (write it like you'd actually do/say it)</span>
                <textarea
                  className="resume-textarea interview-answer"
                  rows={4}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Write what you would actually do or say…"
                />
              </label>
              <div className="quiz-nav">
                <span className="adm-note">Real effort beats polish — interviewers (and employers) can tell.</span>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!answer.trim() || judging}
                  onClick={submitTask}
                >
                  {judging ? "Asking AI judge…" : "Submit task"}
                </button>
              </div>
            </>
          ) : (
            <div className="day-feedback">
              <p className="job-fit">
                Task score: <strong>{taskResult.scored.score}/100</strong>
              </p>
              <p className="feedback-covered">
                Key ideas you hit: {taskResult.scored.matched.length ? taskResult.scored.matched.join(", ") : "none spotted yet"}.
              </p>
              {taskResult.scored.missing.length > 0 && (
                <p className="feedback-missing">Worth adding: {taskResult.scored.missing.join(", ")}</p>
              )}
              {taskResult.scored.aiFeedback && (
                <p className="feedback-covered">
                  <strong>AI marker:</strong> {taskResult.scored.aiFeedback}
                </p>
              )}
              {taskResult.judgeError && (
                <p className="feedback-missing">
                  AI judge unavailable ({taskResult.judgeError}) — checklist score shown.
                </p>
              )}
              <div className="quiz-nav">
                <span className="adm-note">Your skill map has been updated for this task.</span>
                <button type="button" className="btn-primary" onClick={nextTask}>
                  {taskIndex + 1 < scenario.tasks.length ? "Next task" : "Finish the day"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {phase === "reflection" && (
        <div className="day-reflection" aria-live="polite">
          <h4 className="day-task-title">Day over. Honest moment.</h4>
          <p className="result-line">
            You averaged {average}/100 across {scenario.title}. Forget the marks for a second:
            could you see yourself doing this kind of work, day after day, for the foreseeable future?
          </p>
          <div className="persona-switch" role="group" aria-label="How did that day feel?">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={rating === n ? "pill-btn active" : "pill-btn"}
                aria-pressed={rating === n}
                onClick={() => setRating(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="adm-note" style={{ marginTop: 8 }}>
            1 = "absolutely not" · 3 = "maybe, on a good team" · 5 = "sign me up"
          </p>
          <label className="adm-field resume-label">
            <span>Why? (one or two honest lines)</span>
            <textarea
              className="resume-textarea interview-answer"
              rows={3}
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="The part that surprised me was…"
            />
          </label>
          <div className="quiz-nav">
            <span className="adm-note">Saved to your profile as a completed day — it counts as evidence, not a grade.</span>
            <button type="button" className="btn-primary" disabled={rating === 0} onClick={finishDay}>
              Save reflection
            </button>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="day-done" aria-live="polite">
          <p className="result-line">
            Day complete: <strong>{scenario.title}</strong> — task average {average}/100, and you rated
            it <strong>{rating}/5</strong> for "could I do this for years?".
            {rating >= 4 && " That's a strong signal — let it steer your practice priorities."}
            {rating === 3 && " A maybe is useful data too — try another day type before deciding."}
            {rating <= 2 && " Learning that early is a win, not a failure — better now than after accepting an offer."}
          </p>
          {reflection.trim() && <p className="feedback-covered">You wrote: “{reflection.trim()}”</p>}
          <div className="quiz-nav">
            <button type="button" className="btn-ghost" onClick={() => setPhase("intro")}>
              Try another day
            </button>
            <button type="button" className="btn-primary" onClick={() => setPhase("intro")}>
              Back to day picker
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
