# Architecture

LearningCurve is a React single-page app plus a stateless FastAPI service. The
browser owns the student profile; the backend owns scoring tools, dated market
data and ML models. There is no account system and no server-side profile store.

## Request flow

```
localStorage profile
      |
      | sanitized snapshot, goal, hours, optional resume text
      v
POST /orchestrate
      |
      +-- planner: rules, or LLM selection validated against the registry
      +-- executor: tools in dependency order, with timeouts and a 30s budget
      +-- verifier: mandatory tools, typed outputs, sources, score semantics
      |
      v
tool trace, gaps, plan, requirements, claims, proposals, verification
      |
      | student confirms proposed evidence
      v
updated profile in localStorage
```

The backend never receives the full local history by default, only the fields a
snapshot tool needs. A run is reproducible from the snapshot and the job sample;
the only non-deterministic parts are optional provider calls.

## Frontend

```
frontend/src/
  lib/
    data.js          CONCEPTS, TARGETS, PERSONAS, prerequisites
    profile.js       profile shape, storage, evidence ledger, immutable writes
    scoring.js       gated weighted-geometric readiness
    diagnostic.js    admissions diagnostic scoring
    practice.js      practice selection and result application
    interview.js     question choice, checklist scoring, answer application
    resumeSkills.js  claim extraction and claim-versus-evidence comparison
    jobs.js          listing filters, fit, geography helpers
    features.js      model feature construction from the profile
    orchestrator.js  API call, run summaries, run diff, canonical plan selector
    careerPath.js    placement what-if scenarios only (no plan building)
    aiJudge.js       optional browser-direct BYOK marking
    faculty.js       synthetic support signals and simulation
  components/
    one view per tab: Overview, Intelligence, Admission, Academics, Resume,
    Career and Path, Resources, Interview, Faculty
  App.jsx            shell, tabs, persona/demo switching, health chip
```

Tabs are presentation. Shared logic lives in `lib/` and is covered by
`frontend/tests/scoring.test.mjs` with `npm test`.

## Profile and storage

```js
{
  personaId, name, mode: "demo" | "real",
  stream, year, cgpa, arrears, attendance, studyHoursWeek,
  concepts: { [id]: { mastery 0-100, attempts, trend, confidence 0-1, source } },
  components: {
    admissionPrior, academic, validatedSkills, documents, interview, experience
  }, // each { score|null, confidence }
  documents: { [docId]: "verified" | "pending" | "missing" | "expired" },
  evidence: [{ id, conceptId, type, source, excerpt, score, confidence, at }],
  activityLog, testWins,
  orchestratorRuns: [{ id, goal, target, score, evidenceCount, createdAt, concepts, confidence,
                       plan: { steps, goals, total_weeks, hours_per_week, notes } }]
}
```

An `orchestratorRuns` entry keeps the concepts, confidence and canonical plan it
was created from, so a later activity can be compared with an earlier run. The
stored plan is re-bounded on load: numbers are clamped, deep links are rebuilt
from the concept id, and only `http(s)` source URLs survive.

- Personal profile: `learningcurve-profile-v1` (legacy `skillsetu-profile-v1`
  is read as a fallback).
- Demo profile: `learningcurve-demo-v1`. The two namespaces are never merged; a
  demo run cannot write into a personal profile.
- BYOK provider config: `learningcurve-byok-v1`, browser only.
- Unknown fields are dropped and values clamped on load. A corrupt payload must
  not poison stored state.

## Evidence model

| Type | Can raise mastery | Meaning |
|---|---|---|
| `platform_assessed` | yes | A completed platform activity, with a score |
| `project_evidence` | yes | A reviewed artefact |
| `credential_verified` | yes, confidence | A checked credential; raises confidence rather than mastery |
| `mentor_verified` | yes | A mentor confirmed the skill |
| `self_reported` | no | Student statement |
| `resume_claim` | no | Quoted claim, awaiting validation |
| `employer_requirement` | never on a student | A market requirement, rejected from the student ledger |

A claim adds a record and changes the evidence count. Only assessed, project,
credential and mentor evidence can move mastery or confidence. Editing an
evidence note cannot change its type or score. Removing an evidence record does
not rewrite mastery history.

## Score separation

- **Mastery**: 0 to 100 per concept, from assessed work.
- **Confidence**: 0 to 1, how much evidence stands behind a value.
- **Readiness index**: gated weighted-geometric coverage for one target.
- **Job coverage**: how much of a requirement set is met, with label classes.
- **Placement score**: a model ranking, shown as the measured placement rate of the matching score band, never labelled readiness.
- **Dropout probability**: a separate model output, never labelled readiness. The
  UCI result is written only to the research panel and never to
  `components.academic`, so it cannot move the readiness index.

No function blends these into a hidden composite. A missing value stays `null` or
`unknown`; it is not replaced with zero.

## Plan ownership

`job_intel.build_plan` produces every study plan. An Intelligence run stores the
sanitized plan with its snapshot. The Career & Path tab reads the newest stored
plan for the selected target and renders it verbatim: same steps, same order,
same week estimates. If a covered concept has changed since the run it warns that
the plan may be stale; if no plan exists for the target it asks for a run rather
than computing one. `frontend/src/lib/careerPath.js` holds only the placement
what-if scenarios. Plan step sources keep synthetic scenario names and notes
without inventing an external URL.

## Readiness gates

`computeReadiness` applies two product policies, exported in `GATES`:

- CGPA below 6.0, or two or more active backlogs, caps the index at 55.
- Communication mastery below 40 caps client-facing targets at 65.

These are assumptions, labelled in the UI, not learned parameters. The geometric
mean renormalises over available components, so a missing component does not count
as failure.

## Backend

```
backend/
  app.py            FastAPI routes, Pydantic validation, CORS, rate limit
  orchestrator.py   tool registry, planner, executor, verifier
  job_intel.py      job snapshot, requirement classes, gaps, plans, practice
  train_model.py    synthetic academic-risk model
  train_placement.py placement model
  experiments/      UCI spike, placement spike, job capture
  data/             dated job snapshot
  tests/            unittest suite
```

Routes:

| Route | Purpose |
|---|---|
| `GET /health` | Feature availability, model metrics, snapshot date, CORS origins |
| `POST /orchestrate` | Plan and run tools, verify, return proposals |
| `GET /job-requirements` | Requirement classes and freshness for a target |
| `POST /predict` | Synthetic at-risk probability and drivers |
| `POST /predict-real` | UCI sem-1 dropout probability |
| `POST /placement` | Placement score plus its calibrated band rate |
| `POST /counterfactual` | What-if placement changes |
| `GET /cohort-summary` | Synthetic cohort aggregates |
| `GET /fairness-summary` | UCI holdout slices, audit only |
| `GET /jobs` | Dated listing snapshot |
| `POST /extract-resume` | PDF text only; no skill inference server-side |

CORS is an explicit allowlist from `FRONTEND_ORIGINS`; localhost Vite ports are
the default. `/orchestrate` forbids extra fields, so no caller `api_key` or
`model` is accepted, bounds the student snapshot, known concept ids, evidence
records and resume text, and applies an in-memory 10-per-minute limiter per
client. Violations return a controlled 4xx. Pydantic rejects out-of-range and
non-finite model inputs with 422 rather than clamping them.

## Job intelligence boundary

The snapshot carries source, URL, retrieval date, work arrangement, geography
(`india_based`, `india_eligible_remote`, `international_only`,
`remote_eligibility_unknown`, `unknown`), seniority with its evidence cue,
employment type, family, and a `synthetic` flag. Older snapshots are
reclassified from stored source fields under a versioned schema. Requirement
classes are:

- **required**: the listing clause states it as mandatory;
- **preferred**: the listing clause states it as a plus;
- **frequent**: repeated across listings but not proven mandatory;
- **baseline**: a platform assumption, not a market claim.

Requirement classification is sentence and clause aware, so a negated statement
(`not required`) and a neighbouring clause cannot label a skill. Remote is a work
arrangement, never proof of India eligibility; broad regional labels stay
unconfirmed.

The demo benchmark is an expanded early-career comparison: fresher, junior and
unclassified titles. Unclassified rows keep their status and get lower
requirement confidence; mid, senior and lead/manager roles are excluded. Twelve
rows per family is a demo target, not a representative sample.

Synthetic scenarios are labelled at the row level and the label survives into
requirement rows (`sourceType: synthetic_demo` or `mixed`), gaps, plan steps and
source references. They have no outbound URL or application link, and
`/job-requirements` reports `real_benchmark_listings`,
`synthetic_benchmark_listings`, `statistic_kind: "illustrative_pattern"` and
`not_market_demand: true`. When the India pool is too small the response returns
`insufficient` rather than a relaxed fallback. Each response also carries the
audit counts, retrieval time and a stale flag.

## Privacy boundary

- The profile never leaves the browser except as a sanitized orchestration
  snapshot.
- PDF text is extracted and returned; the server does not store it.
- Server logs do not include resume text, profile fields or keys.
- The current UI never sends a BYOK key to the backend. Interview marking with a
  personal key goes browser-direct to the provider.
- No analytics, cookies or third-party scripts are included.

See `docs/SECURITY_AND_PRIVACY.md` and `docs/AI_ORCHESTRATION.md` for details.
