import { useMemo, useState } from "react";
import { CONCEPT_MAP } from "../lib/data.js";
import { getConcept } from "../lib/profile.js";
import { certsForTarget, readinessForCert } from "../lib/certifications.js";

export default function CertsView({ profile, target, targetKey }) {
  const certs = useMemo(() => certsForTarget(targetKey), [targetKey]);
  const [selectedId, setSelectedId] = useState(certs[0]?.id ?? null);
  const cert = certs.find((c) => c.id === selectedId) ?? certs[0] ?? null;
  const readiness = cert ? readinessForCert(profile, cert) : null;

  const pick = (id) => setSelectedId(id);

  return (
    <section className="card certs-card">
      <span className="eyebrow">Certifications</span>
      <h2 className="adm-title">Certificates that actually help — cheapest first</h2>
      <p className="adm-sub">
        For <strong>{target.label}</strong>, sorted by cost. Prices are indicative USD list
        prices (Dec 2026) — providers change fees and regional pricing, so confirm on the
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
              Prices checked against provider list prices — confirm before paying. LearningCurve
              earns nothing from these links.
            </p>
          </aside>
        )}
      </div>
    </section>
  );
}
