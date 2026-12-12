import { useEffect, useMemo, useState } from "react";
import { getConcept } from "../lib/profile.js";
import { REGIONS, SYNTHETIC_JOBS, fitForJob, inferJobSkills, jobDotPosition, regionForLocation, skillLabel } from "../lib/jobs.js";

const API = "http://localhost:8000";

// Stylised India silhouette (simplified polygon, demo map — not to scale).
const SILHOUETTE =
  "330,70 400,52 435,95 475,78 525,118 605,138 685,168 765,208 835,248 868,296 818,328 848,362 782,412 702,432 645,468 602,558 562,648 502,758 458,862 432,938 382,802 332,702 302,602 272,522 242,472 202,432 232,382 182,352 212,302 262,232 302,152";

// Zone tiles (clipped to the silhouette). Rough state-group borders.
const ZONE_POINTS = {
  kashmir: "200,20 720,20 720,190 525,120 435,95 302,152 240,250",
  north: "240,250 435,95 525,120 565,255 480,335 325,325 255,285",
  gangetic: "525,120 685,168 765,208 705,335 480,335 565,255",
  ne: "685,168 920,190 930,350 702,432 705,335 765,208",
  west: "175,295 325,325 480,335 475,475 300,525 205,435 195,350",
  central: "480,335 705,335 702,432 645,525 520,505 475,475",
  east: "705,335 702,432 645,468 605,560 540,545 520,505 645,525",
  deccan: "300,525 475,475 520,505 545,625 350,625 295,600",
  "south-central": "520,505 540,545 605,560 565,720 495,705 545,625",
  south: "350,625 495,705 565,720 505,765 458,862 432,938 382,802 332,702 295,600",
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
        <svg className="india-map" viewBox="0 0 1000 1000" role="img" aria-label={`Stylised map of India. Selected region: ${region.label}. ${regionJobs.length} jobs shown.`}>
          <defs>
            <clipPath id="indiaClip">
              <polygon points={SILHOUETTE} />
            </clipPath>
          </defs>
          <polygon points={SILHOUETTE} className="india-silhouette" clipPath="url(#indiaClip)" />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => (
            <polygon
              key={r.id}
              points={ZONE_POINTS[r.id]}
              clipPath="url(#indiaClip)"
              className={r.id === regionId ? "zone-path selected" : "zone-path"}
              onClick={() => pickRegion(r.id)}
            />
          ))}
          <polygon points={SILHOUETTE} className="india-outline" />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => (
            <g key={`${r.id}-label`} className="zone-anchor" onClick={() => pickRegion(r.id)}>
              <circle cx={r.anchor.x} cy={r.anchor.y} r="4" className={r.id === regionId ? "anchor-dot selected" : "anchor-dot"} />
            </g>
          ))}
          {regionJobs.map((job) => (
            <circle
              key={job.id}
              cx={job.pos.x}
              cy={job.pos.y}
              r={4.5 + job.fit * 0.09}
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

        {selectedJob && (
          <aside
            className="job-panel"
            style={{
              left: `${selectedJob.pos.x / 10}%`,
              top: `${selectedJob.pos.y / 10}%`,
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
