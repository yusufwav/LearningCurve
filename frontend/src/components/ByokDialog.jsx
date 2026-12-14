import { useEffect, useRef, useState } from "react";
import {
  clearByokConfig,
  DECISION_PRESETS,
  loadByokConfig,
  saveByokConfig,
} from "../lib/aiJudge.js";

/**
 * Browser-direct AI key settings. Reachable from the header on every tab and
 * every screen size, so a key can be added without hunting for the Interview
 * page. The key stays in this browser; the backend never sees it.
 */
export default function ByokDialog({ onClose }) {
  const [draft, setDraft] = useState(
    () => loadByokConfig() ?? { baseUrl: "", model: "", apiKey: "" }
  );
  const [note, setNote] = useState("");
  const firstField = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => firstField.current?.focus(), 30);
    const onKey = (event) => {
      if (event.key === "Escape") onCloseRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const save = () => {
    const ok = saveByokConfig({
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
    });
    setNote(ok ? "Key saved in this browser only." : "This browser blocked storage, so the key was not saved.");
  };

  const clear = () => {
    clearByokConfig();
    setDraft({ baseUrl: "", model: "", apiKey: "" });
    setNote("Key removed from this browser.");
  };

  return (
    <div className="modal-root">
      <button
        type="button"
        className="modal-scrim"
        aria-label="Close AI key settings"
        onClick={() => onClose?.()}
      />
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="byok-title">
        <div className="modal-head">
          <h2 id="byok-title">AI key settings</h2>
          <button type="button" className="modal-close" onClick={() => onClose?.()} aria-label="Close">
            ×
          </button>
        </div>
        <p className="adm-note">
          Optional key for Interview and Resume marking. It is stored in this browser and sent
          directly to the provider you choose. It is not sent to the LearningCurve backend.
        </p>

        <div className="byok-presets">
          <span className="adm-note">Presets:</span>
          {DECISION_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="btn-ghost"
              title={p.hint}
              onClick={() =>
                setDraft((d) => ({ ...d, baseUrl: p.baseUrl, model: p.model }))
              }
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="intake-grid">
          <label className="adm-field">
            <span>Provider base URL</span>
            <input
              ref={firstField}
              value={draft.baseUrl}
              onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
              placeholder="https://openrouter.ai/api/v1"
              autoComplete="off"
              spellCheck="false"
            />
          </label>
          <label className="adm-field">
            <span>Model</span>
            <input
              value={draft.model}
              onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
              placeholder="perplexity/pplx-decider-flash-v1.3:free"
              autoComplete="off"
              spellCheck="false"
            />
          </label>
        </div>

        <label className="adm-field modal-key">
          <span>API key</span>
          <input
            type="password"
            value={draft.apiKey}
            onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
            placeholder="Paste your key"
            autoComplete="off"
          />
        </label>

        <p className="adm-note">
          Without a key, every score still works through the deterministic checklist. The key never
          leaves this browser.
        </p>

        <div className="modal-actions">
          <button type="button" className="btn-primary" onClick={save} disabled={!draft.apiKey.trim()}>
            Save key
          </button>
          <button type="button" className="btn-ghost" onClick={clear}>
            Clear key
          </button>
        </div>
        {note && (
          <p className="adm-note" role="status">
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
