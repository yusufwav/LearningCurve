# Security and privacy notes

This is a hackathon prototype. The notes below describe what the current code
actually does, not what a production system would do.

## Where profiles live

- The profile is stored in this browser's `localStorage`.
- Demo and personal profiles use separate keys:
  - personal: `learningcurve-profile-v1`
  - demo: `learningcurve-demo-v1`
- Switching modes cannot copy records between the two paths. A record saved in
  one namespace is rejected when loaded from the other.
- There is no authenticated student database and no institutional multi-student
  management. The faculty view is a simulated demo over a synthetic cohort.

## Deterministic mode

Without any model key, every score, gap, plan, requirement label and verifier
check is rule-based. The `/orchestrate` request receives a sanitized profile
snapshot:

- persona id, name, target, year, CGPA, arrears, attendance
- study hours, on-time ratio, experience counts, document statuses, components
- per-concept mastery, attempts, trend, confidence, source and up to 8 evidence
  excerpts per concept

The backend is stateless: it does not write the snapshot to disk. Proposed
profile changes are returned for confirmation and are applied in the browser.

## Browser-direct BYOK (Interview and Resume)

- The key is saved in `localStorage` under `learningcurve-byok-v1`.
- AI marking calls the OpenAI-compatible endpoint configured by the user,
  directly from the browser, with an `Authorization` header.
- The key is not sent to the LearningCurve backend. The Intelligence endpoint
  never receives it.
- When AI marking is used, the interview answer or resume text is sent to that
  provider. The provider's retention and privacy terms apply. Resume text is
  capped at 12,000 characters in the client.
- Failures fall back to the deterministic checklist or lexicon marker.

## Server key mode

An operator can set `OPENROUTER_API_KEY` on the backend. If present,
`/orchestrate` may use it to select registry tool IDs and to review resume
wording. A plan is validated server-side and any failure falls back to rules. The
key is read from the environment, never logged, and never returned to the
browser. The `/orchestrate` request model accepts no key or model fields at all,
so an API client cannot supply or override one.

## PDF extraction

`POST /extract-resume` accepts PDF only, parses it in memory with pypdf, and
returns text plus a character count. It does not store the file or the text, does
not infer skills, and does not call a provider. The browser receives the text and
the student decides whether to keep it.

## Logging

- The application does not log request bodies, API keys, resume text or profile
  snapshots.
- Uvicorn access logs record method, path and status only.
- Error responses return an exception class name, not internals or stack traces.
- The in-memory rate limiter is prototype-level: it is per process and resets on
  restart. It is not shared protection across instances.

## Network limits

- CORS is an explicit allowlist from `FRONTEND_ORIGINS`. The default is the local
  Vite dev and preview origins. A literal `*` is honoured only when an operator
  sets it deliberately.
- Request bodies are size-limited (`/orchestrate` rejects snapshots over 500 KB)
  and resume text is truncated to 12,000 characters.
- Provider calls have timeouts (20 seconds for planning) and deterministic
  fallbacks.
- The job snapshot is a dated file of public listings, not a live scrape.
- There is no authentication. The API is intended for local or controlled demo
  deployment, not for untrusted public traffic without a gateway and shared rate
  limiting.
