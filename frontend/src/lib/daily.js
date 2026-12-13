// Daily learning loop (pure): 30-day activity series, today's suggested
// topic, reminder timing, and curated external practice resources.
import { weakestConceptForTarget } from "./practice.js";
import { getConcept } from "./profile.js";

export const isoDay = (d) => {
  const date = d instanceof Date ? d : new Date(d);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
};

/** Session counts for the last `days` days (oldest → today). */
export function lastNDaysActivity(profile, days = 30, today = new Date()) {
  const counts = new Map();
  for (const e of profile?.activityLog ?? []) {
    if (e?.date) counts.set(e.date, (counts.get(e.date) ?? 0) + 1);
  }
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const iso = isoDay(d);
    out.push({ date: iso, count: counts.get(iso) ?? 0, isToday: i === 0 });
  }
  return out;
}

/** Today's suggested practice topic: the weakest goal-topic for the target. */
export function todaysSuggestion(profile, target) {
  const conceptId = weakestConceptForTarget(profile, target);
  return { conceptId };
}

/**
 * Exact-rectangle year grid: 53 week-columns (Sun..Sat rows) ending with the
 * week containing `today`. Cells after today exist (count 0) so the grid is
 * a perfect rectangle — no missing top-left or overhanging top-right.
 */
export function buildYearGrid(profile, today = new Date()) {
  const counts = new Map();
  for (const e of profile?.activityLog ?? []) {
    if (e?.date) counts.set(e.date, (counts.get(e.date) ?? 0) + 1);
  }
  const endSat = new Date(today);
  endSat.setDate(endSat.getDate() + (6 - endSat.getDay()));
  const start = new Date(endSat);
  start.setDate(start.getDate() - 370); // Sunday, 53 weeks back
  const weeks = [];
  let total = 0;
  const cursor = new Date(start);
  while (cursor <= endSat) {
    const week = [];
    for (let row = 0; row < 7; row++) {
      const iso = isoDay(cursor);
      const count = counts.get(iso) ?? 0;
      total += count;
      week.push({ date: iso, count, isToday: iso === isoDay(today) });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }
  return { weeks, total, todayCount: counts.get(isoDay(today)) ?? 0 };
}

/**
 * Merge a persona's seeded year with real stored sessions: per
 * (date|concept|source) key, keep the larger count — new seeded patterns
 * replace old ones while genuine user sessions are preserved.
 */
export function mergeSeededHistory(profile, seedLog) {
  const keyOf = (e) => `${e.date}|${e.conceptId}|${e.source}`;
  const counts = new Map();
  for (const e of seedLog ?? []) counts.set(keyOf(e), (counts.get(keyOf(e)) ?? 0) + 1);
  const storedCounts = new Map();
  for (const e of profile?.activityLog ?? []) {
    storedCounts.set(keyOf(e), (storedCounts.get(keyOf(e)) ?? 0) + 1);
  }
  for (const [k, c] of storedCounts) {
    if (c > (counts.get(k) ?? 0)) counts.set(k, c);
  }
  const merged = [];
  for (const [k, c] of counts) {
    const [date, conceptId, source] = k.split("|");
    for (let i = 0; i < c; i++) merged.push({ date, conceptId, source });
  }
  return merged.sort((x, y) => x.date.localeCompare(y.date));
}

/** Second-weakest goal-topic — used by the reminder so it doesn't duplicate the card. */
export function reminderSuggestion(profile, target) {
  const first = todaysSuggestion(profile, target).conceptId;
  const sorted = Object.entries(target?.conceptTargets ?? {})
    .map(([conceptId, goal]) => ({ conceptId, gap: goal - getConcept(profile, conceptId).mastery }))
    .sort((a, b) => b.gap - a.gap);
  const second = sorted.find((s) => s.conceptId !== first);
  return { conceptId: second?.conceptId ?? first };
}

/** Next full hour from now, "14:00" style (for the reminder notification). */
export function nextHourLabel(now = new Date()) {
  const d = new Date(now);
  d.setHours(d.getHours() + 1, 0, 0, 0);
  return `${String(d.getHours()).padStart(2, "0")}:00`;
}

// Curated interactive-learning links per concept (link-out only; nothing is
// scraped or copied). Blurbs say what the site is good for.
export const CONCEPT_RESOURCES = {
  python: [
    { name: "Exercism Python Track", url: "https://exercism.org/tracks/python", blurb: "Free mentored coding exercises", free: true },
    { name: "CS50's Python (Harvard, free)", url: "https://cs50.harvard.edu/python/2022/", blurb: "Full interactive course on edX", free: true },
    { name: "Python Official Tutorial", url: "https://docs.python.org/3/tutorial/", blurb: "The definitive built-in reference", free: true },
  ],
  aptitude: [
    { name: "IndiaBix Aptitude", url: "https://www.indiabix.com/aptitude/questions-and-answers/", blurb: "Placement-style MCQs with explanations", free: true },
    { name: "Testbook Aptitude Practice", url: "https://testbook.com/aptitude", blurb: "Free SSC/banking-style sets", free: true },
    { name: "Khan Academy (Math)", url: "https://www.khanacademy.org/math", blurb: "Percentages, ratios and algebra foundations", free: true },
  ],
  communication: [
    { name: "Coursera: Speak to Lead (Public Speaking)", url: "https://www.coursera.org/learn/public-speaking", blurb: "Structured speaking practice", free: false },
    { name: "Toastmasters International", url: "https://www.toastmasters.org", blurb: "Find a free guest club meeting near you", free: true },
    { name: "Coursera: Communication Skills", url: "https://www.coursera.org/learn/communication-skills", blurb: "Workplace communication courses", free: false },
  ],
  dsa: [
    { name: "LeetCode", url: "https://leetcode.com/problemset/", blurb: "The interview-standard problem sets", free: true },
    { name: "NeetCode", url: "https://neetcode.io", blurb: "Curated roadmaps by pattern", free: true },
    { name: "takeUforward (Striver)", url: "https://takeuforward.org", blurb: "Free DSA sheets popular in India", free: true },
  ],
  dbms: [
    { name: "SQLZoo", url: "https://sqlzoo.net", blurb: "Learn-by-doing SQL/DBMS tutorials", free: true },
    { name: "Mode SQL Tutorial", url: "https://mode.com/sql-tutorial", blurb: "Interactive SQL lessons", free: true },
    { name: "PostgreSQL Docs", url: "https://www.postgresql.org/docs/", blurb: "Official deep reference", free: true },
  ],
  os: [
    { name: "OSTeP (Operating Systems: Three Easy Pieces)", url: "https://pages.cs.wisc.edu/~remzi/OSTEP/", blurb: "The free classic OS textbook", free: true },
    { name: "MIT OCW 6.1810 Operating System Engineering", url: "https://ocw.mit.edu/courses/6-1810-operating-system-engineering-spring-2023/", blurb: "MIT's xv6 labs course", free: true },
    { name: "TutorialsPoint OS", url: "https://www.tutorialspoint.com/operating_system/", blurb: "Quick revision notes by topic", free: true },
  ],
  sql: [
    { name: "SQLZoo", url: "https://sqlzoo.net", blurb: "Interactive SELECT/JOIN drills", free: true },
    { name: "Mode SQL Tutorial", url: "https://mode.com/sql-tutorial", blurb: "From basics to window functions", free: true },
    { name: "LeetCode SQL 50", url: "https://leetcode.com/problemset/sql/", blurb: "Interview SQL practice set", free: true },
  ],
  "web-react": [
    { name: "The Odin Project", url: "https://www.theodinproject.com", blurb: "Full-stack web path incl. React", free: true },
    { name: "React Official Learn", url: "https://react.dev/learn", blurb: "Interactive React tutorial from Meta", free: true },
    { name: "freeCodeCamp", url: "https://www.freecodecamp.org/learn", blurb: "Project-based frontend courses", free: true },
  ],
  "backend-apis": [
    { name: "roadmap.sh Backend", url: "https://roadmap.sh/backend", blurb: "Visual backend learning roadmap", free: true },
    { name: "MDN HTTP Guide", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP", blurb: "How HTTP actually works", free: true },
    { name: "Postman API Learning Center", url: "https://learning.postman.com", blurb: "APIs and testing fundamentals", free: true },
  ],
  "ml-basics": [
    { name: "Kaggle Learn", url: "https://www.kaggle.com/learn", blurb: "Free hands-on ML micro-courses", free: true },
    { name: "Andrew Ng ML Specialization (Coursera)", url: "https://www.coursera.org/specializations/machine-learning-introduction", blurb: "The standard ML foundation course", free: false },
    { name: "fast.ai Practical Deep Learning", url: "https://course.fast.ai", blurb: "Top-down deep learning, free", free: true },
  ],
};
