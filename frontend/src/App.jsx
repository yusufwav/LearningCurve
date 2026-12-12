import { useEffect, useState } from "react";
import "./App.css";

const API = "http://localhost:8000";

const FIELDS = [
  ["prev_percent", "Previous semester %", 0, 100, 1],
  ["attendance", "Attendance %", 0, 100, 1],
  ["study_hours_week", "Study hrs / week", 0, 30, 0.5],
  ["quiz_avg", "Quiz average %", 0, 100, 1],
  ["on_time_ratio", "On-time assignments", 0, 1, 0.05],
  ["mastery_avg", "Avg skill mastery", 0, 100, 1],
  ["backlogs", "Active backlogs", 0, 6, 1],
];

const PRESETS = {
  "At-risk persona": { prev_percent: 55, attendance: 58, study_hours_week: 4, quiz_avg: 52, on_time_ratio: 0.5, mastery_avg: 45, backlogs: 1 },
  Strong: { prev_percent: 85, attendance: 92, study_hours_week: 14, quiz_avg: 84, on_time_ratio: 0.95, mastery_avg: 80, backlogs: 0 },
};

const SKILLS = [
  ["Python", 72, 85], ["DBMS", 41, 75], ["DSA", 38, 85], ["OS", 45, 70],
  ["React", 66, 70], ["Communication", 52, 75], ["Aptitude", 60, 80], ["Backend APIs", 48, 80],
];

export default function App() {
  const [features, setFeatures] = useState(PRESETS["At-risk persona"]);
  const [health, setHealth] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${API}/health`).then((r) => r.json()).then(setHealth).catch(() => setHealth({ status: "backend offline" }));
  }, []);

  useEffect(() => {
    let live = true;
    fetch(`${API}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(features),
    })
      .then((r) => r.json())
      .then((d) => { if (live) { setPrediction(d); setError(""); } })
      .catch(() => { if (live) setError("Backend offline — start: cd backend && .venv\\Scripts\\uvicorn app:app --port 8000"); });
    return () => { live = false; };
  }, [features]);

  return (
    <main className="shell">
      <header>
        <div>
          <h1>SkillSetu</h1>
          <p>One skill graph · admission → exams → placement</p>
        </div>
        <span className={health?.model_loaded ? "pill ok" : "pill"}>
          {health ? `ML backend ${health.model_loaded ? `online · AUC ${health.holdout_auc?.toFixed(3)}` : "offline"}` : "connecting…"}
        </span>
      </header>

      <section className="grid">
        <div className="card graph">
          <h2>Skill graph — current vs SDE Intern target</h2>
          {SKILLS.map(([name, cur, target]) => (
            <div className="skill" key={name}>
              <span>{name}</span>
              <div className="bar"><i style={{ width: `${cur}%` }} /><b style={{ left: `${target}%` }} /></div>
              <em className={target - cur > 25 ? "gap" : ""}>{cur} → {target}</em>
            </div>
          ))}
          <p className="hint">White tick = target. Red = gap &gt; 25. Sunday: real graph state from quiz / resume / interview (not hardcoded).</p>
        </div>

        <div className="card">
          <h2>Performance prediction (XGBoost)</h2>
          <div className="presets">
            {Object.keys(PRESETS).map((p) => (
              <button key={p} onClick={() => setFeatures(PRESETS[p])}>{p}</button>
            ))}
          </div>
          {FIELDS.map(([key, label, min, max, step]) => (
            <label className="field" key={key}>
              <span>{label} <b>{features[key]}</b></span>
              <input type="range" min={min} max={max} step={step} value={features[key]}
                onChange={(e) => setFeatures({ ...features, [key]: Number(e.target.value) })} />
            </label>
          ))}
          {prediction && (
            <div className={`risk ${prediction.risk_band}`}>
              <strong>{Math.round(prediction.risk_probability * 100)}% at-risk</strong>
              <span>{prediction.risk_band} band</span>
              <ul>
                {prediction.top_drivers.map((d) => (
                  <li key={d.factor}>{d.factor}: {d.value} (cohort {d.cohort_mean}) — {d.direction}</li>
                ))}
              </ul>
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </section>
    </main>
  );
}
