import { useMemo, useRef, useState } from "react";
import { CONCEPT_MAP } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import {
  certsForTarget,
  loadEarnedCerts,
  readinessForCert,
  saveEarnedCerts,
} from "../lib/certifications.js";

export default function CertsView({ profile, target, targetKey }) {
  const certs = useMemo(() => certsForTarget(targetKey), [targetKey]);
  const [selectedId, setSelectedId] = useState(certs[0]?.id ?? null);
  const cert = certs.find((c) => c.id === selectedId) ?? certs[0] ?? null;
  const readiness = cert ? readinessForCert(profile, cert) : null;
  const [earned, setEarned] = useState(() => loadEarnedCerts());
  const [toast, setToast] = useState(null); // { name, leaving }
  const toastTimers = useRef([]);

  const pick = (id) => setSelectedId(id);

  const toggleEarned = (c) => {
    setEarned((prev) => {
      const next = new Set(prev);
      const nowEarned = !next.has(c.id);
      if (nowEarned) next.add(c.id);
      else next.delete(c.id);
      saveEarnedCerts(next);
      window.dispatchEvent(new Event("learningcurve-certs-changed"));
      if (nowEarned) {
        toastTimers.current.forEach((t) => window.clearTimeout(t));
        setToast({ name: c.name, leaving: false });
        toastTimers.current = [
          window.setTimeout(() => setToast((t) => (t ? { ...t, leaving: true } : t)), 2600),
          window.setTimeout(() => setToast(null), 3000),
        ];
      }
      return next;
    });
  };

  return (
    <>
      {toast && (
        <div className={`phone-notif cert-toast${toast.leaving ? " leaving" : ""}`} role="status" aria-live="polite">
          <span className="phone-notif-icon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 20 20" fill="none">
              <path d="M10 2.5L17.5 16H2.5L10 2.5Z" stroke="#E8B54D" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
          </span>
          <p className="phone-notif-text">Career map updated: {toast.name} logged</p>
          <button
            type="button"
            className="phone-notif-x"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}
    <section className="card certs-card">
      <span className="eyebrow">Certifications</span>
      <h2 className="adm-title">Certificates that actually help, cheapest first</h2>
      <p className="adm-sub">
        For <strong>{target.label}</strong>, sorted by cost. Prices are indicative USD list
        prices (Dec 2026), providers change fees and regional pricing, so confirm on the
        official page before paying anyone. Click a certificate for the honest caveats and
        listing options.
      </p>

      <div className="certs-layout">
        <div className="certs-list" role="group" aria-label="Certifications sorted by price">
          {certs.map((c) => (
            <button
              key={c.id}
              type="button"
              className={c.id === cert?.id ? "cert-row selected" : "cert-row"}
              aria-pressed={c.id === cert?.id}
              onClick={() => pick(c.id)}
            >
              <span className="cert-row-main">
                <span className="cert-name">{c.name}</span>
                <span className="claim-terms">
                  {c.provider} · {c.level}
                </span>
              </span>
              <span className={c.priceUSD === 0 ? "cert-price free" : "cert-price"}>
                {c.priceLabel}
              </span>
            </button>
          ))}
        </div>

        {cert && (
          <aside className="cert-detail" aria-live="polite">
            <h3 className="cert-detail-title">{cert.name}</h3>
            <p className="job-panel-meta">
              {cert.provider} · {cert.level} level · {cert.priceLabel}
            </p>
            <p className="cert-section-head">Why it helps</p>
            <p className="feedback-covered">{cert.benefit}</p>
            <p className="cert-section-head">The caveat</p>
            <p className="feedback-missing">{cert.caveat}</p>

            {readiness !== null && (
              <>
                <p className="cert-section-head">Your readiness (related skills)</p>
                <div className="imp-row cert-ready-row">
                  <span className="imp-label">
                    {cert.concepts.map((id) => CONCEPT_MAP[id]?.label ?? id).join(" · ")}
                  </span>
                  <div
                    className="imp-track"
                    role="img"
                    aria-label={`Readiness ${readiness} out of 100 across ${cert.concepts.join(", ")}`}
                  >
                    <i className="imp-white" style={{ width: `${readiness}%` }} />
                  </div>
                  <span className="imp-nums">{readiness}/100</span>
                </div>
                <p className="adm-note" style={{ marginTop: 6 }}>
                  From your map:{" "}
                  {cert.concepts
                    .map((id) => `${CONCEPT_MAP[id]?.label ?? id} ${getConcept(profile, id).mastery}`)
                    .join(" · ")}
                </p>
              </>
            )}

            <p className="cert-section-head">Ways to take it</p>
            <div className="cert-listings">
              {cert.listings.map((l) => (
                <a
                  key={l.provider}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="cert-listing"
                >
                  <span>
                    <strong>{l.provider} ↗</strong>
                    <span className="claim-terms">{l.priceNote}</span>
                  </span>
                </a>
              ))}
            </div>
            <p className="job-source">
              Prices checked against provider list prices, confirm before paying. LearningCurve
              earns nothing from these links.
            </p>
            <div className="quiz-nav" style={{ marginTop: 16, justifyContent: "center" }}>
              <span className="adm-note">
                {earned.has(cert.id)
                  ? "On your career map above."
                  : "Logging this lights up the career map above."}
              </span>
              <button type="button" className="btn-primary" onClick={() => toggleEarned(cert)}>
                {earned.has(cert.id) ? "Earned. Tap to unmark" : "Mark as earned"}
              </button>
            </div>
          </aside>
        )}
      </div>
    </section>
    </>
  );
}
