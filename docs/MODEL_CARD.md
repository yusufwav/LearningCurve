# Model card

Three models ship with LearningCurve. None is a validated predictor for Indian
students. Each has a different dataset, target and scope, and the UI labels the
scope wherever a number appears.

## 1. Synthetic academic-risk model

- **File**: `backend/train_model.py` into `backend/artifacts/model.joblib`.
- **Route**: `POST /predict`.
- **Data**: 3,000-row synthetic longitudinal cohort generated in the training
  script, calibrated to Indian aggregate patterns. Disclosed as synthetic.
- **Target**: future at-risk status from prior signals. Features are prior
  semester percentage, attendance, weekly study hours, quiz average, on-time
  assignment ratio, mean skill mastery and active backlogs.
- **Holdout**: AUC 0.880, accuracy 0.828 on a 20 percent split.
- **Use**: demonstrate the full feature pipeline and give a labelled risk band
  with drivers. The cohort file also powers percentile context and the faculty
  heatmap.
- **Limit**: synthetic data cannot establish real-world accuracy. It is not an
  institutional early-warning system and must not be used for admissions,
  discipline or scholarship decisions.

## 2. UCI dropout-risk model

- **File**: `backend/experiments/uci_spike.py` into `backend/artifacts/uci_model.joblib`.
- **Route**: `POST /predict-real`.
- **Data**: UCI "Predict Students' Dropout and Academic Success", 4,424 students
  in Portuguese higher education. The primary task keeps 3,630 students and
  excludes the in-progress `Enrolled` class.
- **Prediction point**: end of semester 1, using admission and sem-1 features
  only. Semester-2 features are used only for a leakage check.
- **Target**: dropout versus graduate.
- **Primary holdout**: AUC 0.920, accuracy 0.858, dropout recall 0.792, Brier
  0.102. Cross-validation AUC 0.899 plus or minus 0.012.
- **Sensitivity**: treating `Enrolled` as non-dropout gives AUC 0.877.
- **Leakage check**: adding sem-2 features raises AUC to 0.950. Those features
  are not shipped because they are unavailable at the sem-1 prediction point.
- **Inputs**: admission grade and previous qualification grade on the UCI 0 to
  20 scale, sem-1 enrolled/approved/evaluated units, sem-1 grade, units without
  evaluations, age, tuition status and scholarship status.
- **Missing data**: unanswered tuition or scholarship stays null and the endpoint
  refuses to score; null is distinct from `false`. Out-of-range input returns a
  validation error, never a coerced value. A CGPA is never multiplied or
  converted into a UCI grade. Inconsistent unit counts or an approved ratio that
  disagrees with approved over enrolled are rejected.
- **Fairness audit**: gender and course slices are exposed for audit only and are
  excluded from features. Small course slices have wide uncertainty.
- **Limit**: Portuguese grading, curriculum and student population. It is not
  validated for Indian students, Indian universities or Indian admission rules.
  The route states this in its response.
- **Isolation**: the result is a research check shown in the Academics research
  panel. It does not write any readiness component, mastery or confidence value.
  A test asserts the readiness index is identical before and after a UCI result.

## 3. Placement model (a ranked score, shown as a measured rate)

- **File**: `backend/train_placement.py` into `backend/artifacts/placement_model.joblib`.
- **Route**: `POST /placement`, plus `POST /counterfactual`.
- **Data**: Indian engineering campus-placement data, downloaded at runtime and
  not bundled. Raw file: 2,966 rows. Only 1,137 unique feature combinations
  remain after deduplication.
- **Features**: internships, CGPA, backlog history and stream. Gender, age and
  hostel are excluded. Stream must be one of the six trained categories; unknown
  fields, out-of-range values and non-finite numbers are rejected with a 4xx.
- **Target**: placed or not placed.
- **Holdout after deduplication**: AUC 0.872, accuracy 0.728. A naive split
  leaks duplicates and reports about 0.92, which is not honest.
- **Calibration**: 5-fold out-of-fold predictions over all 1,137 records give a
  Brier score of 0.141 against 0.244 for always predicting the base rate, and an
  expected calibration error of 0.047. Score bands under 30 records are folded
  into the band above, so no row is an anecdote.

  | Score band | Records | Mean score | Actually placed |
  | --- | --- | --- | --- |
  | 0.0–0.1 | 99 | 0.042 | 11.1% |
  | 0.1–0.2 | 87 | 0.150 | 18.4% |
  | 0.2–0.3 | 95 | 0.254 | 33.7% |
  | 0.3–0.4 | 131 | 0.359 | 42.7% |
  | 0.4–0.5 | 161 | 0.444 | 41.6% |
  | 0.5–0.8 | 139 | 0.578 | 45.3% |
  | 0.8–0.9 | 30 | 0.850 | 76.7% |
  | 0.9–1.0 | 395 | 0.993 | 99.0% |

  The table is honest about the middle: scores around 0.5 correspond to roughly
  45% placed, not 50–60%. The model separates the extremes well and overstates
  the middle. `predict_proba` is therefore treated as a ranking score.
- **What the student sees**: the observed placement rate of the matching band,
  with the band size and the score beside it, never the raw score dressed up as
  a personal probability. `/placement` returns the full table so the number can
  be checked.
- **Use**: a historical sample estimate with a visible band and what-if
  controls. The what-if arrows are score deltas, so read the direction, not the
  absolute number.
- **Inputs are required, not invented**: if CGPA, internships, backlog history or
  stream is absent or unrecognised, the client does not call the model and lists
  the missing fields. No cohort default is substituted.
- **Limit**: CGPA dominates importance at about 0.60. A single institution's
  historical placement data does not generalise to all Indian campuses, and a
  measured band rate is not a decision about one person.

## Shared rules

- **Score separation**. Mastery, confidence, readiness index, job coverage,
  placement band rate and dropout probability are distinct fields. No UI or
  API path blends them into one hidden score.
- **Evidence classes**. `self_reported`, `resume_claim`, `platform_assessed`,
  `project_evidence`, `credential_verified`, `mentor_verified` and
  `employer_requirement`. Only platform, project, credential and mentor evidence
  can raise mastery-confidence. A resume claim never moves mastery.
- **Missing is unknown**. A missing measurement is not zero ability.
- **Geography is eligibility**. `remote` is a work arrangement. Broad regional
  labels (`Worldwide`, `Global`, `Anywhere`, `Asia`, `APAC`) are not India
  eligibility; only an explicit India location or India eligible-country list
  confirms it, and anything else stays unconfirmed.
- **Early career means fresher, junior or unclassified**. Mid, senior and
  lead/manager roles are excluded. Unclassified rows keep their `unknown` status
  and get lower requirement confidence, so this is an expanded early-career
  comparison, not a verified entry-level benchmark. An undersized pool returns
  `insufficient` instead of a relaxed sample.
- **Synthetic job scenarios are labelled, not market data**. They carry
  `synthetic: true`, `source: "Synthetic demo listing"`, no outbound URL and no
  application link. The label follows them into requirements, gaps, plans and
  source references. Synthetic and real counts are reported separately, and a
  demo target of twelve rows per family is illustrative, not representative.
- **No demographic scoring**. Demographic fields are audit-only and never model
  features.
- **Readiness gates**. The CGPA below 6, two-or-more-backlog and communication
  below 40 caps are product policy assumptions, not learned parameters. They are
  labelled in the UI and can be revisited.
- **Heuristic durations**. Plan week estimates assume about 15 mastery points per
  focused week at six hours per week. They are planning aids, not measured
  learning rates.
- **One plan**. Study plans come only from the backend builder and are stored with
  the run that produced them. The client never regenerates order or duration.
- **Interview scoring is checklist-first**. Coverage, topic relevance, a minimum
  answer length and an explicit self-contradiction check are deterministic. An
  optional AI judge may add at most 20 points of wording credit and can never
  rescue an off-topic answer, so it never overrides the rubric silently.
