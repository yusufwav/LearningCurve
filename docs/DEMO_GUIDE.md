# Demo guide

A repeatable eight-minute walkthrough for judges. Nothing depends on hidden local
state: the demo student is seeded, and every number is computed from what is on
screen.

## Before the room

```powershell
# terminal 1
cd backend
.\.venv\Scripts\python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000

# terminal 2
cd frontend
npm run dev
```

Open `http://localhost:5173` and check the health chip. `GET /health` should show
`status: ok` and `orchestrator: true`. No model key is needed. If you want the
optional wording reviewer, add a personal key in the Interview tab; it stays in
the browser and is never sent to `/orchestrate`.

The app opens the seeded demo student Priya Sharma and shows the badge
`Demo, synthetic student`. Use `Reset demo` before a run if you have practised.
Never switch to `Your profile` during a judged demo; that path starts blank.

## Part 1: one goal, selected capabilities (3 minutes)

1. Open **Intelligence**. Leave the goal preset, or type
   "I want to become an entry-level machine learning engineer. Am I ready?"
2. Leave **Demo scenarios** selected for the full walkthrough, or switch to
   **Real listings only** to show the honest thin/fallback answer. Demo adds
   clearly labelled synthetic scenarios; real never does.
3. Press **Run the intelligence loop**.
3. Point at the planner block:
   - planner mode is `rule_based` unless a key is configured;
   - workflow is `career_readiness`;
   - selected tools are snapshot, requirements, gaps, plan, then resume,
     practice and claim proposal only when their inputs exist;
   - skipped tools state a reason, for example "no resume text supplied".
4. Point at the verification line: `passed` with zero warnings on the seeded run.
5. Show the job sample panel: `retrieved_at`, source attribution, geography and
   seniority counts. Say the snapshot mixes 120 real listings with 13 clearly
   labelled demo scenarios. The ML Engineer early-career pool is 13 (2 real + 11
   demo); SDE is 22 real, Data Analyst 23 real, IT Services 12 (10 real + 2 demo).
   The banner says synthetic scenarios show the workflow without claiming
   vacancies or market demand.
6. Show requirements separated into explicit required, explicit preferred,
   frequently mentioned and platform baseline. Each chip keeps real and demo
   counts separate, for example "Python · required: 2 real + 10 demo". Explain
   that frequency alone never proves a requirement, that remote is an arrangement,
   and that the sample is illustrative, not market statistics.
7. Show the plan step. It has an objective, expected output, completion check,
   listing sources and an activity link. Steps backed by demo scenarios are
   labelled "demo scenario", and synthetic sources are non-clickable. Week
   estimates are labelled heuristics.

The seeded answer is deliberately low. That is honest: Priya has two projects, no
internship and modest mastery, and the model does not benchmark her against senior
postings.

## Part 2: claims are not evidence (2 minutes)

1. Paste a short resume line such as
   "Skills: Python, SQL, React. Built a sales dashboard."
2. Run again. The resume tool returns quoted claims under `resume.claims` and
   classifies each as self-reported, partially supported or assessment supported.
3. Show that mastery has not moved. The response sets
   `requires_confirmation: true`; the browser writes claim records only after the
   student clicks.
4. In **Resume**, show the claim versus evidence comparison and the manual
   edit/remove controls. Editing a note cannot change the evidence type or score.

## Part 3: an activity changes the next answer (2 minutes)

1. Open **Academics** or **Interview** and complete one short activity on a weak
   concept.
2. Return to **Intelligence** and run the same goal.
3. Show the comparison line: mastery delta, confidence delta, evidence count and
   coverage change.
4. Explain the separation: a completed activity writes `platform_assessed`
   evidence and can move mastery. A resume claim changes only the evidence count.

This is the loop judges should remember: assess, record evidence, re-plan.

## Part 4: two more intents (1 minute)

Run these in the same panel:

- "Am I eligible for this programme?" selects `admission_readiness`, runs only
  the snapshot and academic check, and returns `eligibility: not_evaluated` with
  missing inputs. It does not invent a cutoff.
- "Help me prepare for a junior Python developer interview" selects
  `interview_prep` and runs requirements, gaps and one practice activity.

In **Interview**, show the rubric before answering: the exact ideas, the pace and
filler note for spoken answers, and the sentence that practice feedback is not a
hiring prediction. Answer briefly and show the quoted answer, coverage, topic
check and feedback separated from the rubric. A very short or self-contradicting
answer is capped, and if an AI marker is on, its mark is anchored to the checklist
ceiling rather than replacing it.

## Part 5: academic and placement models (1 minute)

- **Admission** or the real-data panel: enter UCI-scale values directly. A grade
  above 20 is rejected, and the field is never filled by converting a 10-point
  CGPA. The response says the model is Portuguese and not validated for India.
- **Career and Path**: the study path is the exact plan the Intelligence run
  produced. If the selected target has no plan yet, the tab asks for a run and
  never computes its own order. Show the placement card: the big number is the
  share of comparable records that were actually placed, not the model score,
  and the strip behind it is the full calibration table. Say the honest deduped
  AUC is 0.87 and the Brier score is 0.14 against 0.24 for guessing the base
  rate. That is the sentence to have ready when a judge asks about calibration.

## Part 6: faculty view is a simulation (30 seconds)

Open **Faculty**. Every case is labelled synthetic. A signal names its measure and
value, a proposal is shown but not applied, and the follow-up is simulated. The
active student profile is not read.

## Questions to expect

**"Is the job data real?"**
It is a mix, and the interface says so. The snapshot has 120 real dated listings
from Jobicy, Arbeitnow and Himalayas plus 13 clearly labelled synthetic demo
scenarios. Real rows carry URLs; demo rows have no application link and are
marked "Synthetic demo listing". Counts are illustrative patterns, not market
statistics. Remote does not by itself mean India-eligible.

**"Why is her readiness score so low?"**
The score is gated coverage against fresher-appropriate requirements. The panel
shows which requirements are missing and which are merely frequent. A low score is
not a judgement of the student.

**"Did an LLM decide this?"**
No. The intent classifier fixes the workflow, and scores, gaps, order and
verification are deterministic. An LLM may choose tool IDs inside that workflow or
review resume wording, and every plan is validated server-side; a wrong workflow
is rejected and falls back to rules. The UI always prints the planner mode.

**"Is CI real?"**
Yes. `.github/workflows/ci.yml` runs the backend tests, frontend tests, lint and
the production build on every push and pull request.

**"What happens without a key?"**
Everything still works. The planner is rule-based and the interview checklist
scores the answer.

**"What would you fix next?"**
A reliable India-based job source, calibration of the readiness gates against
Indian placement data, and real learner data for duration estimates.

## Troubleshooting

- **Health chip offline**: check the backend port and `VITE_API_BASE_URL`.
- **CORS error**: add the frontend origin to `FRONTEND_ORIGINS` and restart.
- **`/predict-real` returns 503**: the UCI artifact is missing. Run
  `experiments\uci_spike.py` from `backend`.
- **Planner shows `rule_based_fallback`**: the provider failed or returned an
  invalid plan. This is expected behaviour; say so rather than hiding it.
- **Interview AI marker unavailable**: the checklist score is shown with the
  failure reason. Continue the demo; no key is required.
