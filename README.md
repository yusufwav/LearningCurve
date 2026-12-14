# LearningCurve

<video controls preload="metadata" poster="https://raw.githubusercontent.com/yusufwav/LearningCurve/master/docs/assets/showcase-poster.png" src="https://github.com/yusufwav/LearningCurve/raw/master/docs/assets/learningcurve-showcase.mp4"></video>

Career and admission readiness for Indian students, grounded in evidence rather
than guesses. Built solo for the SVC AI/ML Buildathon 2026, Education and Career
Intelligence track.

A student states a goal. A constrained orchestrator chooses from eight registered
tools, runs only the relevant ones, checks the result, and proposes changes for
the student to confirm. Mastery, confidence, job coverage and model risk are
separate numbers and are never silently blended.

## What works today

| Area | Behaviour | Status |
|---|---|---|
| Intelligence planner | Registry of 8 tools, intent workflows, optional LLM selection validated server-side, rule-based fallback, verifier | Working |
| Job intelligence | India-first collector with geography, seniority and freshness labels; explicit required/preferred/frequent classes | Working, India sample thin (see limits) |
| Skill gaps and plan | One canonical plan built by the backend with objective, expected output, completion check, deep link and listing sources; Intelligence and Career & Path show the same plan | Working |
| Practice and evidence | Diagnostic, practice and interview answers write mastery plus platform-assessed evidence; resume claims never move mastery | Working |
| Interview prep | Rubric shown before answering; answer, rubric, feedback and delivery kept separate; deterministic checklist works without a key | Working |
| Academic risk | Synthetic-cohort XGBoost model, plus a separately labelled UCI sem-1 model. The UCI result stays a research check and never changes the readiness score | Working |
| Placement estimate | Deduped Indian engineering dataset, actionable features only; score shown as the measured rate of its calibrated band | Working |
| Faculty view | Labelled intervention simulator on synthetic students; never reads the active profile | Working |
| Resume analysis | Claims extracted, compared with evidence, proposed only after confirmation | Working |

Frontend tabs: Overview, Intelligence, Admission, Academics, Resume, Career and
Path, Resources, Interview, Faculty.

## Screens

| Overview | Skill map | India job explorer |
|---|---|---|
| ![Overview: readiness scorecard and component bars](docs/assets/overview.png) | ![Skill map: radar of current mastery against the target role](docs/assets/skill-map.png) | ![India job explorer: provinces and entry-level listings](docs/assets/job-explorer.png) |

The screenshots are from the seeded demo student. Start with Intelligence, run
the loop once, then follow the plan into practice. The numbers are demonstration
values, not a real student's record.

## How the pieces fit

![System map: the browser, the API, the tool registry, the models and the two optional AI paths](docs/assets/system-map.png)

The browser owns the profile and evidence. FastAPI is stateless: it reads a
sanitised snapshot, routes a workflow through a fixed tool registry, checks the
result and returns a plan. The two model paths are optional and separate: a
server key may help choose tools or wording, while a browser key is used only
for direct Interview and Resume marking.

## Quick start

Requires Python 3.13 (the system 3.15 lacks ML wheels), Node 20 or newer.

Backend:

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe train_model.py        # synthetic academic-risk model
.\.venv\Scripts\python.exe train_placement.py    # placement model (downloads data)
.\.venv\Scripts\python.exe experiments\uci_spike.py  # UCI model + metrics
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Frontend:

```powershell
cd frontend
npm install
npm run dev        # http://localhost:5173
```

The app works without any model key. The planner falls back to deterministic
rules and the interview judge to the keyword checklist. A server-side
`OPENROUTER_API_KEY` can add model-assisted tool selection, resume wording and a
coaching note. A browser BYOK key, entered in the AI key dialog, is used only
for browser-direct Interview and Resume marking and is never sent to the
LearningCurve backend.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | frontend build or `.env.local` | Backend origin. Defaults to `http://localhost:8000`. |
| `FRONTEND_ORIGINS` | backend env | Comma-separated CORS allowlist. Defaults to local Vite ports. `*` only if set deliberately. |
| `OPENROUTER_API_KEY` | backend env | Optional server-side key for planner and resume wording. Never required. |
| `ORCHESTRATOR_MODEL` | backend env | Model ID for server-side planning. Defaults to a free model. |
| `SERVE_FRONTEND` | backend env (Docker deploy) | Set to `1` so the backend also serves the built frontend (single-container deploy). |

The UI never sends the user's BYOK key to `/orchestrate`. Interview judging with a
personal key goes browser-direct to the provider. See
`docs/SECURITY_AND_PRIVACY.md`.

## Deploy for judges (free, one service)

The fastest path runs everything from one free Render web service. The Docker
image builds the frontend, installs the backend, trains the three models and
serves the UI and API on a single origin. Nothing is stubbed out for the free
tier: every feature in the table above works as in local development, and lazy
model loading keeps the service inside the free plan's 512 MB memory limit.

1. In the Render dashboard choose **New -> Blueprint**, connect this repo and
   apply. `render.yaml` selects the free plan and the repo-root `Dockerfile`.
   The only prompt is an optional `OPENROUTER_API_KEY` (leave it blank to run
   fully rule-based).
2. Wait for the first build (a few minutes: dependency install plus model
   training), then open the service URL.

Honest free-tier behaviour:

- The service spins down after 15 minutes without traffic and takes about a
  minute to wake on the next visit. Render shows a loading page meanwhile.
- Model datasets download during the image build. `train_model.py` is offline;
  the placement and UCI trainers fetch public datasets. If a download fails the
  build still succeeds and that endpoint answers 503, which `/health` reports.
- There is no database or account to provision. Profiles, evidence and runs
  stay in browser localStorage (see `docs/SECURITY_AND_PRIVACY.md`); the
  backend is stateless.
- The in-memory rate limiter is per process and resets on restart, as locally.

Manual Docker equivalent:

```powershell
docker build -t learningcurve .
docker run --rm -p 8000:8000 learningcurve
```

Then open http://localhost:8000.

Split alternative (optional): host `frontend/` on Vercel with
`VITE_API_BASE_URL` set to the backend origin and `FRONTEND_ORIGINS` set on
the backend to the Vercel origin. The single-service path above avoids that
wiring.

## API

- `GET /health`: feature availability, model metrics, job snapshot date, CORS origins.
- `POST /orchestrate`: goal, student snapshot, hours and `data_scope` (`real` or `demo`) in; planner, tool trace, verified output and proposed updates out. No caller key or model is accepted.
- `GET /job-requirements?target=`: requirement classes with sources, freshness and an audit block (candidate, benchmark and exclusion counts).
- `POST /predict`: synthetic-cohort at-risk probability with drivers.
- `POST /predict-real`: UCI sem-1 dropout probability. Portuguese dataset, not validated for India, tri-state tuition/scholarship.
- `POST /placement`: placement score from actionable features, plus the observed placement rate of the matching calibrated band; validated stream only.
- `POST /counterfactual`: what-if changes on the four actionable placement fields.
- `GET /cohort-summary`, `GET /fairness-summary`: aggregate demonstration data.
- `GET /jobs`: dated listing snapshot, optional tag filter.
- `POST /extract-resume`: PDF text extraction only.

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests

cd ..\frontend
npm test
npm run build
npm run lint
```

Current state: 108 backend tests pass, the frontend suite passes, and the
production build and lint are clean. GitHub Actions runs all four on every push
and pull request (`.github/workflows/ci.yml`), plus two browser journeys.

## Data and limitations

Read `docs/MODEL_CARD.md` before quoting any number.

- **The job sample mixes real listings with labelled demo scenarios.** The
  current snapshot has 133 rows: 120 real dated listings from Jobicy, Arbeitnow
  and Himalayas, plus 13 clearly labelled synthetic demo scenarios. Real rows:
  0 India-based, 80 India-eligible remote, 30 international-only and 10 with
  unconfirmed India eligibility. Himalayas is filtered to `country=IN`,
  `Entry-level` and `ai_training=hide`; the source documents the country filter
  as including worldwide-friendly roles open to India. Employment type is kept
  so internships, full-time and contractor roles stay distinguishable.
- **The benchmark is an expanded early-career comparison.** It includes fresher,
  junior and unclassified titles; unclassified rows keep their `unknown` status
  and lower confidence. Mid, senior and lead/manager roles are excluded. This is
  not a verified entry-level benchmark and not a market-demand statistic.
- **Synthetic demo scenarios are never presented as vacancies.** The 13 demo rows
  are distinct scenarios, not repeated templates. Each has `synthetic: true`,
  `source: "Synthetic demo listing"`, no application link and no outbound URL.
  The provenance follows the row into requirement rows, gaps, plan steps and
  source references. `/job-requirements` returns
  `real_benchmark_listings`, `synthetic_benchmark_listings`,
  `statistic_kind: "illustrative_pattern"` and `not_market_demand: true`.
  Requirement counts keep required-real, required-demo, preferred-real and
  preferred-demo separate, so the UI can say "required: 2 real + 10 demo" rather
  than blending them.
- **Family pools are illustrative, not representative.** The current early-career
  pools are 22 SDE (all real), 23 Data Analyst (all real), 13 ML Engineer (2 real
  + 11 demo) and 12 IT Services (10 real + 2 demo). Twelve per family is a demo
  target, not a statistically representative sample.
- **Geography is eligibility, not arrangement.** `remote` describes how the work
  is done. `Worldwide`, `Global`, `Anywhere`, `Asia` and `APAC` are not treated
  as India eligibility; only an explicit India location or an explicit India
  eligible-country list confirms it. Older snapshot rows are reclassified from
  their stored source fields under a versioned schema.
- **The UCI model is Portuguese.** Its 0.92 holdout AUC describes 3,630 students
  in Portugal. It is not evidence of accuracy for Indian students, and a CGPA is
  never converted into a UCI grade. Tuition and scholarship are tri-state:
  unanswered is unknown, not `false`, and the endpoint refuses to score rather
  than substitute a value. The result is informational and never written into a
  readiness component.
- **The synthetic risk model is a demonstration.** Its 0.88 AUC comes from a
  disclosed synthetic cohort. It is not a validated institutional predictor.
- **Placement AUC is deduped.** The raw file duplicates feature rows; the honest
  deduped result is 0.87 AUC, not the inflated 0.92 from a leaky split.
- **Placement scores are calibrated, and the UI shows the measured rate.** An AUC
  ranks students; it does not turn 0.72 into a 72% chance. Out-of-fold
  predictions over the 1,137 records give a Brier score of 0.14 against 0.24 for
  guessing the base rate, with an expected calibration error of 0.05. The card
  therefore shows the share of comparable records that were actually placed,
  with the band size beside it. The middle of the curve is flatter than the
  score suggests, and the model card prints the whole band table.
- **Placement never invents inputs.** The endpoint accepts only the trained
  stream categories and rejects missing, out-of-range, non-finite or unknown
  fields with a 4xx. Counterfactuals accept only the four actionable fields. The
  result is labelled a historical sample estimate, not a hiring probability.
- **The request schema forbids caller keys.** `/orchestrate` accepts no `api_key`
  or `model`, bounds the student snapshot, concept ids, evidence records and
  resume text, and keeps missing values missing. Keys come only from the server
  environment and never appear in a response, error or tool trace.
- **The interview score has deterministic gates.** Answers under twelve words
  and explicit self-contradictions are capped, and an optional AI judge mark is
  anchored to the checklist ceiling so it can never silently override the rubric.
- **Readiness gates are product assumptions.** The CGPA, backlog and
  communication caps are policy choices, not learned facts, and are labelled as
  such in the UI.
- **The faculty view is a simulation.** Every case is synthetic, proposals are
  never applied, and no personal profile is read.
- **Prototype operations.** The in-memory rate limiter is per process. There is
  no database, no accounts and no server-side profile storage.

## Layout

```
backend/
  app.py            FastAPI routes
  orchestrator.py   registry, planner, executor, verifier
  job_intel.py      job sample, requirement classes, gaps, plans
  train_model.py    synthetic academic-risk model
  train_placement.py placement model
  experiments/      UCI spike, job capture, placement spike
  tests/            backend suite
  data/             dated job snapshot
frontend/
  src/lib/          pure logic: profile, scoring, planner client, jobs, interview
  src/components/   one component per tab
  tests/            node test suite
docs/               architecture, orchestration, model card, security, demo guide
```

## More documentation

- `docs/ARCHITECTURE.md`: real data flow and contracts.
- `docs/AI_ORCHESTRATION.md`: registry, planner schema, limits, fallback and verifier.
- `docs/MODEL_CARD.md`: training data, targets, metrics and scope for all models.
- `docs/SECURITY_AND_PRIVACY.md`: BYOK, storage, logging and prototype limits.
- `docs/DEMO_GUIDE.md`: a repeatable judge walkthrough.
