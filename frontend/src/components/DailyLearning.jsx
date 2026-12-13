import { useMemo, useState } from "react";
import { CONCEPT_MAP } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { isoDay, lastNDaysActivity, nextHourLabel, reminderSuggestion, todaysSuggestion } from "../lib/daily.js";

const DISMISS_KEY = "learningcurve-reminder-dismissed";
const SHORT_LABELS = {
  "Operating Systems": "OS",
  "Aptitude & Logic": "Aptitude",
  "Web (React)": "React",
  "Backend APIs": "APIs",
  "ML Basics": "ML",
};

/** Phone-style reminder pill (Overview only) — second-weakest topic, so it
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
      /* private mode — dismissal lasts this visit */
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

/** Today's suggestion + 30-day activity graph (Overview card). */
export default function DailyLearning({ profile, target, onPractice }) {
  const days = useMemo(() => lastNDaysActivity(profile, 364), [profile]);
  const suggestion = useMemo(() => todaysSuggestion(profile, target), [profile, target]);
  const concept = CONCEPT_MAP[suggestion.conceptId];
  const total = days.reduce((s, d) => s + d.count, 0);
  const todayCount = days[days.length - 1]?.count ?? 0;
  // GitHub-style grid: weeks as columns (Sun..Sat rows), padded to full weeks.
  const weeks = useMemo(() => {
    const firstDow = days.length ? new Date(`${days[0].date}T12:00:00`).getDay() : 0;
    const padded = [...Array(firstDow).fill(null), ...days];
    while (padded.length % 7 !== 0) padded.push(null);
    const out = [];
    for (let i = 0; i < padded.length; i += 7) out.push(padded.slice(i, i + 7));
    return out;
  }, [days]);
  const levelOf = (count) => (count >= 4 ? 4 : count);

  return (
    <section className="card daily-card">
      <span className="eyebrow">Daily learning</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Today&apos;s suggestion</h3>
      {concept && (
        <p className="adm-sub">
          <strong>{concept.label}</strong> is your biggest gap for {target.label} right now (
          {getConcept(profile, suggestion.conceptId).mastery}/100). Fifteen focused minutes beats
          an occasional marathon — small daily reps are what the graph below is made of.
        </p>
      )}
      <div className="quiz-nav" style={{ marginTop: 14 }}>
        <span className="adm-note">
          {total} practice sessions in the last 12 months · {todayCount} today
        </span>
        <button type="button" className="btn-primary" onClick={() => onPractice?.()}>
          Practise {concept?.label ?? ""}
        </button>
      </div>
      <div className="commit-graph" role="img" aria-label={`Practice sessions per day for the last 12 months. Total ${total}.`}>
        {weeks.map((week, wi) => (
          <div className="commit-week" key={wi}>
            {week.map((d, di) =>
              d ? (
                <i
                  key={d.date}
                  className={`commit-dot lvl${levelOf(d.count)}${d.isToday ? " today" : ""}`}
                  title={`${d.date}: ${d.count} session${d.count === 1 ? "" : "s"}`}
                />
              ) : (
                <i key={`blank-${wi}-${di}`} className="commit-dot blank" />
              )
            )}
          </div>
        ))}
      </div>
      <div className="activity-scale">
        <span>12 months ago</span>
        <span className="commit-legend">
          Less {[0, 1, 2, 3, 4].map((l) => (
            <i key={l} className={`commit-dot lvl${l}`} />
          ))} More
        </span>
        <span>Today in yellow</span>
      </div>
    </section>
  );
}
