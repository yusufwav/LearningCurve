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

/** The current student's three weakest topics — a mentor's starting point. */
export function weakestProfileConcepts(profile, count = 3) {
  return CONCEPTS.map(({ id, label }) => ({ conceptId: id, label, ...getConcept(profile, id) }))
    .sort((a, b) => a.mastery - b.mastery || a.label.localeCompare(b.label))
    .slice(0, count);
}

/** Plain-language support notes for a mentor conversation (never a verdict). */
export function supportNotes(profile) {
  const notes = [];
  if (profile?.attendance != null && profile.attendance < 75) {
    notes.push(`Attendance is at ${profile.attendance}% — worth a gentle check-in on what's getting in the way.`);
  }
  if (profile?.arrears != null && profile.arrears > 0) {
    notes.push(`${profile.arrears} active backlog${profile.arrears === 1 ? "" : "s"} — clearing these lifts both gates and confidence.`);
  }
  if (profile?.studyHoursWeek != null && profile.studyHoursWeek < 4) {
    notes.push(`Study time is about ${profile.studyHoursWeek}h/week — small daily slots beat weekend marathons.`);
  }
  return notes;
}
