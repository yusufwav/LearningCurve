# LearningCurve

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
| Placement estimate | Deduped Indian engineering dataset, actionable features only | Working |
| Faculty view | Labelled intervention simulator on synthetic students; never reads the active profile | Working |
| Resume analysis | Claims extracted, compared with evidence, proposed only after confirmation | Working |

Frontend tabs: Overview, Intelligence, Admission, Academics, Resume, Career and
Path, Resources, Interview, Faculty.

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

The app works without any model key. The planner uses deterministic rules and
the interview judge uses the keyword checklist. A key only adds optional
wording review.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | frontend build or `.env.local` | Backend origin. Defaults to `http://localhost:8000`. |
| `FRONTEND_ORIGINS` | backend env | Comma-separated CORS allowlist. Defaults to local Vite ports. `*` only if set deliberately. |
| `OPENROUTER_API_KEY` | backend env | Optional server-side key for planner and resume wording. Never required. |
| `ORCHESTRATOR_MODEL` | backend env | Model ID for server-side planning. Defaults to a free model. |

The UI never sends the user's BYOK key to `/orchestrate`. Interview judging with a
personal key goes browser-direct to the provider. See
`docs/SECURITY_AND_PRIVACY.md`.

## API

- `GET /health`: feature availability, model metrics, job snapshot date, CORS origins.
- `POST /orchestrate`: goal, student snapshot and hours in; planner, tool trace, verified output and proposed updates out.
- `GET /job-requirements?target=`: requirement classes with sources and freshness.
- `POST /predict`: synthetic-cohort at-risk probability with drivers.
- `POST /predict-real`: UCI sem-1 dropout probability. Portuguese dataset, not validated for India.
- `POST /placement`: placement probability from actionable features.
- `POST /counterfactual`: what-if changes on the placement model.
- `GET /cohort-summary`, `GET /fairness-summary`: aggregate demonstration data.
- `GET /jobs`: dated listing snapshot, optional tag filter.
- `POST /extract-resume`: PDF text extraction only.

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests

cd ..\frontend
npm test
npm run build
npm run lint
```

Current state: 54 backend tests pass, the frontend suite passes, and the
production build and lint are clean. GitHub Actions runs all four on every push
and pull request (`.github/workflows/ci.yml`).

## Data and limitations

Read `docs/MODEL_CARD.md` before quoting any number.

- **Job sample is thin for India.** The current snapshot has 60 dated listings but
  zero India-based roles, 15 remote roles that accept India, and 45
  international-only roles. Jobicy and Arbeitnow do not provide a reliable
  India-based feed. Requirement counts are therefore labelled fallbacks, not an
  Indian market survey.
- **No senior roles for freshers.** Seniority is filtered per listing, and
  fresher comparisons never use senior postings.
- **The UCI model is Portuguese.** Its 0.92 holdout AUC describes 3,630 students
  in Portugal. It is not evidence of accuracy for Indian students, and a CGPA is
  never converted into a UCI grade.
- **The synthetic risk model is a demonstration.** Its 0.88 AUC comes from a
  disclosed synthetic cohort. It is not a validated institutional predictor.
- **Placement AUC is deduped.** The raw file duplicates feature rows; the honest
  deduped result is 0.87 AUC, not the inflated 0.92 from a leaky split.
- **Placement never invents inputs.** If CGPA, internships, backlog history or
  stream is missing or unrecognised, the placement model is not called and the
  missing fields are listed instead. The result is labelled a historical sample
  estimate, not a hiring probability.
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
