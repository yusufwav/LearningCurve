# AI orchestration

`POST /orchestrate` is stateless. The browser sends a sanitized snapshot from
localStorage; the backend plans, executes and verifies; the browser applies only
what the student confirms. One coordinator sits over eight existing capabilities.
It is not a swarm of independent agents.

## Request

```json
{
  "student": { "name": "...", "concepts": { "python": { "mastery": 68 } }, "...": "..." },
  "goal": "I want to become a machine learning engineer",
  "target": "sde",
  "available_hours_per_week": 6,
  "resume_text": "optional",
  "data_scope": "demo"
}
```

`student.concepts` is required. `data_scope` is `demo` (real rows plus labelled
synthetic scenarios) or `real` (collected listings only, no synthetic fill). The request body is capped at 500 KB and resume
text at 12,000 characters. `/orchestrate` is rate limited per client at 10 calls
per minute in the current single-process implementation.

## Registry

The registry in `backend/orchestrator.py` is the only source of callable tools.
`ALLOWED_TOOLS` is derived from it, so an unregistered tool cannot be named by a
planner or executed.

| Tool | Permission | Depends on | Timeout |
|---|---|---|---|
| `get_student_snapshot` | read | none | 2s |
| `analyse_resume_claims` | read | snapshot | 30s |
| `search_career_requirements` | read | none | 3s |
| `calculate_skill_gaps` | read | snapshot, requirements | 3s |
| `generate_learning_plan` | read | snapshot, gaps | 3s |
| `create_practice_activity` | read | snapshot, gaps | 2s |
| `propose_resume_evidence` | propose_write | resume claims | 2s |
| `check_academic_profile` | read | snapshot | 2s |

Each entry also declares typed inputs and an output schema. Downstream tools
receive typed output, not raw prose. No tool writes profile state.
`propose_resume_evidence` returns claim records plus a top-level
`requires_confirmation: true`; the browser writes them only after a click.
Responses expose `resume.claims`, `academic_check`, `proposed_profile_updates`
and the same confirmation flag.

## Workflows

| Workflow | Intent | Mandatory tools | Optional |
|---|---|---|---|
| `career_readiness` | career goal | snapshot, requirements, gaps, plan | resume claims, practice, claim proposal |
| `admission_readiness` | admission or eligibility | snapshot, academic check | none |
| `interview_prep` | interview practice | snapshot, requirements, gaps, practice | none |
| `resume_review` | resume feedback | snapshot, resume claims | claim proposal |
| `general_readiness` | ambiguous goal | snapshot | requirements |

Admission returns a profile summary and `eligibility: "not_evaluated"`. Cutoffs
and document rules are not in the dated dataset, so the tool lists missing inputs
instead of inventing a verdict. An ambiguous goal falls back to a read-only
snapshot plus requirements, not a pretend full career plan.

## Plan schema

```json
{
  "workflow": "career_readiness",
  "intent": "career",
  "tools": ["get_student_snapshot", "search_career_requirements", "..."],
  "reasons": { "get_student_snapshot": "short reason" },
  "skipped": [{ "tool": "analyse_resume_claims", "reason": "no resume text supplied" }]
}
```

The server rejects a plan when any of these is true:

- the workflow is unknown, or differs from the workflow the deterministic intent
  classifier selected;
- the tool list is empty, non-string, duplicated or longer than 8;
- a tool ID is not in the registry;
- a tool is outside the selected workflow;
- a mandatory tool for that workflow is missing;
- resume analysis is selected without resume text;
- a dependency is absent;
- the snapshot is not first, or a dependency appears after its dependent.

A rejected plan runs nothing. The deterministic rule-based plan takes over.

## Planner modes

| Mode | Meaning |
|---|---|
| `llm_planned` | The provider selected tool IDs inside the classified workflow, and validation passed. |
| `rule_based` | No model key was used. Intent rules selected the tools. |
| `rule_based_fallback` | The provider failed or returned an invalid plan. Rules took over. |

The UI prints the mode. A fallback is never labelled AI-planned. The
deterministic classifier owns the workflow: the provider may choose tools only
inside that workflow, so a model cannot turn a career question into an interview
session or an admission question into a full career plan. The optional LLM sees
the goal, target, resume presence and the registry description; it does not see
hidden chain-of-thought, and its output is a JSON plan only. Provider calls
time out at 20 seconds; a tool failure is recorded, not hidden.

## AI status flags

A single `mode` label is not enough to explain a run, so the response reports
independent flags:

| Flag | Meaning |
|---|---|
| `tool_selection` | The model chose tool IDs from the fixed registry inside the classified workflow. |
| `resume_extraction` | The model extracted resume excerpts, each checked verbatim. |
| `coach_narrative` | The model wrote a grounded coaching note. |
| `deterministic_scoring` | Scores, gaps, order and verification stayed deterministic. Always true. |

`mode` is `ai-assisted` when any of the first three is true, otherwise
`deterministic`, but `mode_note` names exactly which parts used a model. A run
with an LLM-planned tool list is therefore not described as deterministic.

## Execution limits

- At most 8 tool calls.
- 30-second total budget.
- Per-tool timeout from the registry.
- Tools run in-process under a measured deadline. A tool that overruns its budget
  has its output discarded and the overrun recorded; no thread is left behind.
- Every outbound provider call has its own finite connection/read timeout.
- A failed dependency is recorded as `skipped` with a reason. It is never swapped
  for a different tool silently.
- A timed-out optional tool is recorded and warned; a timed-out mandatory tool
  fails verification.
- The trace records tool name, status, summary, sources, duration and any
  profile-update proposal. It does not expose private reasoning, keys or resume text.

## Verifier

The verifier returns `passed`, `passed_with_warnings` or `failed`. Checks are
scoped to the selected workflow, so an admission run is not failed for lacking a
career plan, while a career run still fails if a mandatory tool did not succeed.

It checks that:

- the trace exists, starts with the snapshot, and uses only registry tools;
- the call budget and duplicate rule hold;
- the planner mode and workflow are recorded;
- the planner's selection covers every executed tool in dependency order;
- a non-LLM plan is not described as LLM-planned;
- every mandatory tool succeeded, and failed optional tools become warnings;
- snapshot concepts are present and mastery is an explicit 0 to 100 number;
- requirement groups have valid sources, and an empty result says so;
- synthetic requirements keep their `synthetic_demo` or `mixed` label, carry no
  outbound URL or application link, and are reported as illustrative rather than
  market demand;
- benchmark real and synthetic counts reconcile with the listings considered;
- gap states come from the allowed set and use no missing-score coercion;
- plan steps have a real activity link, objective, output, completion check and
  valid source URLs;
- a plan step reconciles with the gap row that produced it (mastery, goal, gap,
  status, requirement class);
- the plan total weeks equal the sum of step weeks and the hours assumption is
  stated, and a deep link matches the allowlisted tab and exact concept;
- resume claims are quoted, classified and never treated as mastery;
- proposed writes require confirmation;
- an academic check does not claim an eligibility verdict.

Missing data is `unknown`, never zero. A legitimate empty set must be explicit,
for example "no gaps at the current targets", and an empty plan carries its own
reason. The request model accepts no caller key or model: those come only from
the server environment and never appear in a response, error or trace.

## Canonical plan ownership

`job_intel.build_plan` is the only plan producer. The browser stores the plan
returned by a run inside that run entry (`orchestratorRuns[].plan`) after a
sanitizing pass that re-bounds every number, rebuilds deep links and keeps only
`http(s)` source URLs. The Career & Path tab reads that stored plan through a
single selector:

- it renders the newest plan whose target matches the selected target;
- if the plan covers a concept whose mastery has changed since the run, it says
  the plan may be out of date and offers a re-run;
- if there is no plan for the target, it asks for a run instead of computing one.

No client code recomputes plan order, weeks or links. Intelligence and Career &
Path therefore cannot disagree about the steps.

## Fallback and errors

Provider failure, malformed JSON, an invalid plan, or a missing key all fall back
to rules. The response still contains a planner block, a trace and verification.
Unexpected server errors return a generic 500 with the exception type only, never
a stack trace or user data.
