import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { CONCEPTS, PERSONAS, TARGETS } from "./lib/data.js";
import { blankConcept, loadProfile, saveProfile } from "./lib/profile.js";
import { computeReadiness } from "./lib/scoring.js";
import AsciiBackground from "./components/AsciiBackground.jsx";
import SkillGraph from "./components/SkillGraph.jsx";
import ComponentScorecard from "./components/ComponentScorecard.jsx";
import ViewPlaceholder from "./components/ViewPlaceholder.jsx";
import DailyLearning, { ReminderToast } from "./components/DailyLearning.jsx";
import ByokDialog from "./components/ByokDialog.jsx";

// Each tab is split into its own chunk. The shell and overview stay eager.
const AdmissionView = lazy(() => import("./components/AdmissionView.jsx"));
const AcademicsView = lazy(() => import("./components/AcademicsView.jsx"));
const ResumeView = lazy(() => import("./components/ResumeView.jsx"));
const InterviewView = lazy(() => import("./components/InterviewView.jsx"));
const CareerView = lazy(() => import("./components/CareerView.jsx"));
const FacultyView = lazy(() => import("./components/FacultyView.jsx"));
const IntelligenceView = lazy(() => import("./components/IntelligenceView.jsx"));
const CertsView = lazy(() => import("./components/CertsView.jsx"));
const MilestoneGraph = lazy(() => import("./components/MilestoneGraph.jsx"));
const ResourcesView = lazy(() => import("./components/ResourcesView.jsx"));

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

function demoProfile(persona) {
  return { ...structuredClone(persona), mode: "demo" };
}

function emptyRealProfile() {
  return {
    mode: "real",
    personaId: "custom",
    name: "You",
    stream: "Your course",
    year: 1,
    cgpa: null,
    arrears: null,
    attendance: 0,
    priorPercent: null,
    studyHoursWeek: null,
    onTimeRatio: null,
    experienceCounts: { internships: 0, projects: 0 },
    context: { internetAccess: null, tuition: null, medium: null, commuteMinutes: null },
    concepts: Object.fromEntries(CONCEPTS.map((c) => [c.id, blankConcept()])),
    components: {},
    documents: {},
    evidence: [],
    activityLog: [],
    suggestions: [],
    testWins: [],
    orchestratorRuns: [],
  };
}

export default function App() {
  // Real and demo profiles live under separate storage keys. With no real
  // profile yet, open a clearly labelled synthetic demo student.
  const [profile, setProfile] = useState(() =>
    loadProfile("real") ?? loadProfile("demo") ?? demoProfile(PERSONAS[0])
  );
  const [targetKey, setTargetKey] = useState("sde");
  const [tab, setTab] = useState("overview");
  const [academicsFocus, setAcademicsFocus] = useState({ conceptId: null, nonce: 0 });
  const [interviewFocus, setInterviewFocus] = useState({ conceptId: null, nonce: 0 });
  const openPractice = (conceptId, kind = "academics") => {
    if (kind === "interview") {
      setInterviewFocus({ conceptId: conceptId ?? null, nonce: Date.now() });
      setTab("interview");
      return;
    }
    setAcademicsFocus({ conceptId: conceptId ?? null, nonce: Date.now() });
    setTab("academics");
  };
  // Open the key dialog on every visit, except in automated browser journeys.
  const [aiKeyOpen, setAiKeyOpen] = useState(
    () => !(typeof navigator !== "undefined" && navigator.webdriver)
  );
  const tabsRef = useRef(null);
  const [tabsTug, setTabsTug] = useState(
    () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 980px)").matches
  );

  useEffect(() => saveProfile(profile), [profile]);

  // The phone tab strip nudges sideways until the person actually scrolls it.
  useEffect(() => {
    const nav = tabsRef.current;
    if (!nav) return undefined;
    const onScroll = () => {
      if (nav.scrollLeft > 24) setTabsTug(false);
    };
    nav.addEventListener("scroll", onScroll, { passive: true });
    return () => nav.removeEventListener("scroll", onScroll);
  }, []);

  const target = TARGETS[targetKey];
  const result = useMemo(() => computeReadiness(profile, targetKey), [profile, targetKey]);

  const loadPersona = (persona) => {
    if (profile.mode !== "demo") {
      if (!window.confirm(`Open the synthetic demo student ${persona.name}? Your personal profile stays saved separately.`)) return;
      setProfile(demoProfile(persona));
      return;
    }
    const totalAttempts = (p) =>
      Object.values(p?.concepts ?? {}).reduce((s, c) => s + (Number(c?.attempts) || 0), 0);
    const currentSeed = PERSONAS.find((p) => p.personaId === profile.personaId);
    const hasProgress = currentSeed && totalAttempts(profile) > totalAttempts(currentSeed);
    if (hasProgress && !window.confirm("Switching demo student will discard this demo's progress. Continue?")) return;
    setProfile(demoProfile(persona));
  };

  const startRealProfile = () => {
    if (!window.confirm(
      "Open your own profile? Demo students stay in separate demo storage, and no demo activity is copied over."
    )) return;
    setProfile(loadProfile("real") ?? emptyRealProfile());
  };

  const openDemo = () => {
    if (profile.mode !== "demo" &&
        !window.confirm("Open demo mode? Your personal profile is saved separately and will not be changed.")) return;
    setProfile(loadProfile("demo") ?? demoProfile(PERSONAS[0]));
  };

  const resetDemo = () => {
    if (!window.confirm("Reset this demo student to the seeded example? Personal profiles are not touched.")) return;
    const seed = PERSONAS.find((p) => p.personaId === profile.personaId) ?? PERSONAS[0];
    setProfile(demoProfile(seed));
  };

  const firstName = (profile.name || "Student").split(" ")[0];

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

            <nav
          ref={tabsRef}
          className={tabsTug ? "tabs tugging" : "tabs"}
          role="tablist"
          aria-label="LearningCurve views"
        >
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

            <div className="topbar-actions">
              <button
                type="button"
                className="ai-key-btn"
                onClick={() => setAiKeyOpen(true)}
                aria-haspopup="dialog"
              >
                <svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.5" />
                  <path
                    d="M10 2.2v2.1M10 15.7v2.1M2.2 10h2.1M15.7 10h2.1M4.5 4.5l1.5 1.5M14 14l1.5 1.5M15.5 4.5L14 6M6 14l-1.5 1.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <span>AI key</span>
              </button>
            </div>
          </div>
        </header>

        <main className="shell">
          <section className="hero">
            <div className="hero-text">
              <p className="eyebrow">Nightly check-in</p>
              <h1>
                {getTimeGreeting()}, {firstName}
              </h1>
              <p className="hero-mode">
                <span className={`mode-badge ${profile.mode}`}>
                  {profile.mode === "demo" ? "Demo · synthetic student" : "Your profile"}
                </span>
              </p>
              <p className="hero-summary">{getHeroSummary(result.index, target.label)}</p>
              <p className="hero-meta">
                {profile.name} · Year {profile.year || 1} {profile.stream} · CGPA{" "}
                {profile.cgpa ?? "-"} · {formatArrears(profile.arrears)} · {profile.attendance}% attendance
              </p>
            </div>

            <div className="hero-controls">
              <div className="control-group">
                {profile.mode === "demo" ? (
                  <>
                    <div className="persona-switch" role="group" aria-label="Demo students">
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
                    <div className="mode-actions">
                      <button type="button" className="text-link" onClick={startRealProfile}>Use my own data</button>
                      <button type="button" className="text-link" onClick={resetDemo}>Reset demo</button>
                    </div>
                  </>
                ) : (
                  <div className="mode-actions">
                    <button type="button" className="btn-ghost" onClick={openDemo}>
                      Open a demo student
                    </button>
                    <span className="adm-note">Saved separately from demo data.</span>
                  </div>
                )}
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

          <Suspense fallback={<p className="adm-note" role="status">Loading this view...</p>}>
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
              onPracticeConcept={openPractice}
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
            <InterviewView
              key={interviewFocus.nonce}
              profile={profile}
              setProfile={setProfile}
              target={target}
              targetKey={targetKey}
              initialConcept={interviewFocus.conceptId}
            />
          ) : tab === "career" ? (
            <CareerView
              profile={profile}
              target={target}
              targetKey={targetKey}
              result={result}
              onNavigate={setTab}
              onPracticeConcept={openPractice}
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
            <FacultyView />
          ) : (
            <ViewPlaceholder {...PLACEHOLDERS[tab]} />
          )}
          </Suspense>

          <footer className="site-footer">
            <span>LearningCurve 2026 · Yusuf Mohammed Seedat · Taking it one step at a time.</span>
          </footer>
        </main>
      </div>

      {aiKeyOpen && <ByokDialog onClose={() => setAiKeyOpen(false)} />}
    </div>
  );
}
