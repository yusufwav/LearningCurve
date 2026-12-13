// "Day in the life" career simulator: authored first-week scenarios per
// target role. Each day has a routine task, a tough task, and a unique
// task; answers are scored by keyword coverage, or by the BYOK judge when
// a key is configured (same contract as interview.js).
import { normalizeNumberWords } from "./interview.js";

const T = (id, kind, conceptId, title, brief, prompt, keywords) => ({
  id, kind, conceptId, title, brief, prompt, keywords,
});

export const ROLE_BLURBS = {
  sde: "Software engineers mostly turn tickets into working code: small fixes, reviews, debugging weird failures, and explaining your changes to people who didn't write them. The days are a mix of quiet focus and sudden fires.",
  "data-analyst": "Analysts spend their days cleaning messy data, answering business questions with SQL and charts, and defending their numbers in meetings. Half detective work, half storytelling.",
  "it-services": "IT services engineers keep big companies' systems running for clients: support tickets, deployments, testing, and calm communication when something breaks at the worst possible time.",
  govt: "Government and banking roles run on files, verification, deadlines and the public: accuracy and patience matter more than speed, and every decision leaves a paper trail.",
};

export const DAY_SCENARIOS = {
  sde: [
    {
      id: "sde-startup",
      title: "Day one at a product startup · Bengaluru",
      intro: "Nine people, one product, standup at 10. Your mentor drops your first ticket at 10:15 — a login bug report from a user who 'sometimes' gets logged out.",
      tasks: [
        T("sde-startup-1", "routine", "dsa", "Your first ticket: the flaky logout", "A user reports being logged out randomly. Reproduce it locally first.", "Write your plan: how will you reproduce, isolate, and fix this bug, and how will you prove the fix works?", ["reproduce", "error", "log", "fix", "test", "edge case"]),
        T("sde-startup-2", "tough", "communication", "A sharp code review", "A senior reviews your first pull request and questions your approach in front of the team channel.", "Draft your reply: how do you respond, what do you change, and what do you defend — professionally?", ["explain", "reason", "change", "agree", "thanks", "learn"]),
        T("sde-startup-3", "unique", "os", "Production goes down at 4pm", "Sentry goes red during peak traffic. The CTO joins the call. Heartbeat: fast.", "Write your first three actions in the incident channel: what do you check, how do you reduce damage, and how do you communicate?", ["logs", "rollback", "monitor", "communicate", "status", "priority"]),
      ],
    },
    {
      id: "sde-services",
      title: "Day one at a services MNC · Hyderabad",
      intro: "400 people on your floor, a client project, and a process for everything. Today: standup, timesheets, and your first real ticket from the client queue.",
      tasks: [
        T("sde-services-1", "routine", "aptitude", "Standup and timesheets", "Your first standup: yesterday nothing (you just joined), today one ticket, blockers none. Then 30 minutes of process training.", "Write your standup update in three crisp lines, and say how you'll keep your timesheet honest.", ["yesterday", "today", "blocker", "ticket", "deadline"]),
        T("sde-services-2", "tough", "backend-apis", "The client changes the requirement", "Halfway through your sprint task, the client coordinator messages: the report format changed. Delivery is Friday.", "Write your response: what do you clarify, what do you estimate, and how do you protect the deadline without saying a flat no?", ["clarify", "scope", "estimate", "deadline", "confirm", "impact"]),
        T("sde-services-3", "unique", "dbms", "A legacy codebase with no map", "You open a 6-year-old codebase. No recent docs, the original author left in 2022. Your first job: understand one module.", "Describe how you would explore it safely: where do you start, what do you run, and what do you write down for the next person?", ["explore", "run", "tests", "document", "structure", "search"]),
      ],
    },
    {
      id: "sde-fintech",
      title: "Day one at a fintech · Mumbai",
      intro: "Payments product, RBI-regulated, everything logged. Your buddy for the week walks you through staging, then the payment team's morning huddle starts.",
      tasks: [
        T("sde-fintech-1", "routine", "backend-apis", "Test the KYC upload API", "New joining task: verify the KYC upload endpoint handles wrong file types and oversized images.", "List your test cases: what inputs, what expected responses, and what would you flag as a bug vs a note?", ["valid", "invalid", "status code", "response", "edge case", "size"]),
        T("sde-fintech-2", "tough", "dbms", "Payments don't reconcile", "Morning report: 40 payments are in the database but missing from the bank file. Finance is waiting.", "Write your investigation plan: what do you query, compare, and escalate, in what order?", ["query", "compare", "transaction", "missing", "reconcile", "escalate"]),
        T("sde-fintech-3", "unique", "communication", "Demo day for the founder", "Your intern project gets 5 minutes in front of the founder who asks hard, fast questions.", "Write your 5-sentence demo opening: problem, what you built, proof it works, and the ask at the end.", ["problem", "built", "demo", "result", "impact", "next"]),
      ],
    },
  ],
  "data-analyst": [
    {
      id: "da-ecommerce",
      title: "Day one at an e-commerce company · Gurugram",
      intro: "The data warehouse has 2 years of orders and nobody fully trusts it. Your first dashboard request is already in your inbox.",
      tasks: [
        T("da-ecommerce-1", "routine", "sql", "The daily orders dashboard", "Refresh the sales dashboard and check today's numbers look sane before the 11am huddle.", "Write your sanity-check routine: which queries do you run, and what anomalies would make you stop and investigate?", ["totals", "compare", "yesterday", "null", "duplicate", "check"]),
        T("da-ecommerce-2", "tough", "communication", "Sales dropped 18% — nobody agrees why", "Marketing says the campaign flopped. Sales says the website broke. Both want your answer by 3pm.", "Draft your analysis plan and the headline message you'd send both teams: how do you find the truth fast?", ["segment", "funnel", "hypothesis", "verify", "conclusion", "recommend"]),
        T("da-ecommerce-3", "unique", "ml-basics", "Forecast Diwali demand", "The founder asks: how much stock for Diwali? Last year sold out in 2 days; this year marketing doubled the budget.", "Outline your forecasting approach: what data, what simple method first, and how you'll present uncertainty honestly?", ["history", "seasonality", "baseline", "range", "assumption", "present"]),
      ],
    },
    {
      id: "da-bank",
      title: "Day one at a bank's analytics team · Mumbai",
      intro: "Regulated data, strict access, quarterly regulator returns. Your first task needs three approvals before you can even open the tables.",
      tasks: [
        T("da-bank-1", "routine", "sql", "The KYC compliance report", "Pull this quarter's KYC expiry counts by branch for the compliance team.", "Write the query logic in words: joins, filters, grouping — and how you'll validate the totals before sending.", ["join", "filter", "group", "expiry", "branch", "total"]),
        T("da-bank-2", "tough", "aptitude", "The regulator's query", "Internal audit finds your branch count differs from the return by 2%. Everyone looks at you.", "Write your response plan: how do you trace the gap, what do you document, and what do you never do under pressure?", ["reconcile", "trace", "document", "source", "explain", "correct"]),
        T("da-bank-3", "unique", "communication", "Explain a model to branch managers", "You built an attrition-risk score. The managers don't care about AUC — they care what to do Monday morning.", "Rewrite your explanation for them: what the score means in plain words and the three actions it triggers.", ["risk", "action", "plain words", "score", "customer", "follow up"]),
      ],
    },
    {
      id: "da-health",
      title: "Day one at a healthtech startup · Bengaluru",
      intro: "Hospital appointment platform, sensitive patient data, tiny data team (you + one senior). Your first ticket has 'urgent' in the subject line.",
      tasks: [
        T("da-health-1", "routine", "python", "Wrong appointment counts", "The operations team says Tuesday appointments look half of Monday — data bug or slow day?", "Plan your check: what do you compare in the raw data first, and how do you rule out a pipeline delay?", ["raw data", "pipeline", "delay", "compare", "hourly", "verify"]),
        T("da-health-2", "tough", "dbms", "Duplicate patient records", "The same patient appears 4 times with different phone numbers. Doctors are seeing duplicate histories.", "Describe your deduplication approach: matching keys, merge rules, and what you would never auto-merge.", ["match", "key", "merge", "duplicate", "manual review", "audit"]),
        T("da-health-3", "unique", "communication", "You spot a possible data leak", "While querying, you notice a report link that exposes patient names without login. Your senior is in a meeting.", "Write exactly what you do in the next 10 minutes: who you tell, what you capture, and what you don't touch.", ["report", "escalate", "screenshot", "do not share", "security", "immediately"]),
      ],
    },
  ],
  "it-services": [
    {
      id: "its-support",
      title: "Day one at a support desk · Pune",
      intro: "A wall of ticket screens, headsets, and a queue that never hits zero. Your floor buddy shadows you on your first live ticket.",
      tasks: [
        T("its-support-1", "routine", "communication", "Ticket #1: locked account", "A user can't log in before a client demo. Two minutes ago. Voice shaking.", "Write your first response to the user: what do you ask, what do you check, and how do you keep them calm?", ["verify identity", "check", "reset", "calm", "timeline", "confirm"]),
        T("its-support-2", "tough", "os", "The demo machine won't start", "The client's demo laptop dies at boot — blue screen loop — 20 minutes before the demo.", "Walk through your triage: hardware vs software checks, quick wins first, and when you escalate for a replacement.", ["boot", "safe mode", "diagnose", "backup", "escalate", "replacement"]),
        T("its-support-3", "unique", "aptitude", "You notice a pattern", "It is the 9th 'server slow' ticket this week from the same floor. Individually closed, collectively suspicious.", "Write the note you raise to your lead: the pattern, the evidence, and the proposed permanent fix.", ["pattern", "evidence", "root cause", "permanent fix", "lead", "data"]),
      ],
    },
    {
      id: "its-cloud",
      title: "Day one on a cloud migration project · Hyderabad",
      intro: "A retail client is moving 200 servers to the cloud over 6 months. Your team migrates in weekend windows. This weekend is wave 3.",
      tasks: [
        T("its-cloud-1", "routine", "dbms", "Inventory wave 3", "List every server in wave 3: OS, size, dependencies, downtime window. Two entries have no owner.", "Write how you validate the inventory and chase the missing owners without stalling the wave.", ["inventory", "verify", "owner", "dependency", "window", "checklist"]),
        T("its-cloud-2", "tough", "backend-apis", "Rollback call at 2am", "Post-migration, checkout is slower on cloud. 200 orders/minute at stake. Rollback takes 40 minutes.", "Draft your 2am decision message to the bridge: evidence, options, recommendation, and the decision-maker needed.", ["evidence", "latency", "rollback", "recommend", "decision", "risk"]),
        T("its-cloud-3", "unique", "python", "Automate the boring part", "Every wave, someone manually renames 200 resources and pastes IPs into a sheet. It takes 3 hours.", "Describe the script you'd write: inputs, safety checks, dry run, and how you'd convince the lead to adopt it.", ["script", "automate", "dry run", "validate", "save time", "checks"]),
      ],
    },
    {
      id: "its-testing",
      title: "Day one on a testing team · Chennai",
      intro: "Your project tests a banking app for a foreign client. Bug reports are graded like essays: steps, expected, actual, screenshot, severity.",
      tasks: [
        T("its-testing-1", "routine", "aptitude", "Execute test cases TC-41 to TC-60", "Payments module regression before release. All fields mandatory, screenshots compulsory.", "Describe your execution order: what do you run first, how do you log a fail so a developer actually fixes it?", ["priority", "steps", "expected", "actual", "screenshot", "severity"]),
        T("its-testing-2", "tough", "communication", "A bug escaped to production", "A payment bug your suite should have caught reached real customers. The room is quiet.", "Write your honest account for the post-mortem: what the suite missed, why, and the new test you will add.", ["gap", "root cause", "post-mortem", "new test", "own it", "prevent"]),
        T("its-testing-3", "unique", "ml-basics", "Defects are trending up", "The client asks why defect counts doubled this month. Is the product worse — or your testing better?", "Frame your answer with data: what you would measure to separate 'more bugs found' from 'more bugs exist'.", ["trend", "coverage", "compare", "baseline", "explain", "data"]),
      ],
    },
  ],
  govt: [
    {
      id: "govt-bank",
      title: "Day one as a probationary officer · a district bank branch",
      intro: "Branch opens 10am. Queue already outside. Your first desk: cash verification and account opening forms, with a senior officer watching.",
      tasks: [
        T("govt-bank-1", "routine", "aptitude", "Cash tally and forms", "Morning cash verification plus a stack of account-opening forms to check for blanks and mismatched signatures.", "Write your verification routine: how do you tally, what do you check on every form, and what happens on a mismatch?", ["count", "tally", "verify", "signature", "mismatch", "record"]),
        T("govt-bank-2", "tough", "communication", "An angry customer at the counter", "A farmer's pension credit is missing and he is shouting in front of a full hall. The queue is watching.", "Draft your handling: first words, what you check, what you promise (and never promise), and when you call the senior.", ["calm", "listen", "check", "status", "promise", "senior"]),
        T("govt-bank-3", "unique", "dbms", "Audit day surprise", "The zonal audit team walks in unannounced and asks for 6 months of one register by 4pm.", "Write your response: where the register lives, how you retrieve and present it, and how you keep the record clean going forward.", ["register", "retrieve", "present", "audit", "organise", "record"]),
      ],
    },
    {
      id: "govt-clerk",
      title: "Day one as a government clerk · state secretariat",
      intro: "Files move by noting and drafting. Your section deals with public grievances. Speed matters less than the file being defensible in 2 years.",
      tasks: [
        T("govt-clerk-1", "routine", "communication", "Note on a routine file", "A citizen's application needs a noting: facts, rule applicable, recommendation — in six lines.", "Draft the noting format you will follow, and what makes a noting survive an audit two years later.", ["facts", "rule", "recommendation", "precedent", "signature", "file"]),
        T("govt-clerk-2", "tough", "aptitude", "RTI reply due Friday", "An RTI asks for data your section doesn't maintain in one place. The deadline has legal teeth.", "Plan your reply: what you collate, what you declare unavailable, and the exact wording that protects the department and the citizen.", ["collate", "deadline", "declare", "records", "reply", "legal"]),
        T("govt-clerk-3", "unique", "os", "Public grievance camp", "Two hundred citizens, one day, your desk. Many cannot read the forms they must submit.", "Describe how you run your desk fairly and fast: tokens, assistance, language help, and preventing middlemen.", ["queue", "token", "assist", "language", "fair", "receipt"]),
      ],
    },
    {
      id: "govt-po",
      title: "Day one as a bank PO trainee · rural branch rotation",
      intro: "Training week pairs you with the branch manager. Today: loan paperwork, a farmer with a crop-loan question, and the evening cash scroll.",
      tasks: [
        T("govt-po-1", "routine", "dbms", "Verify a loan file", "A crop loan file: land records, identity, previous dues. One document is a photocopy of a photocopy.", "Write your verification checklist and what you do with documents you cannot trust.", ["verify", "records", "original", "due", "checklist", "query"]),
        T("govt-po-2", "tough", "communication", "The loan conversation", "A farmer's crop failed; his instalment is due. He needs restructuring, not a lecture.", "Draft how you explain options (restructure, interest, timeline) in simple language, empathetically and accurately.", ["explain", "options", "restructure", "empathy", "timeline", "document"]),
        T("govt-po-3", "unique", "ml-basics", "Weekend financial inclusion camp", "The branch must open 100 Jan Dhan accounts at a village camp with patchy network.", "Plan the camp: offline-first process, verification at the desk, and how you prevent duplicate or fake accounts.", ["camp", "offline", "verify", "duplicate", "volunteer", "follow-up"]),
      ],
    },
  ],
};

/** Keyword-coverage score for one day task (deterministic fallback; BYOK judge can override). */
export function scoreDayTask(answerText, task) {
  const lower = normalizeNumberWords(String(answerText ?? ""));
  const keywords = task?.keywords ?? [];
  const matched = keywords.filter((k) => lower.includes(String(k).toLowerCase()));
  const missing = keywords.filter((k) => !matched.includes(k));
  return {
    score: keywords.length ? Math.round((matched.length / keywords.length) * 100) : 0,
    matched,
    missing,
  };
}
