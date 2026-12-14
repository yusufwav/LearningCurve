// Pure mappers from profile state to ML payloads. No fetch here ,
// Academics/Career views will call the endpoints with these payloads.
import { CONCEPTS } from "./data.js";
import { getConcept } from "./profile.js";

const finiteOr = (v, fallback) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const finiteOrNull = (v) => {
  if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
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

/** Map free-text profile.stream to a placement-dataset stream label, or null. */
export function streamForPlacement(profile) {
  const s = String(profile?.stream ?? "").toLowerCase().trim();
  if (!s || s === "unknown") return null;
  if (s.includes("computer") || s.includes("cse") || /(^|\b)cs(\b|[^a-z])/.test(s)) return "Computer Science";
  if (s.includes("information") || s.includes("it") || s.includes("software")) return "Information Technology";
  if (s.includes("electronic") || s.includes("ece") || s.includes("etc")) return "Electronics And Communication";
  if (s.includes("mechanical") || s.includes("mech")) return "Mechanical";
  if (s.includes("electrical") || s.includes("eee")) return "Electrical";
  if (s.includes("civil")) return "Civil";
  return null;
}

/**
 * Build the Model 2 (/placement) payload from a profile. Actionable features
 * only. Missing or unrecognised values stay missing: the caller must not call
 * the model with invented defaults.
 */
export function buildPlacementFeatures(profile) {
  const missing = [];
  const cgpa = finiteOrNull(profile?.cgpa);
  if (cgpa === null || cgpa < 0 || cgpa > 10) missing.push("CGPA on the 0 to 10 scale");
  const internships = finiteOrNull(profile?.experienceCounts?.internships);
  if (internships === null || internships < 0) missing.push("internship count");
  const arrears = finiteOrNull(profile?.arrears);
  if (arrears === null || arrears < 0) missing.push("active backlog count");
  const stream = streamForPlacement(profile);
  if (!stream) missing.push("stream");
  if (missing.length) return { ok: false, missing, features: null };
  return {
    ok: true,
    missing: [],
    features: {
      cgpa,
      internships: Math.floor(internships),
      historyOfBacklogs: arrears > 0,
      stream,
    },
  };
}

export const UCI_DATASET_NOTE =
  "The UCI model was trained on a Portuguese higher-education dataset. It is a research check, " +
  "not a model validated for Indian colleges or a prediction about you.";

function inRange(value, lo, hi) {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
}

/**
 * Build the real-data Model 1 (/predict-real, UCI sem-1 schema) payload.
 * Every field is either collected in the Academics intake or derived from
 * collected values. Out-of-range input returns null instead of being clamped,
 * so a wrong number is never quietly turned into a plausible one.
 *
 * sem1_grade is the first-semester grade on the UCI 0-20 scale. It is entered
 * directly and never converted from a 10-point CGPA, because the two scales
 * are different grading contexts.
 */
export function buildRealModel1Features(profile) {
  const u = profile?.uciInputs;
  if (!u) return null;
  const enrolled = inRange(u.sem1Enrolled, 0, 60);
  const approved = inRange(u.sem1Approved, 0, 60);
  const without = inRange(u.sem1WithoutEvaluations, 0, 60);
  const payload = {
    admission_grade: inRange(u.admissionGrade, 0, 200),
    prev_qual_grade: inRange(u.prevQualGrade, 0, 200),
    sem1_approved: approved == null ? null : Math.floor(approved),
    sem1_enrolled: enrolled == null ? null : Math.floor(enrolled),
    sem1_grade: inRange(u.sem1Grade, 0, 20),
    sem1_evaluations: inRange(u.sem1Evaluations, 0, 100),
    sem1_without_evaluations: without == null ? null : Math.floor(without),
    age_at_enrollment: inRange(u.ageAtEnrollment, 16, 80),
    tuition_up_to_date: typeof u.tuitionUpToDate === "boolean" ? u.tuitionUpToDate : null,
    scholarship_holder: typeof u.scholarshipHolder === "boolean" ? u.scholarshipHolder : null,
  };
  if (Object.values(payload).some((v) => v === null)) return null;
  if (payload.sem1_enrolled === 0) return null;
  if (payload.sem1_approved > payload.sem1_enrolled) return null;
  if (payload.sem1_without_evaluations > payload.sem1_enrolled) return null;
  payload.sem1_evaluations = Math.floor(payload.sem1_evaluations);
  payload.age_at_enrollment = Math.floor(payload.age_at_enrollment);
  payload.admission_grade = Math.round(payload.admission_grade * 10) / 10;
  payload.prev_qual_grade = Math.round(payload.prev_qual_grade * 10) / 10;
  payload.sem1_grade = Math.round(payload.sem1_grade * 10) / 10;
  payload.sem1_approved_ratio = payload.sem1_approved / payload.sem1_enrolled;
  return payload;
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
    { field: "sem1_grade", label: "Semester grade (UCI 0-20)", value: payload.sem1_grade, kind: "collected", note: "entered directly, not converted from CGPA" },
    { field: "sem1_without_evaluations", label: "Units without evaluations", value: payload.sem1_without_evaluations, kind: "collected" },
    { field: "tuition_up_to_date", label: "Tuition up to date", value: payload.tuition_up_to_date, kind: "collected" },
    { field: "scholarship_holder", label: "Scholarship holder", value: payload.scholarship_holder, kind: "collected" },
    { field: "sem1_approved_ratio", label: "Approved ratio", value: Math.round(payload.sem1_approved_ratio * 100) / 100, kind: "derived", note: "approved ÷ enrolled" },
  ];
}
