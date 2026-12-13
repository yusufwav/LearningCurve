import { CONCEPTS } from "../lib/data.js";
import { CONCEPT_RESOURCES } from "../lib/daily.js";

// "Learn interactively elsewhere", curated external practice per concept.
// This card lives on the Resources tab (moved from Academics).
export default function ResourcesView() {
  return (
    <section className="card resources-card" aria-label="Learn interactively elsewhere">
      <span className="eyebrow">Learn interactively elsewhere</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Practice sites worth your time</h3>
      <p className="adm-sub">
        Interactive courses and problem sets per topic. They open in a new tab.
      </p>
      <div className="resource-groups">
      {CONCEPTS.map((c) => (
        <div key={c.id} className="resource-group">
          <h4 className="resource-group-title">{c.label}</h4>
          <div className="doc-list">
            {(CONCEPT_RESOURCES[c.id] ?? []).map((r) => (
              <div className="doc-row" key={r.url}>
                <span>
                  <a href={r.url} target="_blank" rel="noreferrer" className="resource-link">
                    {r.name} ↗
                  </a>
                  <span className="claim-terms">
                    {r.blurb} · {r.free ? "Free" : "Free tier / paid"}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
      </div>
    </section>
  );
}
