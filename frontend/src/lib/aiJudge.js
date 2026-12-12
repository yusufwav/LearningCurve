// Optional BYOK (bring-your-own-key) AI marker for Interview answers.
// Browser-direct calls to any OpenAI-compatible /chat/completions endpoint
// the user configures (e.g. OpenRouter). The key lives only in this
// browser's localStorage and is only ever sent to that provider — never to
// the LearningCurve backend. Any failure falls back to the deterministic
// keyword-rubric scorer in interview.js.

export const BYOK_STORAGE_KEY = "learningcurve-byok-v1";

export function loadByokConfig() {
  try {
    const raw = localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    if (!cfg || typeof cfg !== "object" || !cfg.apiKey) return null;
    return {
      baseUrl: String(cfg.baseUrl ?? "").replace(/\/+$/, ""),
      model: String(cfg.model ?? ""),
      apiKey: String(cfg.apiKey ?? ""),
    };
  } catch {
    return null;
  }
}

export function saveByokConfig(cfg) {
  try {
    localStorage.setItem(
      BYOK_STORAGE_KEY,
      JSON.stringify({
        baseUrl: String(cfg?.baseUrl ?? "").replace(/\/+$/, ""),
        model: String(cfg?.model ?? ""),
        apiKey: String(cfg?.apiKey ?? ""),
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function clearByokConfig() {
  try {
    localStorage.removeItem(BYOK_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

const clampScore = (v) => Math.min(100, Math.max(0, Math.round(v)));

/** Robustly extract the judge's JSON verdict from a model reply. */
export function parseJudgeJson(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    const score = Number(obj.score);
    if (!Number.isFinite(score)) return null;
    const list = (v) =>
      Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 8) : [];
    return {
      score: clampScore(score),
      covered: list(obj.covered),
      missing: list(obj.missing),
      feedback: typeof obj.feedback === "string" ? obj.feedback.slice(0, 300) : "",
      relevant: obj.relevant !== false,
    };
  } catch {
    return null;
  }
}

export function buildJudgeMessages(question, answerText) {
  return [
    {
      role: "system",
      content:
        "You are a strict but fair technical interview marker. Judge the MEANING of the answer: understand synonyms, paraphrases and spoken number words (e.g. \"eight hundred and eighty\" means 880). Reward correct ideas even if phrased differently; penalise wrong facts and heavily penalise answers that are about a different topic. Reply with ONLY a JSON object, no other text: {\"score\": <0-100 integer>, \"covered\": [\"idea phrases the answer got right\"], \"missing\": [\"key ideas missing or wrong\"], \"feedback\": \"<1-2 plain sentences for the student>\", \"relevant\": <true if the answer addresses the question, false if off-topic>}.",
    },
    {
      role: "user",
      content: [
        `Interview question: ${question?.prompt ?? ""}`,
        `Topic: ${question?.conceptId ?? ""}`,
        `Rubric ideas (meaning matters, not exact words): ${(question?.keywords ?? []).join(", ")}`,
        `Candidate's answer: ${answerText}`,
      ].join("\n"),
    },
  ];
}

/** Call the user's configured provider. Throws with a readable message on any failure. */
export async function judgeAnswer(cfg, question, answerText, { timeoutMs = 20000 } = {}) {
  if (!cfg?.apiKey) throw new Error("no API key saved");
  if (!cfg.baseUrl) throw new Error("no base URL set");
  if (!cfg.model) throw new Error("no model set");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: buildJudgeMessages(question, answerText),
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`provider returned HTTP ${res.status}`);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    const verdict = parseJudgeJson(content);
    if (!verdict) throw new Error("provider reply couldn't be understood");
    return verdict;
  } catch (err) {
    if (err?.name === "AbortError") throw new Error("AI judge timed out");
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
