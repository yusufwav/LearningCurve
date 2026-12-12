import { useEffect, useMemo, useState } from "react";
import { getConcept } from "../lib/profile.js";
import { REGIONS, SYNTHETIC_JOBS, fitForJob, inferJobSkills, jobDotPosition, regionForLocation, skillLabel } from "../lib/jobs.js";
import { INDIA_OUTLINE_PATH, INDIA_VIEWBOX, INDIA_ZONE_PATHS } from "../lib/indiaZones.js";

const API = "http://localhost:8000";

export default function JobsMap({ profile }) {
  const [realJobs, setRealJobs] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [regionId, setRegionId] = useState("north");
  const [selectedJobId, setSelectedJobId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/jobs`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        const normalized = (data.jobs ?? []).map((j) => ({
          ...j,
          regionId: regionForLocation(j.location),
          skills: inferJobSkills(j),
          entails: j.excerpt || "Open the listing on the source site for the full description.",
        }));
        setRealJobs(normalized);
        setLoadState("done");
      })
      .catch(() => {
        if (!cancelled) setLoadState("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allJobs = useMemo(
    () =>
      [...realJobs, ...SYNTHETIC_JOBS].map((job) => ({
        ...job,
        fit: fitForJob(profile, job),
        pos: jobDotPosition(job),
      })),
    [realJobs, profile]
  );

  const regionJobs = useMemo(
    () => allJobs.filter((j) => j.regionId === regionId).sort((a, b) => b.fit - a.fit),
    [allJobs, regionId]
  );
  const selectedJob = allJobs.find((j) => j.id === selectedJobId) ?? null;
  const region = REGIONS.find((r) => r.id === regionId) ?? REGIONS[1];

  const pickRegion = (id) => {
    setRegionId(id);
    setSelectedJobId(null);
  };

  return (
    <div className="jobsmap">
      <span className="eyebrow">Job explorer</span>
      <h3 className="fit-title" style={{ marginTop: 8 }}>Jobs near you, on the map</h3>
      <p className="adm-sub">
        Pick a region of India to see openings there. <strong>Bigger dot = stronger fit</strong>{" "}
        with your current skill map. Dashed-ring dots are synthetic demo listings — always
        labelled, always in the fine print next to the source.
        {loadState === "loading" && " Loading live listings…"}
        {loadState === "error" && " Live listings are unreachable right now, so only labelled demo listings are shown."}
        {loadState === "done" && realJobs.length > 0 && ` Live listings loaded from ${[...new Set(realJobs.map((j) => j.source))].join(" + ")}.`}
      </p>

      <div className="jobsmap-wrap">
        <svg className="india-map" viewBox={`0 0 ${INDIA_VIEWBOX.w} ${INDIA_VIEWBOX.h}`} role="img" aria-label={`Map of India by region. Selected region: ${region.label}. ${regionJobs.length} jobs shown.`}>
          <defs>
            <pattern id="indiaHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="rgba(255,255,255,0.025)" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,0.065)" strokeWidth="1" />
            </pattern>
            <radialGradient id="zoneGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.20)" />
              <stop offset="55%" stopColor="rgba(232,181,77,0.10)" />
              <stop offset="100%" stopColor="rgba(232,181,77,0)" />
            </radialGradient>
          </defs>
          {[0.18, 0.38, 0.58, 0.78].map((f) => (
            <line key={`v${f}`} x1={f * INDIA_VIEWBOX.w} y1="0" x2={f * INDIA_VIEWBOX.w} y2={INDIA_VIEWBOX.h} className="graticule" />
          ))}
          {[0.22, 0.47, 0.71, 0.94].map((f) => (
            <line key={`h${f}`} x1="0" y1={f * INDIA_VIEWBOX.h} x2={INDIA_VIEWBOX.w} y2={f * INDIA_VIEWBOX.h} className="graticule" />
          ))}
          <path d={INDIA_OUTLINE_PATH} fill="url(#indiaHatch)" fillRule="evenodd" />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => (
            <path
              key={r.id}
              d={INDIA_ZONE_PATHS[r.id]}
              fillRule="evenodd"
              className={r.id === regionId ? "zone-path selected" : "zone-path"}
              onClick={() => pickRegion(r.id)}
            />
          ))}
          {regionId !== "remote" && (
            <g className="zone-halo" pointerEvents="none">
              <circle cx={region.anchor.x} cy={region.anchor.y} r="150" fill="url(#zoneGlow)" />
              <circle cx={region.anchor.x} cy={region.anchor.y} r="58" className="halo-ring" />
              <circle cx={region.anchor.x} cy={region.anchor.y} r="112" className="halo-ring" />
            </g>
          )}
          <path d={INDIA_OUTLINE_PATH} className="india-outline" fillRule="evenodd" />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => (
            <g key={`${r.id}-label`} className="zone-anchor" onClick={() => pickRegion(r.id)}>
              <circle cx={r.anchor.x} cy={r.anchor.y} r={r.id === regionId ? 4.5 : 2.6} className={r.id === regionId ? "anchor-dot selected" : "anchor-dot"} />
            </g>
          ))}
          {regionJobs.map((job) => (
            <circle
              key={job.id}
              cx={job.pos.x}
              cy={job.pos.y}
              r={5 + job.fit * 0.1}
              className={[
                "job-dot",
                job.synthetic ? "synthetic" : "",
                job.id === selectedJobId ? "selected" : "",
              ].join(" ").trim()}
              onClick={() => setSelectedJobId(job.id)}
            >
              <title>{`${job.title} · fit ${job.fit}%`}</title>
            </circle>
          ))}
        </svg>

        {!selectedJob && (
        <div
          className={region.anchor.x > 620 ? "zone-pill flip" : "zone-pill"}
          style={{ left: `${(region.anchor.x / INDIA_VIEWBOX.w) * 100}%`, top: `${(region.anchor.y / INDIA_VIEWBOX.h) * 100}%` }}
          aria-hidden="true"
        >
          <strong>{region.label}</strong>
          <span>{regionJobs.length} opening{regionJobs.length === 1 ? "" : "s"} · tap a dot</span>
        </div>
        )}

        {selectedJob && (
          <aside
            className="job-panel"
            style={{
              left: `${(selectedJob.pos.x / INDIA_VIEWBOX.w) * 100}%`,
              top: `${(selectedJob.pos.y / INDIA_VIEWBOX.h) * 100}%`,
              transform: selectedJob.pos.x > INDIA_VIEWBOX.w * 0.62 ? "translate(calc(-100% - 14px), -50%)" : "translate(14px, -50%)",
            }}
            aria-live="polite"
          >
            <button type="button" className="job-panel-close" onClick={() => setSelectedJobId(null)} aria-label="Close job details">
              ×
            </button>
            <h4 className="job-panel-title">{selectedJob.title}</h4>
            <p className="job-panel-meta">
              {selectedJob.company} · {selectedJob.location}
            </p>
            <p className="job-fit">
              Your fit: <strong>{selectedJob.fit}%</strong>
            </p>
            <p className="job-panel-entails">{selectedJob.entails}</p>
            <p className="job-skills-head">Skills for entry (your level)</p>
            <div className="job-skills">
              {(selectedJob.skills ?? []).map((id) => (
                <span key={id} className="job-skill-chip">
                  {skillLabel(id)} · {getConcept(profile, id).mastery}
                </span>
              ))}
            </div>
            <p className="job-source">
              {selectedJob.synthetic
                ? "Source: Synthetic demo listing · invented for this prototype — not a real opening"
                : `Source: ${selectedJob.source} · live listing`}
            </p>
            {!selectedJob.synthetic && selectedJob.url && (
              <a className="btn-primary job-apply" href={selectedJob.url} target="_blank" rel="noreferrer">
                View on {selectedJob.source} ↗
              </a>
            )}
          </aside>
        )}
      </div>

      <div className="jobsmap-chips" role="group" aria-label="Choose a region">
        {REGIONS.map((r) => (
          <button
            key={r.id}
            type="button"
            className={r.id === regionId ? "pill-btn active" : "pill-btn"}
            aria-pressed={r.id === regionId}
            onClick={() => pickRegion(r.id)}
          >
            {r.label}
          </button>
        ))}
      </div>
      <p className="adm-note" style={{ marginTop: 10 }}>
        Showing {regionJobs.length} opening{regionJobs.length === 1 ? "" : "s"} in {region.label}.
        Fit compares your current mastery with a working level (70) for each entry skill — open
        Academics or Interview to raise the exact skills a job needs. State boundaries: Akshay Shinde
        (GitHub mraxays/india-states.geojson, MIT licence), simplified for display.
      </p>
    </div>
  );
}
