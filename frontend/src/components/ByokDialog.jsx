import { useEffect, useRef, useState } from "react";
import {
  clearByokConfig,
  DECISION_PRESETS,
  loadByokConfig,
  saveByokConfig,
} from "../lib/aiJudge.js";

const STEPS = [
  {
    title: "Get a free key",
    body: "Open OpenRouter's key page, create one, and keep it handy. A free model is enough to start.",
    link: { href: "https://openrouter.ai/keys", label: "Open OpenRouter keys" },
  },
  {
    title: "Pick a preset",
    body: "Decider Flash is a good default. It fills the endpoint and the model for you.",
  },
  {
    title: "Paste and save",
    body: "Paste the key into the field below, then press Save key. The checklist still works if you skip this.",
  },
];

/**
 * Browser-direct AI key settings. Opens on every visit, with a three-step
 * tutorial, a skip confirmation and a short "click around" finish.
 */
export default function ByokDialog({ onClose }) {
  const [draft, setDraft] = useState(
    () => loadByokConfig() ?? { baseUrl: "", model: "", apiKey: "" }
  );
  const [note, setNote] = useState("");
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [skipConfirm, setSkipConfirm] = useState(false);
  const firstField = useRef(null);
  const presetsRef = useRef(null);
  const keyField = useRef(null);

  // Walk the form with the tutorial, so Save is never below the fold unnoticed.
  useEffect(() => {
    const target = step === 1 ? presetsRef.current : step === 2 ? keyField.current : firstField.current;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [step]);

  const requestClose = () => {
    if (finished) onClose?.();
    else setSkipConfirm(true);
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => firstField.current?.focus(), 30);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      if (finished) onClose?.();
      else setSkipConfirm(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finished, onClose]);

  const save = () => {
    const ok = saveByokConfig({
      baseUrl: draft.baseUrl.trim(),
      model: draft.model.trim(),
      apiKey: draft.apiKey.trim(),
    });
    setNote(
      ok
        ? "Key saved in this browser only."
        : "This browser blocked storage, so the key was not saved."
    );
    return ok;
  };

  const clear = () => {
    clearByokConfig();
    setDraft({ baseUrl: "", model: "", apiKey: "" });
    setNote("Key removed from this browser.");
  };

  const next = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return;
    }
    if (draft.apiKey.trim()) save();
    setFinished(true);
  };

  return (
    <div className="modal-root">
      <button
        type="button"
        className="modal-scrim"
        aria-label="Close AI key settings"
        onClick={requestClose}
      />
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="byok-title">
        <div className="modal-head">
          <h2 id="byok-title">AI key settings</h2>
          {!finished && !skipConfirm && (
            <button type="button" className="modal-skip" onClick={() => setSkipConfirm(true)}>
              Skip
            </button>
          )}
          <button type="button" className="modal-close" onClick={requestClose} aria-label="Close">
            ×
          </button>
        </div>

        {skipConfirm ? (
          <div className="skip-confirm">
            <h3>Skip the key?</h3>
            <p>
              LearningCurve is designed around an optional LLM layer. Skipping it
              leaves out model-assisted tool selection, resume wording and AI
              interview marking. The deterministic scores, gaps, plan and verifier
              all still work.
            </p>
            <div className="skip-actions">
              <button type="button" className="btn-danger" onClick={() => onClose?.()}>
                I&apos;m sure
              </button>
              <button type="button" className="btn-ghost" onClick={() => setSkipConfirm(false)}>
                Keep going
              </button>
            </div>
          </div>
        ) : finished ? (
          <div className="finish">
            <h3>You&apos;re set.</h3>
            <p>
              Click around. The radar, the India map, the plan and the milestone
              graph all respond. Start with Intelligence if you want the full loop.
            </p>
            <div className="skip-actions">
              <button type="button" className="btn-primary" onClick={() => onClose?.()}>
                Start exploring
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="adm-note">
              Optional key for Interview and Resume marking. It is stored in this
              browser and sent directly to the provider you choose. It is not sent
              to the LearningCurve backend.
            </p>

            <div className="tutorial">
              <span className="tutorial-num" aria-hidden="true">
                {step + 1}
              </span>
              <div className="tutorial-body">
                <p className="tutorial-step">
                  Step {step + 1} of {STEPS.length}
                </p>
                <h3>{STEPS[step].title}</h3>
                <p>
                  {STEPS[step].body}
                  {STEPS[step].link && (
                    <>
                      {" "}
                      <a href={STEPS[step].link.href} target="_blank" rel="noreferrer">
                        {STEPS[step].link.label}
                      </a>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                className="tutorial-next"
                onClick={next}
                aria-label={step === STEPS.length - 1 ? "Finish the tutorial" : "Next step"}
              >
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M4 10h11M11 5.5L15.5 10L11 14.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>

            <div className="byok-presets" ref={presetsRef}>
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
                ref={keyField}
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                placeholder="Paste your key"
                autoComplete="off"
              />
            </label>

            <p className="adm-note">
              Without a key, every score still works through the deterministic
              checklist. The key never leaves this browser.
            </p>

            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={save}
                disabled={!draft.apiKey.trim()}
              >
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
          </>
        )}
      </div>
    </div>
  );
}
