// Foundation data: concept graph, career targets, and persona seeds.
// Feature modules (quiz, resume, interview...) will read/write this shape.

export const CONCEPTS = [
  { id: "python", label: "Python", tier: "foundations", prerequisites: [] },
  { id: "aptitude", label: "Aptitude & Logic", tier: "foundations", prerequisites: [] },
  { id: "communication", label: "Communication", tier: "foundations", prerequisites: [] },
  { id: "dsa", label: "DSA", tier: "core", prerequisites: ["python"] },
  { id: "dbms", label: "DBMS", tier: "core", prerequisites: ["python"] },
  { id: "os", label: "Operating Systems", tier: "core", prerequisites: ["python"] },
  { id: "sql", label: "SQL", tier: "core", prerequisites: ["dbms"] },
  { id: "web-react", label: "Web (React)", tier: "core", prerequisites: ["python"] },
  { id: "backend-apis", label: "Backend APIs", tier: "core", prerequisites: ["web-react", "dbms"] },
  { id: "ml-basics", label: "ML Basics", tier: "career", prerequisites: ["python", "sql"] },
];

export const CONCEPT_MAP = Object.fromEntries(CONCEPTS.map((c) => [c.id, c]));

export const TARGETS = {
  sde: {
    label: "SDE Intern",
    clientFacing: false,
    weights: { admissionPrior: 0.1, academic: 0.25, validatedSkills: 0.25, documents: 0.05, interview: 0.2, experience: 0.15 },
    conceptTargets: { python: 85, dsa: 85, dbms: 80, os: 75, sql: 75, "web-react": 75, "backend-apis": 80, "ml-basics": 60, aptitude: 80, communication: 70 },
  },
  "data-analyst": {
    label: "Data Analyst",
    clientFacing: true,
    weights: { admissionPrior: 0.1, academic: 0.25, validatedSkills: 0.2, documents: 0.05, interview: 0.18, experience: 0.22 },
    conceptTargets: { python: 80, sql: 85, "ml-basics": 70, aptitude: 80, dbms: 75, communication: 75, dsa: 60 },
  },
  "ml-engineer": {
    label: "ML Engineer",
    clientFacing: false,
    weights: { admissionPrior: 0.1, academic: 0.2, validatedSkills: 0.3, documents: 0.05, interview: 0.15, experience: 0.2 },
    conceptTargets: { python: 85, "ml-basics": 85, sql: 80, dsa: 70, "backend-apis": 65, aptitude: 65, communication: 60 },
  },
  "it-services": {
    label: "IT Services (TCS/Wipro-grade)",
    clientFacing: true,
    weights: { admissionPrior: 0.1, academic: 0.3, validatedSkills: 0.2, documents: 0.05, interview: 0.2, experience: 0.15 },
    conceptTargets: { python: 70, aptitude: 85, communication: 75, sql: 65, "web-react": 60, dbms: 65 },
  },
  govt: {
    label: "Govt Exams (SSC/Banking)",
    clientFacing: false,
    weights: { admissionPrior: 0.15, academic: 0.35, validatedSkills: 0.2, documents: 0.05, interview: 0.1, experience: 0.15 },
    conceptTargets: { aptitude: 90, python: 50, communication: 65, sql: 40 },
  },
};

const c = (mastery, attempts, trend, confidence, source) => ({ mastery, attempts, trend, confidence, source });
const comp = (score, confidence) => ({ score, confidence });

// Demo activity history for the year graph: a seeded random walk ,
// "energy" drifts day to day with occasional regime shifts (exam weeks,
// holidays), producing natural bursts and quiet stretches, not a tiling.
function seededActivity(seed) {
  const out = [];
  const ids = CONCEPTS.map((x) => x.id);
  let a = (seed * 2654435761) >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let energy = 0.3 + rng() * 0.3;
  for (let offset = 370; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    energy = Math.min(0.95, Math.max(0.05, energy + (rng() - 0.5) * 0.22));
    if (rng() < 0.03) energy = 0.1 + rng() * 0.8; // regime shift
    let count = 0;
    if (rng() < energy * 0.82) {
      count = 1 + Math.floor(rng() * 3) + (rng() < 0.12 ? 2 : 0);
    }
    for (let i = 0; i < count; i++) {
      out.push({ date: iso, conceptId: ids[Math.floor(rng() * ids.length)], source: "practice" });
    }
  }
  return out;
}

export const PERSONAS = [
  {
    personaId: "priya",
    activityLog: seededActivity(3),
    name: "Priya Sharma",
    stream: "BTech CSE",
    year: 2,
    cgpa: 6.4,
    arrears: 1,
    attendance: 58,
    priorPercent: 71,
    studyHoursWeek: 5,
    onTimeRatio: 0.62,
    experienceCounts: { internships: 0, projects: 2 },
    context: { internetAccess: true, tuition: true, medium: "english", commuteMinutes: 45 },
    uciInputs: { ageAtEnrollment: 19, sem1Enrolled: 6, sem1Approved: 5, sem1Evaluations: 78, sem1WithoutEvaluations: 1, sem1Grade: 12.8, admissionGrade: 142, prevQualGrade: 142, tuitionUpToDate: true, scholarshipHolder: false },
    suggestions: [
      { id: "diag-dsa-1", type: "quiz", conceptId: "dsa", predictedImpact: 12, effortWeeks: 2, confidence: 0.6, status: "completed", actualGain: 8, createdAt: null },
    ],
    concepts: {
      python: c(68, 14, 4, 0.8, "diagnostic"),
      aptitude: c(55, 9, -2, 0.7, "diagnostic"),
      communication: c(52, 5, 0, 0.5, "self"),
      dsa: c(38, 11, -3, 0.8, "quiz"),
      dbms: c(41, 10, -1, 0.8, "quiz"),
      os: c(45, 6, 2, 0.6, "quiz"),
      sql: c(35, 4, -4, 0.5, "self"),
      "web-react": c(66, 12, 6, 0.7, "project"),
      "backend-apis": c(48, 5, 1, 0.5, "project"),
      "ml-basics": c(18, 2, 0, 0.3, "self"),
    },
    components: {
      admissionPrior: comp(62, 0.7),
      academic: comp(54, 0.9),
      validatedSkills: comp(48, 0.6),
      documents: comp(70, 0.8),
      interview: comp(null, 0),
      experience: comp(25, 0.5),
    },
    documents: { transcript: "verified", resume: "pending", government_id: "verified", category_certificate: "missing", passport_photos: "verified" },
  },
  {
    personaId: "arjun",
    activityLog: seededActivity(11),
    name: "Arjun Mehta",
    stream: "BTech CSE",
    year: 3,
    cgpa: 8.6,
    arrears: 0,
    attendance: 91,
    priorPercent: 86,
    studyHoursWeek: 12,
    onTimeRatio: 0.9,
    experienceCounts: { internships: 1, projects: 3 },
    context: { internetAccess: true, tuition: false, medium: "english", commuteMinutes: 30 },
    uciInputs: { ageAtEnrollment: 20, sem1Enrolled: 6, sem1Approved: 6, sem1Evaluations: 100, sem1WithoutEvaluations: 0, sem1Grade: 17.2, admissionGrade: 172, prevQualGrade: 172, tuitionUpToDate: true, scholarshipHolder: false },
    suggestions: [],
    concepts: {
      python: c(85, 30, 3, 0.95, "quiz"),
      aptitude: c(80, 22, 2, 0.9, "diagnostic"),
      communication: c(74, 10, 5, 0.7, "interview"),
      dsa: c(78, 28, 4, 0.9, "quiz"),
      dbms: c(82, 18, 2, 0.9, "quiz"),
      os: c(76, 12, 1, 0.8, "quiz"),
      sql: c(70, 14, 6, 0.8, "project"),
      "web-react": c(82, 20, 3, 0.9, "project"),
      "backend-apis": c(75, 11, 4, 0.8, "project"),
      "ml-basics": c(62, 9, 8, 0.7, "project"),
    },
    components: {
      admissionPrior: comp(78, 0.7),
      academic: comp(86, 0.95),
      validatedSkills: comp(82, 0.9),
      documents: comp(95, 0.9),
      interview: comp(74, 0.7),
      experience: comp(68, 0.8),
    },
    documents: { transcript: "verified", resume: "verified", government_id: "verified", category_certificate: "verified", passport_photos: "verified" },
  },
];
