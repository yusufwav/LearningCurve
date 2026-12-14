// Client for the Intelligence Orchestrator. The browser sends a sanitized
// snapshot of the local profile; the backend is stateless and returns a
// validated plan + trace. No state is written without explicit confirmation.
import { API_BASE } from "./apiBase.js";
import { CONCEPTS } from "./data.js";
import { addEvidence, getConcept, sanitizePlan } from "./profile.js";

const CONCEPT_LABELS = Object.fromEntries(CONCEPTS.map((c) => [c.id, c.label]));

export function buildStudentSnapshot(profile, targetKey = "sde") {
  const concepts = {};
  for (const { id } of CONCEPTS) {
    const c = getConcept(profile, id);
    concepts[id] = {
      mastery: c.mastery,
      attempts: c.attempts,
      trend: c.trend,
      confidence: c.confidence,
      source: c.source,
      evidence: (Array.isArray(profile?.evidence) ? profile.evidence : [])
        .filter((e) => e.conceptId === id)
        .slice(-8)
        .map((e) => ({
          type: e.type,
          source: e.source,
          excerpt: e.excerpt,
          score: e.score,
          createdAt: e.createdAt,
        })),
    };
  }
  return {
    personaId: profile?.personaId ?? "custom",
    name: profile?.name ?? "Student",
    targetKey,
    year: profile?.year ?? 2,
    cgpa: profile?.cgpa ?? null,
    arrears: profile?.arrears ?? null,
    attendance: profile?.attendance ?? null,
    studyHoursWeek: profile?.studyHoursWeek ?? null,
    onTimeRatio: profile?.onTimeRatio ?? null,
    experienceCounts: profile?.experienceCounts ?? {},
    documents: profile?.documents ?? {},
    components: profile?.components ?? {},
    concepts,
  };
}

export async function runOrchestrator({ profile, targetKey, goal, hours, resumeText, dataScope = "demo" }) {
  // The orchestrator never receives a BYOK key. Interview and resume AI calls
  // go browser-direct; this endpoint stays deterministic (or uses an operator
  // server key, which is disclosed in the UI).
  const body = {
    student: buildStudentSnapshot(profile, targetKey),
    goal: String(goal ?? "").trim(),
    target: targetKey,
    available_hours_per_week: Number(hours) || 6,
    resume_text: String(resumeText ?? "").slice(0, 12000),
    data_scope: dataScope === "real" ? "real" : "demo",
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  let res;
  try {
    res = await fetch(`${API_BASE}/orchestrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    throw new Error(
      err?.name === "AbortError"
        ? "The intelligence engine took too long. The deterministic plan still works locally."
        : "Could not reach the backend. Start it on port 8000 and try again."
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.json())?.detail ?? "";
    } catch {
      detail = "";
    }
    throw new Error(detail || `Backend returned HTTP ${res.status}.`);
  }
  return res.json();
}

export function buildRunSummary(result, profile) {
  const concepts = {};
  const confidence = {};
  for (const { id } of CONCEPTS) {
    const concept = getConcept(profile, id);
    concepts[id] = concept.mastery;
    confidence[id] = concept.confidence;
  }
  return {
    id: `run-${Date.now()}`,
    goal: String(result?.goal ?? "").slice(0, 200),
    target: result?.target ?? "sde",
    score: result?.match?.score ?? null,
    evidenceCount: Array.isArray(profile?.evidence) ? profile.evidence.length : 0,
    createdAt: Date.now(),
    concepts,
    confidence,
    plan: sanitizePlan(result?.plan),
  };
}

/**
 * The latest validated backend plan, optionally for a specific target. This is
 * the only plan the Career & Path tab may render; it never recomputes ordering
 * locally.
 */
export function latestPlanFor(profile, targetKey) {
  const runs = Array.isArray(profile?.orchestratorRuns) ? profile.orchestratorRuns : [];
  for (let i = runs.length - 1; i >= 0; i -= 1) {
    const run = runs[i];
    if (run?.plan && (targetKey == null || run.target === targetKey)) {
      return { run, plan: run.plan, stale: planIsStale(run, profile) };
    }
  }
  return null;
}

/** True when any concept covered by the plan moved since the run snapshot. */
export function planIsStale(run, profile) {
  const plan = run?.plan;
  if (!plan) return false;
  const ids = new Set([
    ...(plan.steps ?? []).map((s) => s.conceptId),
    ...Object.keys(plan.goals ?? {}),
  ]);
  for (const id of ids) {
    const atRun = run.concepts?.[id];
    if (typeof atRun === "number" && getConcept(profile, id).mastery !== atRun) return true;
  }
  return false;
}

export function diffRuns(previous, profile) {
  if (!previous) return null;
  const changes = [];
  const confidenceChanges = [];
  const hasConfidenceHistory =
    previous.confidence && typeof previous.confidence === "object" && Object.keys(previous.confidence).length > 0;
  for (const { id, label } of CONCEPTS) {
    const before = Number(previous.concepts?.[id] ?? 0);
    const after = getConcept(profile, id).mastery;
    if (after !== before) changes.push({ conceptId: id, label, from: before, to: after, delta: after - before });
    if (hasConfidenceHistory) {
      const confBefore = Number(previous.confidence[id] ?? 0);
      const confAfter = getConcept(profile, id).confidence;
      if (Math.abs(confAfter - confBefore) >= 0.005) {
        confidenceChanges.push({
          conceptId: id, label, from: confBefore, to: confAfter, delta: confAfter - confBefore,
        });
      }
    }
  }
  changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  confidenceChanges.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const evidenceNow = Array.isArray(profile?.evidence) ? profile.evidence.length : 0;
  return {
    changes,
    confidenceChanges,
    evidenceDelta: evidenceNow - Number(previous.evidenceCount ?? 0),
    evidenceNow,
    since: previous.createdAt,
    previousScore: previous.score,
  };
}

export function applyEvidenceUpdates(profile, updates) {
  let next = profile;
  let applied = 0;
  for (const update of Array.isArray(updates) ? updates : []) {
    if (!update?.conceptId || update.kind !== "evidence") continue;
    const before = next;
    next = addEvidence(next, {
      conceptId: update.conceptId,
      type: update.type,
      source: update.source,
      excerpt: update.excerpt,
      score: update.score,
      confidence: update.confidence,
    });
    if (next !== before) applied += 1;
  }
  return { profile: next, applied };
}

export function conceptName(conceptId) {
  return CONCEPT_LABELS[conceptId] ?? conceptId;
}
