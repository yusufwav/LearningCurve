import { useMemo, useState } from "react";
import { CONCEPT_MAP } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { isoDay, lastNDaysActivity, nextHourLabel, todaysSuggestion } from "../lib/daily.js";

const DISMISS_KEY = "learningcurve-reminder-dismissed";

/** Phone-style reminder that drops in at the top of Overview only. */
export function ReminderToast({ profile, target, onPractice }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === isoDay(new Date());
    } catch {
      return false;
    }
  });
  const suggestion = useMemo(() => todaysSuggestion(profile, target), [profile, target]);
  const concept = CONCEPT_MAP[suggestion.conceptId];
  if (dismissed || !concept) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, isoDay(new Date()));
    } catch {
      /* private mode — dismissal lasts this visit */
    }
  };
  return (
    <div className="phone-notif" role="status" aria-live="polite">
      <span className="phone-notif-icon" aria-hidden="true">LC</span>
      <div className="phone-notif-body">
        <p className="phone-notif-head">LearningCurve · today</p>
        <p className="phone-notif-text">
          Reminder to practise {concept.label} at {nextHourLabel()} today — it's your biggest
          gap for {target.label} ({getConcept(profile, suggestion.conceptId).mastery}/100 now).
        </p>
      </div>
      <span className="phone-notif-actions">
        <button
          type="button"
          className="btn-primary phone-notif-go"
          onClick={() => {
            dismiss();
            onPractice?.();
          }}
        >
          Practice
        </button>
        <button type="button" className="btn-ghost phone-notif-x" onClick={dismiss} aria-label="Dismiss reminder">
          ×
        </button>
      </span>
    </div>
  );
}

/** Today's suggestion + 30-day activity graph (Overview card). */
export default function DailyLearning({ profile, target, onPractice }) {
  const days = useMemo(() => lastNDaysActivity(profile, 30), [profile]);
  const suggestion = useMemo(() => todaysSuggestion(profile, target), [profile, target]);
  const concept = CONCEPT_MAP[suggestion.conceptId];
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((s, d) => s + d.count, 0);
  const todayCount = days[days.length - 1]?.count ?? 0;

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
          {total} practice sessions in the last 30 days · {todayCount} today
        </span>
        <button type="button" className="btn-primary" onClick={() => onPractice?.()}>
          Practise {concept?.label ?? ""}
        </button>
      </div>
      <div className="activity-bars" role="img" aria-label={`Practice sessions per day for the last 30 days. Total ${total}.`}>
        {days.map((d) => (
          <i
            key={d.date}
            className={`activity-bar${d.isToday ? " today" : ""}${d.count === 0 ? " zero" : ""}`}
            style={{ height: `${Math.max(4, Math.round((d.count / max) * 100))}%` }}
            title={`${d.date}: ${d.count} session${d.count === 1 ? "" : "s"}`}
          />
        ))}
      </div>
      <div className="activity-scale">
        <span>30 days ago</span>
        <span>Today highlighted</span>
      </div>
    </section>
  );
}
