// Faculty view logic (pure): fairness-slice summaries and mentor talking
// points from the current student's profile. Demographics are audit-only:
// they shape these summaries, never any score.
import { CONCEPTS } from "./data.js";
import { getConcept } from "./profile.js";

/** Split fairness slices into the gender pair and the programme (course) set. */
export function summariseFairnessSlices(slices = []) {
  const list = Array.isArray(slices) ? slices : [];
  const gender = list
    .filter((s) => s.kind === "gender")
    .sort((a, b) => String(a.code).localeCompare(String(b.code)))
    .map((s) => ({
      ...s,
      label: `Gender = ${s.code}`,
      dropoutPct: Math.round((s.dropout_rate ?? 0) * 100),
      recallPct: Math.round((s.recall ?? 0) * 100),
      aucPct: Math.round((s.auc ?? 0) * 100),
    }));
  const courses = list.filter((s) => s.kind === "course");
  const range = (rows, key) =>
    rows.length
      ? {
          min: Math.min(...rows.map((r) => r[key] ?? 0)),
          max: Math.max(...rows.map((r) => r[key] ?? 0)),
        }
      : null;
  const genderRecallGap =
    gender.length === 2 ? Math.abs((gender[0].recall ?? 0) - (gender[1].recall ?? 0)) : null;
  return {
    gender,
    courseCount: courses.length,
    courseRecall: range(courses, "recall"),
    courseAuc: range(courses, "auc"),
    genderRecallGapPts: genderRecallGap === null ? null : Math.round(genderRecallGap * 1000) / 10,
  };
}

/** The current student's three weakest topics, a mentor's starting point. */
export function weakestProfileConcepts(profile, count = 3) {
  return CONCEPTS.map(({ id, label }) => ({ conceptId: id, label, ...getConcept(profile, id) }))
    .sort((a, b) => a.mastery - b.mastery || a.label.localeCompare(b.label))
    .slice(0, count);
}

/** Plain-language support notes for a mentor conversation (never a verdict). */
export function supportNotes(profile) {
  const notes = [];
  if (profile?.attendance != null && profile.attendance < 75) {
    notes.push(`Attendance is at ${profile.attendance}%, worth a gentle check-in on what's getting in the way.`);
  }
  if (profile?.arrears != null && profile.arrears > 0) {
    notes.push(`${profile.arrears} active backlog${profile.arrears === 1 ? "" : "s"}, clearing these lifts both gates and confidence.`);
  }
  if (profile?.studyHoursWeek != null && profile.studyHoursWeek < 4) {
    notes.push(`Study time is about ${profile.studyHoursWeek}h/week, small daily slots beat weekend marathons.`);
  }
  return notes;
}

const SEVERITY_RANK = { low: 0, medium: 1, high: 2 };

/**
 * Build a support signal from a synthetic demo profile. Every reason names the
 * measure and the value that raised it, so a mentor can check the data instead
 * of trusting a label.
 */
export function supportSignal(profile = {}) {
  const reasons = [];
  const push = (measure, value, why, severity) =>
    reasons.push({ measure, value, why, severity });

  if (profile.attendance != null) {
    if (profile.attendance < 60) {
      push("Attendance", `${profile.attendance}%`, "Below 60% is an early absence signal, not a verdict.", "high");
    } else if (profile.attendance < 75) {
      push("Attendance", `${profile.attendance}%`, "Below the usual 75% eligibility line.", "medium");
    }
  }
  if (profile.arrears != null && profile.arrears > 0) {
    push("Active backlogs", String(profile.arrears),
      profile.arrears >= 2 ? "Two or more backlogs bind the readiness gate." : "One backlog can become two without a plan.",
      profile.arrears >= 2 ? "high" : "medium");
  }
  if (profile.cgpa != null && profile.cgpa < 6) {
    push("CGPA", profile.cgpa.toFixed(1), "Below the 6.0 product gate; verify against the institution's own rule.", "high");
  }
  if (profile.studyHoursWeek != null && profile.studyHoursWeek < 4) {
    push("Weekly study hours", `${profile.studyHoursWeek}h`, "Under four focused hours a week slows every plan.", "medium");
  }

  const level = reasons.reduce(
    (worst, r) => (SEVERITY_RANK[r.severity] > SEVERITY_RANK[worst] ? r.severity : worst),
    "low"
  );
  return { level, reasons };
}

/** Pick one proposal for the highest-severity signal. Never applies it. */
export function proposeIntervention(profile = {}) {
  const signal = supportSignal(profile);
  const top = [...signal.reasons].sort(
    (a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]
  )[0];
  if (!top) return null;
  if (top.measure === "Attendance") {
    return {
      id: "attendance-recovery",
      label: "Attendance recovery plan",
      detail: "Advisor check-in plus two catch-up slots for four weeks, then review attendance again.",
      measure: "attendance",
      change: 15,
    };
  }
  if (top.measure === "Active backlogs") {
    return {
      id: "backlog-clearing",
      label: "Backlog clearing plan",
      detail: "One supervised problem set a week and a faculty review before the next exam window.",
      measure: "arrears",
      change: -1,
    };
  }
  return {
    id: "study-structure",
    label: "Structured study plan",
    detail: "Three short evening slots a week with a visible checklist, reviewed after two weeks.",
    measure: "studyHoursWeek",
    change: 3,
  };
}

/**
 * Simulate the follow-up on a copy. The demo never writes a real student
 * record; the returned object is only for the before/after display.
 */
export function simulateFollowUp(profile = {}, proposal = null) {
  if (!proposal) return { profile: { ...profile }, signal: supportSignal(profile) };
  const next = { ...profile };
  if (proposal.measure === "attendance" && next.attendance != null) {
    next.attendance = Math.min(100, Math.round(next.attendance + proposal.change));
  } else if (proposal.measure === "arrears" && next.arrears != null) {
    next.arrears = Math.max(0, Math.round(next.arrears + proposal.change));
  } else if (proposal.measure === "studyHoursWeek" && next.studyHoursWeek != null) {
    next.studyHoursWeek = Math.max(0, Math.round((next.studyHoursWeek + proposal.change) * 10) / 10);
  }
  return { profile: next, signal: supportSignal(next) };
}
