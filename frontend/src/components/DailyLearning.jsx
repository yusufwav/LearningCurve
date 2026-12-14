import { useMemo, useState } from "react";
import { CONCEPT_MAP, PERSONAS } from "../lib/data.js";
import { buildYearGrid, isoDay, mergeSeededHistory, nextHourLabel, reminderSuggestion, todaysSuggestion } from "../lib/daily.js";

const DISMISS_KEY = "learningcurve-reminder-dismissed";
const SHORT_LABELS = {
  "Operating Systems": "OS",
  "Aptitude & Logic": "Aptitude",
  "Web (React)": "React",
  "Backend APIs": "APIs",
  "ML Basics": "ML",
};

/** Phone-style reminder pill (Overview only), second-weakest topic, so it
 *  doesn't duplicate the daily suggestion card. Dismissal animates out. */
export function ReminderToast({ profile, target }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === isoDay(new Date());
    } catch {
      return false;
    }
  });
  const [leaving, setLeaving] = useState(false);
  const suggestion = useMemo(() => reminderSuggestion(profile, target), [profile, target]);
  const concept = CONCEPT_MAP[suggestion.conceptId];
  if (dismissed || !concept) return null;
  const dismiss = () => {
    if (leaving) return;
    setLeaving(true);
    try {
      localStorage.setItem(DISMISS_KEY, isoDay(new Date()));
    } catch {
      /* private mode, dismissal lasts this visit */
    }
    window.setTimeout(() => setDismissed(true), 380);
  };
  const short = SHORT_LABELS[concept.label] ?? concept.label;
  return (
    <div className={`phone-notif${leaving ? " leaving" : ""}`} role="status" aria-live="polite">
      <span className="phone-notif-icon" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 20 20" fill="none">
          <path d="M10 2.5L17.5 16H2.5L10 2.5Z" stroke="#E8B54D" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      </span>
      <p className="phone-notif-text">Reminder: practise {short} at {nextHourLabel()} today</p>
      <button type="button" className="phone-notif-x" onClick={dismiss} aria-label="Dismiss reminder">
        ×
      </button>
    </div>
  );
}

// The heatmap is a static prototype: the window is pinned to this date, so
// the pattern and the yellow "today" cell never move with the real clock.
const MAP_ANCHOR = new Date(2026, 11, 14);
const MAP_CELLS = 53 * 7;

/** Today's suggestion + a static 12-month study history (Overview card). */
export default function DailyLearning({ profile, target, onPractice }) {
  const suggestion = useMemo(() => todaysSuggestion(profile, target), [profile, target]);
  const concept = CONCEPT_MAP[suggestion.conceptId];
  // Persona profiles merge the seeded year so the demo history looks lived in.
  const { weeks, total } = useMemo(() => {
    const seed = PERSONAS.find((p) => p.personaId === profile.personaId);
    const source = seed
      ? { ...profile, activityLog: mergeSeededHistory(profile, seed.activityLog) }
      : profile;
    return buildYearGrid(source, MAP_ANCHOR);
  }, [profile]);
  const levelOf = (count) => (count >= 4 ? 4 : count);

  // Rotate the 53x7 calendar so the anchor day is index 364: the first row
  // of the last column, i.e. the top-right corner of the grid.
  const cells = useMemo(() => {
    const flat = weeks.flat();
    const anchorIndex = flat.findIndex((d) => d.isToday);
    if (anchorIndex < 0 || flat.length !== MAP_CELLS) return flat;
    const target = MAP_CELLS - 7;
    const shift = ((target - anchorIndex) % MAP_CELLS + MAP_CELLS) % MAP_CELLS;
    return flat.map((_, i) => flat[(i - shift + MAP_CELLS) % MAP_CELLS]);
  }, [weeks]);

  return (
    <section className="card daily-card">
      <span className="eyebrow">Daily learning</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Today&apos;s suggestion</h3>
      {concept && (
        <p className="adm-sub">
          Fifteen focused minutes beats an occasional marathon. Small daily reps are what the
          graph below is made of.
        </p>
      )}
      <div className="quiz-nav" style={{ marginTop: 14 }}>
        <span className="adm-note">{total} practice sessions in the last 12 months</span>
        <button type="button" className="btn-primary" onClick={() => onPractice?.()}>
          Practise {concept?.label ?? ""}
        </button>
      </div>
      <div className="commit-graph" role="img" aria-label={`Practice sessions per day for the last 12 months. Total ${total}.`}>
        {cells.map((d) => (
          <i
            key={d.date}
            className={`commit-dot lvl${levelOf(d.count)}${d.isToday ? " today" : ""}`}
            title={`${d.date}: ${d.count} session${d.count === 1 ? "" : "s"}`}
          />
        ))}
      </div>
      <div className="activity-scale">
        <span className="scale-start">12 months ago</span>
        <span className="commit-legend">
          Less {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`commit-dot lvl${l}`} />
          ))} More
        </span>
        <span className="scale-today">Today in yellow</span>
      </div>
    </section>
  );
}
