import { useEffect, useMemo, useState } from "react";
import { getConcept } from "../lib/profile.js";
import { REGIONS, SYNTHETIC_JOBS, fitForJob, inferJobSkills, jobDotPosition, regionForLocation, skillLabel } from "../lib/jobs.js";

const API = "http://localhost:8000";

// Stylised India silhouette traced to real coastline proportions
// (simplified points, demo map — not survey-accurate).
const SILHOUETTE =
  "250,60 300,35 345,70 330,110 400,120 455,140 520,155 590,175 660,205 720,235 745,285 800,270 890,300 915,345 880,395 845,380 815,430 785,468 718,462 692,508 665,545 620,600 590,665 545,725 505,790 465,860 440,985 425,1000 390,900 365,800 350,700 330,620 300,545 285,500 240,470 200,455 185,505 150,472 135,420 170,390 205,362 230,302 255,235 270,172 240,122 235,85";

// Zone tiles sharing borders (clipped to the silhouette).
const ZONE_POINTS = {
  kashmir: "120,20 760,20 760,255 720,235 660,205 590,175 520,155 455,140 400,120 330,110 345,70 300,35 250,60 235,85 240,122 270,172 255,235 230,302 200,335 150,335",
  north: "150,335 230,302 255,235 270,172 322,182 382,242 432,302 472,362 432,432 300,442 200,402",
  gangetic: "322,182 400,120 455,140 520,155 590,175 660,205 720,235 748,288 702,362 622,382 522,372 472,362 432,302 382,242",
  ne: "660,205 720,235 748,288 800,270 890,300 915,345 880,395 845,380 815,430 790,470 730,455 705,362 622,382",
  west: "200,402 300,442 432,432 462,522 422,602 300,592 228,522 185,505 150,472 135,420 170,390 205,362 230,302",
  central: "432,432 522,372 622,382 702,362 705,500 665,548 600,562 520,567 462,522",
  east: "622,382 702,362 730,455 705,500 665,545 622,605 572,602 558,522 600,442",
  deccan: "300,592 422,602 462,522 520,567 548,662 472,702 358,692 298,642",
  "south-central": "520,567 558,522 572,602 562,722 498,792 442,762 472,702 548,662",
  south: "358,692 472,702 442,762 498,792 465,862 440,985 425,1000 390,900 365,800 350,700 298,642",
};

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
        <svg className="india-map" viewBox="0 0 1000 1050" role="img" aria-label={`Stylised map of India. Selected region: ${region.label}. ${regionJobs.length} jobs shown.`}>
          <defs>
            <clipPath id="indiaClip">
              <polygon points={SILHOUETTE} />
            </clipPath>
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
          {[180, 380, 580, 780].map((x) => (
            <line key={`v${x}`} x1={x} y1="0" x2={x} y2="1050" className="graticule" />
          ))}
          {[220, 460, 700, 940].map((y) => (
            <line key={`h${y}`} x1="0" y1={y} x2="1000" y2={y} className="graticule" />
          ))}
          <polygon points={SILHOUETTE} fill="url(#indiaHatch)" clipPath="url(#indiaClip)" />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => (
            <polygon
              key={r.id}
              points={ZONE_POINTS[r.id]}
              clipPath="url(#indiaClip)"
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
          <polygon points={SILHOUETTE} className="india-outline" />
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
          style={{ left: `${region.anchor.x / 10}%`, top: `${(region.anchor.y / 1050) * 100}%` }}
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
              left: `${selectedJob.pos.x / 10}%`,
              top: `${selectedJob.pos.y / 10.5}%`,
              transform: selectedJob.pos.x > 620 ? "translate(calc(-100% - 14px), -50%)" : "translate(14px, -50%)",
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
        Academics or Interview to raise the exact skills a job needs. Map is stylised, not to scale.
      </p>
    </div>
  );
}
