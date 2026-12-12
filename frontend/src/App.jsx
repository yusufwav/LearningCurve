import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { PERSONAS, TARGETS } from "./lib/data.js";
import { loadProfile, saveProfile } from "./lib/profile.js";
import { computeReadiness } from "./lib/scoring.js";
import SkillGraph from "./components/SkillGraph.jsx";
import ComponentScorecard from "./components/ComponentScorecard.jsx";
import ViewPlaceholder from "./components/ViewPlaceholder.jsx";

const API = "http://localhost:8000";

const TABS = [
  ["overview", "Overview"],
  ["admission", "Admission"],
  ["academics", "Academics"],
  ["resume", "Resume"],
  ["career", "Career & Path"],
  ["interview", "Interview"],
  ["faculty", "Faculty"],
];

const PLACEHOLDERS = {
  admission: {
    title: "AI Admission Assistant — readiness intake",
    purpose: "Seeds the profile: prior marks + a short diagnostic (aptitude, DSA basics, communication) produce the admissionPrior readiness index and initial concept mastery. Output is a readiness index, never admit/reject.",
    inputs: ["12th / prior %", "Diagnostic quiz answers", "Context taps: internet access, tuition, medium"],
    outputs: ["admissionPrior component", "Initial concepts.* mastery", "Stream-fit gaps (CS / IT / ECE...)"],
    hooks: ["Writes profile.concepts + components.admissionPrior", "Diagnostic subscores also feed stream-fit priors"],
  },
  academics: {
    title: "Academics — performance prediction",
    purpose: "Quiz/exam results update concept mastery; Model 1 (XGBoost, existing backend) predicts next-exam at-risk probability with drivers.",
    inputs: ["Quiz scores per concept", "Attendance, study hours, assignment delays"],
    outputs: ["academic component", "Risk band + top drivers", "Weakest-prerequisite alerts"],
    hooks: ["POST /predict on backend", "applyConceptResult() writes concepts.*"],
  },
  resume: {
    title: "AI Resume Analyzer — claimed vs validated",
    purpose: "Extracts claimed skills/documents from resume, cross-checks against evidence-backed mastery. Inflated claims are flagged, not rewarded.",
    inputs: ["Resume PDF or pasted text", "Documents checklist statuses"],
    outputs: ["validatedSkills component", "documents component", "Claim-inflation flags + fix suggestions"],
    hooks: ["POST /extract-resume on backend", "Writes components.validatedSkills/documents"],
  },
  career: {
    title: "Career Recommendation & Learning Path",
    purpose: "Target role overlay on the skill graph; suggestions ranked by predicted placement-probability gain per effort-week (counterfactual, Model 2).",
    inputs: ["Selected target role", "Concept gaps + gates from scoring.js"],
    outputs: ["Ranked learning path", "Suggestion cards with impact/effort/confidence", "Placement-probability counterfactuals"],
    hooks: ["computeReadiness(profile, target)", "POST /placement + /counterfactual (planned)"],
  },
  interview: {
    title: "AI Interview Preparation",
    purpose: "Mock interviews target the weakest concepts for the chosen role; rubric subscores (coverage, fluency, communication) feed the interview component.",
    inputs: ["Target weak concepts", "Spoken (Web Speech) or typed answers"],
    outputs: ["interview component subscores", "Concept mastery updates", "Next-drill suggestions"],
    hooks: ["Question banks per concept (offline-safe)", "applyConceptResult() on completion"],
  },
  faculty: {
    title: "Smart Student Management — faculty view",
    purpose: "Cohort heatmap (aggregate only) + at-risk list from Model 1, with intervention assignments back into student paths.",
    inputs: ["Cohort aggregates (/cohort-summary)", "Per-student risk bands"],
    outputs: ["Class heatmap by concept", "At-risk queue", "Intervention assignments"],
    hooks: ["GET /cohort-summary on backend", "Fairness audit slices (aggregate, privacy-safe)"],
  },
};

export default function App() {
  const [profile, setProfile] = useState(() => loadProfile() ?? structuredClone(PERSONAS[0]));
  const [targetKey, setTargetKey] = useState("sde");
  const [tab, setTab] = useState("overview");
  const [backendOnline, setBackendOnline] = useState(false);

  useEffect(() => saveProfile(profile), [profile]);
  useEffect(() => {
    fetch(`${API}/health`)
      .then((r) => setBackendOnline(r.ok))
      .catch(() => setBackendOnline(false));
  }, []);

  const target = TARGETS[targetKey];
  const result = useMemo(() => computeReadiness(profile, targetKey), [profile, targetKey]);

  const loadPersona = (persona) => {
    const totalAttempts = (p) =>
      Object.values(p?.concepts ?? {}).reduce((s, c) => s + (Number(c?.attempts) || 0), 0);
    const currentSeed = PERSONAS.find((p) => p.personaId === profile.personaId);
    const hasProgress = currentSeed && totalAttempts(profile) > totalAttempts(currentSeed);
    if (hasProgress && !window.confirm("Switching persona will discard progress on the current profile. Continue?")) return;
    setProfile(structuredClone(persona));
  };

  return (
    <main className="shell">
      <header>
        <div>
          <h1>LearningCurve</h1>
          <p>One skill graph · admission → academics → placement</p>
        </div>
        <span className={backendOnline ? "pill ok" : "pill"}>
          ML backend {backendOnline ? "online" : "offline"}
        </span>
      </header>

      <div className="controls card">
        <div className="persona-switch">
          <span className="muted">Persona:</span>
          {PERSONAS.map((p) => (
            <button
              key={p.personaId}
              className={profile.personaId === p.personaId ? "active" : ""}
              onClick={() => loadPersona(p)}
            >
              {p.name.split(" ")[0]} ({p.stream})
            </button>
          ))}
        </div>
        <label className="target-select">
          Target role
          <select value={targetKey} onChange={(e) => setTargetKey(e.target.value)}>
            {Object.entries(TARGETS).map(([key, t]) => (
              <option key={key} value={key}>{t.label}</option>
            ))}
          </select>
        </label>
        <span className="muted">{profile.name} · CGPA {profile.cgpa} · {profile.arrears} arrears · attendance {profile.attendance}%</span>
      </div>

      <nav className="tabs" role="tablist" aria-label="LearningCurve views">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>

      {tab === "overview" ? (
        <div className="grid">
          <SkillGraph profile={profile} target={target} />
          <ComponentScorecard result={result} />
        </div>
      ) : (
        <ViewPlaceholder {...PLACEHOLDERS[tab]} />
      )}

      <footer className="muted">
        Foundation build — features plug into `lib/profile.js` state + `lib/scoring.js` contract. See docs/ARCHITECTURE.md.
      </footer>
    </main>
  );
}
