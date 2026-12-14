import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { PERSONAS, TARGETS } from "./lib/data.js";
import { loadProfile, saveProfile } from "./lib/profile.js";
import { computeReadiness } from "./lib/scoring.js";
import AsciiBackground from "./components/AsciiBackground.jsx";
import SkillGraph from "./components/SkillGraph.jsx";
import ComponentScorecard from "./components/ComponentScorecard.jsx";
import ViewPlaceholder from "./components/ViewPlaceholder.jsx";
import AdmissionView from "./components/AdmissionView.jsx";
import AcademicsView from "./components/AcademicsView.jsx";
import ResumeView from "./components/ResumeView.jsx";
import InterviewView from "./components/InterviewView.jsx";
import CareerView from "./components/CareerView.jsx";
import FacultyView from "./components/FacultyView.jsx";
import DailyLearning, { ReminderToast } from "./components/DailyLearning.jsx";
import { loadByokConfig } from "./lib/aiJudge.js";
import CertsView from "./components/CertsView.jsx";
import MilestoneGraph from "./components/MilestoneGraph.jsx";
import ResourcesView from "./components/ResourcesView.jsx";
import IntelligenceView from "./components/IntelligenceView.jsx";
import { API_BASE } from "./lib/apiBase.js";

const TABS = [
  ["overview", "Overview"],
  ["intelligence", "Intelligence"],
  ["admission", "Admission"],
  ["academics", "Academics"],
  ["resume", "Resume"],
  ["career", "Career & Path"],
  ["resources", "Resources"],
  ["interview", "Interview"],
  ["faculty", "Faculty"],
];

const PLACEHOLDERS = {
  admission: {
    title: "Where you're starting from",
    purpose:
      "Takes your past marks and a short starter quiz (logic, coding basics, and communication) to sketch out what you already know. It only helps plan your path, never a pass or fail.",
    inputs: [
      "School / 12th marks",
      "Short starter quiz answers",
      "Study setup (internet access, extra classes, medium)",
    ],
    outputs: [
      "Starting readiness score",
      "First snapshot of your skill map",
      "Ideas on which streams fit you best",
    ],
    hooks: [
      "Writes profile.concepts + components.admissionPrior",
      "Diagnostic subscores also feed stream-fit priors",
    ],
  },
  academics: {
    title: "How your studies are going",
    purpose:
      "Turns your quiz and exam results into live updates on your skill map, and gives you an early heads-up if a subject needs extra attention.",
    inputs: [
      "Quiz scores by topic",
      "Attendance, weekly study hours, and assignment habits",
    ],
    outputs: [
      "Study standing score",
      "Early heads-up on tough subjects",
      "Foundations to brush up on first",
    ],
    hooks: [
      "POST /predict on backend",
      "applyConceptResult() writes concepts.*",
    ],
  },
  resume: {
    title: "Resume & paperwork check",
    purpose:
      "Reads the skills and projects on your resume and compares them with what you've actually practised, so you know what's backed up and what could use a quick proof.",
    inputs: [
      "Your resume (PDF or pasted text)",
      "Checklist of verified documents",
    ],
    outputs: [
      "Skills backed by proof",
      "Paperwork readiness score",
      "Gentle flags on skills worth verifying",
    ],
    hooks: [
      "POST /extract-resume on backend",
      "Writes components.validatedSkills/documents",
    ],
  },
  career: {
    title: "Career paths & next steps",
    purpose:
      "Lays your chosen role over your skill map and suggests the highest-payoff topics to work on next for the time you have.",
    inputs: [
      "Your chosen target role",
      "Skill gaps and any eligibility blockers",
    ],
    outputs: [
      "Step-by-step study plan",
      "Next topic cards with time and impact",
      "How each step lifts your readiness",
    ],
    hooks: [
      "computeReadiness(profile, target)",
      "POST /placement + /counterfactual (planned)",
    ],
  },
  interview: {
    title: "Calm interview practice",
    purpose:
      "Gives you bite-sized mock questions focused on your weaker topics, and checks how clearly and thoroughly you explain your answer.",
    inputs: [
      "Topics you want to strengthen",
      "Spoken (Web Speech) or typed practice answers",
    ],
    outputs: [
      "Clarity and coverage feedback",
      "Updated skill map mastery",
      "Suggested next drill",
    ],
    hooks: [
      "Question banks per concept (offline-safe)",
      "applyConceptResult() on completion",
    ],
  },
  faculty: {
    title: "Class overview (for mentors)",
    purpose:
      "A privacy-safe class view showing which topics the whole group finds tricky, so mentors can step in with helpful nudges early.",
    inputs: [
      "Class-level summaries (aggregate only)",
      "Students needing a hand",
    ],
    outputs: [
      "Topic-by-topic class heatmap",
      "Support check-in list",
      "Targeted practice nudges",
    ],
    hooks: [
      "GET /cohort-summary on backend",
      "Fairness audit slices (aggregate, privacy-safe)",
    ],
  },
};

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getHeroSummary(index, targetLabel) {
  if (index >= 75) {
    return `You're in a strong spot for ${targetLabel}, keep your steady rhythm going.`;
  }
  if (index >= 45) {
    return `You're building real momentum toward ${targetLabel}, one small step tonight helps.`;
  }
  if (index > 0) {
    return `Every starting point counts, pick one topic for ${targetLabel} and take it slow.`;
  }
  return `Whenever you're ready, we'll map out your path toward ${targetLabel}.`;
}

function formatArrears(arrears) {
  if (arrears === null || arrears === undefined) return "backlogs not listed";
  if (arrears === 0) return "no backlogs";
  if (arrears === 1) return "1 backlog";
  return `${arrears} backlogs`;
}

export default function App() {
  const [profile, setProfile] = useState(() => loadProfile() ?? structuredClone(PERSONAS[0]));
  const [targetKey, setTargetKey] = useState("sde");
  const [tab, setTab] = useState("overview");
  const [academicsFocus, setAcademicsFocus] = useState({ conceptId: null, nonce: 0 });
  const [backendOnline, setBackendOnline] = useState(false);

  useEffect(() => saveProfile(profile), [profile]);
  useEffect(() => {
    fetch(`${API_BASE}/health`)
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

  const firstName = (profile.name || "Student").split(" ")[0];
  const byok = loadByokConfig();
  const aiChipLabel = byok?.apiKey
    ? `AI: ${(byok.model || "custom").split("/").pop().replace(/:free$/, "")}`
    : "AI: checklist";

  return (
    <div className="app-root">
      <AsciiBackground />

      <div className="app-content">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                  <path
                    d="M10 2.5L17.5 16H2.5L10 2.5Z"
                    stroke="#E8B54D"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M6.5 13C8.2 12.6 9.6 10.7 10.9 8.2"
                    stroke="#E8B54D"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="brand-name">LearningCurve</span>
            </div>

            <nav className="tabs" role="tablist" aria-label="LearningCurve views">
              {TABS.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  className={tab === key ? "tab-link active" : "tab-link"}
                  onClick={() => setTab(key)}
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="topbar-status">
              <span
                className={backendOnline ? "status-chip ok" : "status-chip"}
                title={backendOnline ? "ML backend reachable" : "Using local saved progress"}
              >
                <span className="status-dot" aria-hidden="true" />
                <span>{backendOnline ? "Connected" : "Offline"}</span>
              </span>
              <span
                className="status-chip ai"
                title={byok?.apiKey ? `BYOK model: ${byok.model} (set in Interview tab)` : "Checklist marking only. Add a BYOK key in the Interview tab to enable AI marking."}
              >
                <span className="status-dot amber" aria-hidden="true" />
                <span>{aiChipLabel}</span>
              </span>
            </div>
          </div>
        </header>

        <main className="shell">
          <section className="hero">
            <p className="eyebrow">Nightly check-in</p>
            <h1>
              {getTimeGreeting()}, {firstName}
            </h1>
            <p className="hero-summary">{getHeroSummary(result.index, target.label)}</p>
            <p className="hero-meta">
              {profile.name} · Year {profile.year || 1} {profile.stream} · CGPA{" "}
              {profile.cgpa ?? "-"} · {formatArrears(profile.arrears)} · {profile.attendance}% attendance
            </p>

            <div className="hero-controls">
              <div className="control-group">
                <span className="control-label">Student</span>
                <div className="persona-switch">
                  {PERSONAS.map((p) => (
                    <button
                      key={p.personaId}
                      type="button"
                      className={profile.personaId === p.personaId ? "pill-btn active" : "pill-btn"}
                      onClick={() => loadPersona(p)}
                    >
                      {p.name.split(" ")[0]} ({p.stream})
                    </button>
                  ))}
                </div>
              </div>

              <label className="control-group target-select">
                <span className="control-label">Aiming for</span>
                <select value={targetKey} onChange={(e) => setTargetKey(e.target.value)}>
                  {Object.entries(TARGETS).map(([key, t]) => (
                    <option key={key} value={key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {tab === "overview" ? (
            <>
              <ReminderToast profile={profile} target={target} />
              <div className="overview-stack">
                <ComponentScorecard result={result} />
                <SkillGraph profile={profile} setProfile={setProfile} target={target} />
                <DailyLearning profile={profile} target={target} onPractice={() => setTab("academics")} />
              </div>
            </>
          ) : tab === "intelligence" ? (
            <IntelligenceView
              profile={profile}
              setProfile={setProfile}
              targetKey={targetKey}
              onNavigate={setTab}
              onPracticeConcept={(conceptId) => {
                setAcademicsFocus({ conceptId, nonce: Date.now() });
                setTab("academics");
              }}
            />
          ) : tab === "admission" ? (
            <AdmissionView
              profile={profile}
              setProfile={setProfile}
              onTargetChange={setTargetKey}
              onSeeOverview={() => setTab("overview")}
            />
          ) : tab === "academics" ? (
            <AcademicsView
              key={academicsFocus.nonce}
              profile={profile}
              setProfile={setProfile}
              target={target}
              initialConcept={academicsFocus.conceptId}
            />
          ) : tab === "resume" ? (
            <ResumeView profile={profile} setProfile={setProfile} />
          ) : tab === "interview" ? (
            <InterviewView profile={profile} setProfile={setProfile} target={target} targetKey={targetKey} />
          ) : tab === "career" ? (
            <CareerView
              profile={profile}
              target={target}
              result={result}
              onNavigate={setTab}
              onPracticeConcept={(conceptId) => {
                setAcademicsFocus({ conceptId, nonce: Date.now() });
                setTab("academics");
              }}
            />
          ) : tab === "resources" ? (
            <>
              <MilestoneGraph profile={profile} />
              <section className="page-section" aria-label="Certifications">
                <CertsView profile={profile} target={target} targetKey={targetKey} />
              </section>
              <section className="page-section" aria-label="Learn interactively elsewhere">
                <ResourcesView />
              </section>
            </>
          ) : tab === "faculty" ? (
            <FacultyView profile={profile} result={result} />
          ) : (
            <ViewPlaceholder {...PLACEHOLDERS[tab]} />
          )}

          <footer className="site-footer">
            <span>LearningCurve 2026 · Yusuf Mohammed Seedat · Taking it one step at a time.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
