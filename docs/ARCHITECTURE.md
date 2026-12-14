# LearningCurve architecture (foundation)

The house slab. Features are rooms built on top — none exist yet beyond placeholders.

## Tree

```
frontend/src/
  lib/
    data.js      CONCEPTS (10 nodes, tiers, prerequisites), TARGETS (4 roles: weights + concept targets), PERSONAS (Priya/Arjun seeds)
    profile.js   Profile shape, localStorage persistence, getConcept / applyConceptResult (immutable concept writes)
    scoring.js   computeReadiness(profile, targetKey) — pure, gated weighted-geometric index
  components/
    SkillGraph.jsx          tier columns, mastery bars, target ticks, gap flags
    ComponentScorecard.jsx  component bars + confidence + gate notices + drivers
    ViewPlaceholder.jsx     shell for not-yet-built feature views (inputs/outputs/wiring hooks)
  App.jsx        shell only: persona switcher, target selector, tabs, backend health chip
backend/         FastAPI ML/XGBoost service (existing; foundation does not call /predict yet)
docs/            this file
```

## Profile shape (single source of truth)

```js
{
  personaId, name, stream, year, cgpa, arrears, attendance,
  concepts: { [id]: { mastery 0-100, attempts, trend, confidence 0-1, source } },
  components: { admissionPrior, academic, validatedSkills, documents, interview, experience }
    each { score|null, confidence },
  documents: { [docId]: 'verified'|'pending'|'missing'|'expired' }
}
```

Every feature reads/writes this shape. Personal profiles use `learningcurve-profile-v1` (legacy `skillsetu-profile-v1` read as fallback); synthetic demo students use the separate key `learningcurve-demo-v1`, and the two namespaces are never merged. Concept writes go through `applyConceptResult` so trend/attempts/confidence stay consistent. BYOK keys stay in the browser (`learningcurve-byok-v1`) and AI marker calls go browser-direct to the configured provider; see `docs/SECURITY_AND_PRIVACY.md`.

## Scoring contract

`computeReadiness(profile, targetKey) -> { index, targetLabel, components[], gatesApplied[], drivers[], confidence }`

- Components combined by **weighted geometric mean** over available (non-null) evidence; weights renormalise, missing ≠ zero.
- Role weights come from `TARGETS[targetKey].weights`.
- **Gates** (exported in `GATES`): arrears ≥ 2 or CGPA < 6.0 caps index at 55; communication < 40 caps client-facing targets at 65. Binding gates are listed with messages — a strong interview score cannot buy past an eligibility floor, mirroring real placement screening.
- Pure function: same profile + target always yields the same result. Testable in isolation.

## How the 7 SVC features plug in later

1. **AI Admission Assistant** — diagnostic quiz + prior marks write initial `concepts.*` and `components.admissionPrior`. Output is a readiness index, never admit/reject. Stream-fit compares diagnostic subscores to per-stream priors.
2. **Smart Student Management** — faculty view aggregates many profiles (heatmap + at-risk queue); interventions write back into a student's path. Aggregate-only, privacy-safe.
3. **Student Performance Prediction** — quiz/exam results call `applyConceptResult`; existing backend Model 1 (`POST /predict`, XGBoost) returns risk band + drivers into the `academic` component.
4. **AI Resume Analyzer** — resume extraction (`POST /extract-resume`) produces claimed skills/documents; cross-check vs evidence-backed mastery writes `validatedSkills` + `documents`, flags claim inflation.
5. **Career Recommendation Engine** — selects `TARGETS` overlay; gaps = target − current per concept; suggestions ranked later by Model 2 counterfactual Δ (placement probability), not adjectives.
6. **Personalized Learning Path Generator** — orders gap concepts by prerequisites, then re-plans after every result written via `applyConceptResult`; ranked by predicted gain per effort-week.
7. **AI Interview Preparation** — question banks target weak high-weight concepts for the selected role; rubric subscores write `interview` component and concept updates. Web Speech with typed fallback; banks hardcoded so the demo never depends on network/keys.

## Foundation NON-goals

No quiz/resume/interview logic, no ML calls (health chip only), no auth, no routing library, no new dependencies, no backend changes. If a feature needs state that doesn't fit the profile shape above, the shape gets extended deliberately — not forked per feature.
