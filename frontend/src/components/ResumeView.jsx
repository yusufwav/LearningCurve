import { useState } from "react";
import { compareClaims, CLAIM_STATUS_LABELS, extractClaimedSkills } from "../lib/resumeSkills.js";
import { deriveDocumentsComponent, recordTestWin, addEvidence } from "../lib/profile.js";
import { extractResumeWithAi, loadByokConfig } from "../lib/aiJudge.js";
import { API_BASE } from "../lib/apiBase.js";

const API = API_BASE;

const DOCS = [
  { id: "transcript", label: "Marks transcript / 12th certificate" },
  { id: "resume", label: "Updated resume" },
  { id: "government_id", label: "Government ID" },
  { id: "category_certificate", label: "Category / EWS certificate (if applicable)" },
  { id: "passport_photos", label: "Passport photos" },
];
const DOC_STATUSES = [
  ["verified", "Verified"],
  ["pending", "Pending"],
  ["missing", "Missing"],
  ["expired", "Expired"],
];

export default function ResumeView({ profile, setProfile }) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState(null);
  const [docState, setDocState] = useState(() => ({ ...(profile.documents ?? {}) }));
  const [aiBusy, setAiBusy] = useState(false);
  const [aiNote, setAiNote] = useState(null); // { kind: "ok" | "err", text }

  const withClaimEvidence = (prev, rows, label) => {
    let next = prev;
    for (const row of rows ?? []) {
      if (!row.claimed) continue;
      next = addEvidence(next, {
        conceptId: row.conceptId,
        type: "resume_claim",
        source: "Resume analysis (unverified claim)",
        excerpt: `${label}: ${row.matchedTerms.join(", ")}`,
        score: null,
        confidence: 0.25,
      });
    }
    return next;
  };

  const analyze = (rawText) => {
    const trimmed = String(rawText ?? "").trim();
    if (!trimmed) {
      setError("Paste your resume text first, or upload a PDF, then tap Analyze.");
      return;
    }
    setError("");
    const extracted = extractClaimedSkills(trimmed);
    const result = compareClaims(profile, extracted);
    setComparison(result);
    setProfile((prev) => {
      const withClaims = withClaimEvidence(prev, result.rows, "Resume keyword match");
      const next = {
        ...withClaims,
        components: { ...withClaims.components, validatedSkills: result.validatedComponent },
      };
      return (result.validatedComponent?.score ?? 0) >= 80 ? recordTestWin(next, "resume") : next;
    });
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API}/extract-resume`, { method: "POST", body: form });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setText(data.text_preview ?? "");
    } catch {
      setError("Couldn't read that PDF just now (is the backend on?). Pasting the text works exactly the same, copy your resume text into the box and tap Analyze.");
    } finally {
      setBusy(false);
    }
  };

  // BYOK semantic re-check: same key as Interview (saved in this browser).
  // Sends the resume text above to the user's chosen provider only.
  const recheckWithAi = async () => {
    const cfg = loadByokConfig();
    if (!cfg?.apiKey) {
      setAiNote({
        kind: "err",
        text: "No AI key saved yet, add one in the Interview tab's “AI marking with your own key” panel; the same key is reused here.",
      });
      return;
    }
    if (!text.trim()) {
      setAiNote({ kind: "err", text: "Paste your resume text first, then re-check with AI." });
      return;
    }
    setAiBusy(true);
    setAiNote(null);
    try {
      const parsed = await extractResumeWithAi(cfg, text);
      const deterministic = extractClaimedSkills(text);
      const merged = { ...deterministic };
      let extra = 0;
      for (const [id, terms] of Object.entries(parsed.claims)) {
        const before = merged[id]?.length ?? 0;
        merged[id] = [...new Set([...(merged[id] ?? []), ...terms])];
        if (!deterministic[id]) extra += 1;
        else if (merged[id].length > before) extra += 1;
      }
      const result = compareClaims(profile, merged);
      setComparison(result);
      setProfile((prev) => {
        const withClaims = withClaimEvidence(prev, result.rows, "AI-checked resume claim");
        const next = {
          ...withClaims,
          components: { ...withClaims.components, validatedSkills: result.validatedComponent },
        };
        return (result.validatedComponent?.score ?? 0) >= 80 ? recordTestWin(next, "resume") : next;
      });
      setAiNote({
        kind: "ok",
        text: `AI re-check done (${cfg.model}): ${extra} extra claim${extra === 1 ? "" : "s"} found beyond the checklist. ${parsed.summary}`.trim(),
      });
    } catch (err) {
      setAiNote({
        kind: "err",
        text: `AI re-check failed (${err?.message ?? "unknown error"}), checklist result unchanged.`,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const saveDocuments = () => {
    setProfile((prev) => {
      const updated = { ...prev, documents: docState };
      return {
        ...updated,
        components: { ...updated.components, documents: deriveDocumentsComponent(updated) },
      };
    });
  };

  const backed = comparison?.rows.filter((r) => r.status === "backed").length ?? 0;
  const unproven = comparison?.rows.filter((r) => r.status === "unproven").length ?? 0;

  return (
    <>
    <section className="card resume-card">
      <span className="eyebrow">Resume &amp; paperwork</span>
      <h2 className="adm-title">Does your resume match your real skills?</h2>
      <p className="adm-sub">
        Paste your resume or upload a PDF. We compare claimed skills with your practised ones.
      </p>

      <label className="adm-field resume-label" style={{ marginTop: 22 }}>
        <span>Your resume text</span>
        <textarea
          className="resume-textarea"
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste your CV here"
        />
      </label>

      <div className="quiz-nav resume-actions">
        <label className="btn-ghost file-btn">
          {busy ? "Reading PDF…" : "Upload PDF"}
          <input type="file" accept=".pdf,application/pdf" onChange={onFile} disabled={busy} hidden />
        </label>
        {fileName && <span className="adm-note">{fileName}</span>}
        <button type="button" className="btn-primary" onClick={() => analyze(text)} disabled={busy}>
          Analyze my resume
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={recheckWithAi}
          disabled={busy || aiBusy}
          title="Sends the resume text above to your configured AI provider (BYOK key from the Interview tab)"
        >
          {aiBusy ? "Asking AI…" : "Re-check with AI (BYOK)"}
        </button>
      </div>
      {error && <p className="risk-error">{error}</p>}
      {aiNote && (
        <p className={aiNote.kind === "err" ? "risk-error" : "adm-note"} style={aiNote.kind === "ok" ? { marginTop: 12, lineHeight: 1.55 } : undefined}>
          {aiNote.text}
        </p>
      )}

      {comparison && (
        <div className="claim-results" aria-live="polite">
          <p className="result-line">
            {backed} skill{backed === 1 ? "" : "s"} backed by practice
            {unproven > 0 && <> · {unproven} claimed but not proven yet</>}.
            Your "Skills you've shown you have" score has been updated.
          </p>
          <div className="result-list">
            {comparison.rows.map((r) => (
              <div className="result-row claim-row" key={r.conceptId}>
                <span className="claim-main">
                  {r.label}
                  {r.matchedTerms.length > 0 && (
                    <span className="claim-terms">{r.matchedTerms.join(", ")}</span>
                  )}
                </span>
                <span className={`claim-status claim-${r.status}`}>
                  {CLAIM_STATUS_LABELS[r.status]} · {r.mastery}/100
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

    </section>

    <section className="card resume-card documents-card">
      <div className="documents-panel">
        <h3 className="fit-title" style={{ marginTop: 0 }}>Paperwork checklist</h3>
        <p className="adm-sub">Tick where each document stands. This feeds your "Paperwork sorted" score.</p>
        <div className="doc-list">
          {DOCS.map(({ id, label }) => (
            <div className="doc-row" key={id}>
              <span>{label}</span>
              <select
                className="doc-select"
                value={docState[id] ?? "pending"}
                aria-label={label}
                onChange={(e) => setDocState((d) => ({ ...d, [id]: e.target.value }))}
              >
                {DOC_STATUSES.map(([value, textLabel]) => (
                  <option key={value} value={value}>{textLabel}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <div className="quiz-nav">
          <span className="adm-note">Saved to your profile on this device.</span>
          <button type="button" className="btn-primary" onClick={saveDocuments}>
            Save paperwork
          </button>
        </div>
      </div>
    </section>
    </>
  );
}
