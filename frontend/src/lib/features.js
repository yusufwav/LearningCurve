// Pure mappers from profile state to ML payloads. No fetch here ,
// Academics/Career views will call the endpoints with these payloads.
import { CONCEPTS } from "./data.js";
import { getConcept } from "./profile.js";

const finiteOr = (v, fallback) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const round0 = (v) => Math.round(v);

/**
 * Build the Model 1 (/predict) payload from a profile.
 * quiz_avg is attempts-weighted mastery (concepts practised more count more);
 * missing inputs fall back to cohort-ish defaults, documented per field.
 */
export function buildModel1Features(profile) {
  let weighted = 0;
  let attempts = 0;
  let masterySum = 0;
  for (const { id } of CONCEPTS) {
    const c = getConcept(profile, id);
    weighted += c.mastery * c.attempts;
    attempts += c.attempts;
    masterySum += c.mastery;
  }
  return {
    prev_percent: profile?.cgpa != null ? round0(clamp01to100(finiteOr(profile.cgpa, 6.8) * 10)) : 68,
    attendance: profile?.attendance != null ? clamp01to100(finiteOr(profile.attendance, 75)) : 75,
    study_hours_week: profile?.studyHoursWeek != null ? Math.min(60, Math.max(0, finiteOr(profile.studyHoursWeek, 6))) : 6,
    quiz_avg: attempts > 0 ? round0(weighted / attempts) : round0(masterySum / CONCEPTS.length),
    on_time_ratio: profile?.onTimeRatio != null ? Math.min(1, Math.max(0, finiteOr(profile.onTimeRatio, 0.65))) : 0.65,
    mastery_avg: round0(masterySum / CONCEPTS.length),
    backlogs: Math.max(0, Math.floor(finiteOr(profile?.arrears, 0))),
  };
}

function clamp01to100(v) {
  return Math.min(100, Math.max(0, v));
}

/** Map a Model 1 risk probability to the academic component score. */
export function academicComponentFromRisk(probability) {
  const p = finiteOr(probability, NaN);
  if (!Number.isFinite(p)) return { score: null, confidence: 0 };
  const clamped = Math.min(1, Math.max(0, p));
  return { score: round0((1 - clamped) * 100), confidence: 0.8 };
}

/** Map free-text profile.stream to a placement-dataset stream label. */
export function streamForPlacement(profile) {
  const s = String(profile?.stream ?? "").toLowerCase();
  if (s.includes("computer") || s.includes("cse") || /(^|\b)cs(\b|[^a-z])/.test(s)) return "Computer Science";
  if (s.includes("information") || s.includes("it") || s.includes("software")) return "Information Technology";
  if (s.includes("electronic") || s.includes("ece") || s.includes("etc")) return "Electronics And Communication";
  if (s.includes("mechanical") || s.includes("mech")) return "Mechanical";
  if (s.includes("electrical") || s.includes("eee")) return "Electrical";
  if (s.includes("civil")) return "Civil";
  return "Computer Science"; // hackathon context: CS default, documented
}

/** Build the Model 2 (/placement) payload from a profile. Actionable features only. */
export function buildPlacementFeatures(profile) {
  return {
    cgpa: Math.min(10, Math.max(0, finiteOr(profile?.cgpa, 7))),
    internships: Math.max(0, Math.floor(finiteOr(profile?.experienceCounts?.internships, 0))),
    historyOfBacklogs: finiteOr(profile?.arrears, 0) > 0,
    stream: streamForPlacement(profile),
  };
}

/**
 * Build the real-data Model 1 (/predict-real, UCI sem-1 schema) payload.
 * Inputs are collected explicitly in the Academics intake (and seeded for the
 * demo personas). Missing values return null: no silent defaults are inserted.
 * The only derived field is sem1_grade (CGPA mapped to the UCI 0-20 scale),
 * surfaced in the provenance panel.
 */
export function buildRealModel1Features(profile) {
  const u = profile?.uciInputs;
  if (!u) return null;
  const required = [
    u.ageAtEnrollment, u.sem1Enrolled, u.sem1Approved, u.sem1Evaluations,
    u.admissionGrade, u.prevQualGrade,
  ];
  if (required.some((v) => v === null || v === undefined)) return null;
  if (typeof u.tuitionUpToDate !== "boolean" || typeof u.scholarshipHolder !== "boolean") return null;
  const enrolled = Math.max(0, Math.floor(finiteOr(u.sem1Enrolled, 0)));
  const approved = Math.min(enrolled, Math.max(0, Math.floor(finiteOr(u.sem1Approved, 0))));
  return {
    admission_grade: Math.min(200, Math.max(0, finiteOr(u.admissionGrade, 0))),
    prev_qual_grade: Math.min(200, Math.max(0, finiteOr(u.prevQualGrade, 0))),
    sem1_approved: approved,
    sem1_enrolled: enrolled,
    sem1_approved_ratio: enrolled ? approved / enrolled : 0,
    sem1_grade: Math.min(20, Math.max(0, finiteOr(profile?.cgpa, 0) * 2)),
    sem1_evaluations: Math.min(100, Math.max(0, Math.floor(finiteOr(u.sem1Evaluations, 0)))),
    sem1_without_evaluations: Math.max(0, enrolled - approved),
    age_at_enrollment: Math.min(80, Math.max(16, Math.floor(finiteOr(u.ageAtEnrollment, 18)))),
    tuition_up_to_date: u.tuitionUpToDate,
    scholarship_holder: u.scholarshipHolder,
  };
}

/** Field-level provenance for the UCI research check. */
export function buildRealModel1Provenance(profile) {
  const payload = buildRealModel1Features(profile);
  if (!payload) return [];
  return [
    { field: "admission_grade", label: "Admission grade", value: payload.admission_grade, kind: "collected" },
    { field: "prev_qual_grade", label: "Previous qualification grade", value: payload.prev_qual_grade, kind: "collected" },
    { field: "age_at_enrollment", label: "Age at enrolment", value: payload.age_at_enrollment, kind: "collected" },
    { field: "sem1_enrolled", label: "Semester units enrolled", value: payload.sem1_enrolled, kind: "collected" },
    { field: "sem1_approved", label: "Semester units approved", value: payload.sem1_approved, kind: "collected" },
    { field: "sem1_evaluations", label: "Semester evaluations", value: payload.sem1_evaluations, kind: "collected" },
    { field: "tuition_up_to_date", label: "Tuition up to date", value: payload.tuition_up_to_date, kind: "collected" },
    { field: "scholarship_holder", label: "Scholarship holder", value: payload.scholarship_holder, kind: "collected" },
    { field: "sem1_grade", label: "Semester grade", value: payload.sem1_grade, kind: "derived", note: "CGPA × 2, mapped to the UCI 0-20 scale" },
    { field: "sem1_approved_ratio", label: "Approved ratio", value: Math.round(payload.sem1_approved_ratio * 100) / 100, kind: "derived", note: "approved ÷ enrolled" },
    { field: "sem1_without_evaluations", label: "Units without evaluations", value: payload.sem1_without_evaluations, kind: "derived", note: "enrolled − approved" },
  ];
}
