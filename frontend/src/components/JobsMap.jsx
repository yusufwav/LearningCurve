import { useEffect, useMemo, useState } from "react";
import { getConcept } from "../lib/profile.js";
import { REGIONS, SYNTHETIC_JOBS, fitForJob, inferJobSkills, jobDotPosition, projectGeo, regionForLocation, skillLabel, spreadDots } from "../lib/jobs.js";
import { INDIA_OUTLINE_PATH, INDIA_VIEWBOX, INDIA_ZONE_BBOX, INDIA_ZONE_PATHS } from "../lib/indiaZones.js";
import { API_BASE } from "../lib/apiBase.js";

const API = API_BASE;

// Marks keep a constant screen size: the province group is scaled by z, so
// every user-unit radius is divided by that same z before rendering.
const JOB_RADIUS = (fit) => 12 + fit * 0.04;
const ANCHOR_RADIUS = 18;
const SELECTED_ANCHOR_RADIUS = 22;
const DOT_GAP = 10;

const zoomScaleFor = (id) => {
  const bb = INDIA_ZONE_BBOX[id];
  if (!bb) return 1;
  const bw = Math.max(1, bb.maxX - bb.minX);
  const bh = Math.max(1, bb.maxY - bb.minY);
  return Math.min(5, Math.min(INDIA_VIEWBOX.w / bw, INDIA_VIEWBOX.h / bh) * 0.92);
};

export default function JobsMap({ profile, onPracticeConcept }) {
  const [realJobs, setRealJobs] = useState([]);
  const [loadState, setLoadState] = useState("loading");
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(max-width: 720px)").matches
      : false
  );

  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 720px)");
    if (!query) return undefined;
    const onChange = (event) => setNarrow(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  // On a phone the job card is a dialog: lock the page behind it and let
  // Escape close it.
  useEffect(() => {
    if (!selectedJobId || !narrow) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => {
      if (event.key === "Escape") setSelectedJobId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedJobId, narrow]);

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

  const allJobs = useMemo(() => {
    const base = [...realJobs, ...SYNTHETIC_JOBS].map((job) => ({
      ...job,
      fit: fitForJob(profile, job),
      pos: jobDotPosition(job),
    }));

    // A province can hold thirty jobs in a box a few dots wide, so some
    // positions land almost on top of each other. Spread each province's
    // dots deterministically until every pair clears the largest dot.
    const groups = new Map();
    base.forEach((job, index) => {
      const list = groups.get(job.regionId) ?? [];
      list.push(index);
      groups.set(job.regionId, list);
    });

    for (const [regionId, indexes] of groups) {
      const bb = INDIA_ZONE_BBOX[regionId];
      if (!bb || indexes.length < 2) continue;
      const z = zoomScaleFor(regionId);
      const region = REGIONS.find((r) => r.id === regionId);
      const anchor = region ? projectGeo(region.anchorLonLat[0], region.anchorLonLat[1]) : null;
      const maxRadius = JOB_RADIUS(100) / z;
      const minDist = (JOB_RADIUS(100) * 2 + DOT_GAP) / z;
      const anchorDist = (JOB_RADIUS(100) + SELECTED_ANCHOR_RADIUS + DOT_GAP) / z;
      const margin = maxRadius + 2;
      const bounds = {
        minX: bb.minX + margin,
        maxX: bb.maxX - margin,
        minY: bb.minY + margin,
        maxY: bb.maxY - margin,
      };
      if (bounds.minX >= bounds.maxX || bounds.minY >= bounds.maxY) continue;
      const spread = spreadDots(
        indexes.map((index) => ({ x: base[index].pos.x, y: base[index].pos.y })),
        {
          minDist,
          anchor: anchor ? { x: anchor.x, y: anchor.y, minDist: anchorDist } : null,
          bounds,
        }
      );
      indexes.forEach((index, k) => {
        base[index].pos = { x: spread[k].x, y: spread[k].y };
      });
    }

    return base;
  }, [realJobs, profile]);

  const regionJobs = useMemo(
    () =>
      (selectedId ? allJobs.filter((j) => j.regionId === selectedId) : []).sort(
        (a, b) => b.fit - a.fit
      ),
    [allJobs, selectedId]
  );
  const selectedJob = allJobs.find((j) => j.id === selectedJobId) ?? null;
  const region = REGIONS.find((r) => r.id === selectedId) ?? null;

  // Picking a province never toggles the zoom off; only the button resets it.
  const pickRegion = (id) => {
    setSelectedId(id ?? null);
    setSelectedJobId(null);
  };

  // Zoom-to-fill: scale the selected province so its bounding box fills the
  // map, centred. Smooth ease-out grow (no bounce). null when nothing picked.
  const zoomFor = (id) => {
    const bb = INDIA_ZONE_BBOX[id];
    if (!bb) return null;
    const bw = Math.max(1, bb.maxX - bb.minX);
    const bh = Math.max(1, bb.maxY - bb.minY);
    const scale = Math.min(5, Math.min(INDIA_VIEWBOX.w / bw, INDIA_VIEWBOX.h / bh) * 0.92);
    return {
      scale,
      cx: (bb.minX + bb.maxX) / 2,
      cy: (bb.minY + bb.maxY) / 2,
    };
  };
  const zoomedPoint = (pos) => {
    const z = selectedId ? zoomFor(selectedId) : null;
    if (!z) return pos;
    return {
      x: INDIA_VIEWBOX.w / 2 + (pos.x - z.cx) * z.scale,
      y: INDIA_VIEWBOX.h / 2 + (pos.y - z.cy) * z.scale,
    };
  };

  return (
    <>
      <div className="card jobsmap-head-card">
        <h3 className="fit-title" style={{ marginTop: 8 }}>India job explorer</h3>
        <p className="adm-sub">
          Click a province to zoom in. <strong>Bigger dot = stronger fit</strong> with your skill
          map. Some dots are synthetic, labelled in each panel.
          {loadState === "loading" && " Loading live listings…"}
          {loadState === "error" && " Live listings are unreachable right now, so only labelled demo listings are shown."}
          {loadState === "done" && realJobs.length > 0 && ` Live listings loaded from ${[...new Set(realJobs.map((j) => j.source))].join(" + ")}.`}
        </p>
        <p className="adm-note" style={{ marginTop: 12 }}>
          {region
            ? `Showing ${regionJobs.length} opening${regionJobs.length === 1 ? "" : "s"} in ${region.label}, click the province again (or All India) to zoom back out. `
            : "All of India, up close. Click any province to zoom in. "}
          Fit compares your current mastery with a working level (70) for each entry skill, open
          Academics or Interview to raise the exact skills a job needs. State boundaries: Akshay Shinde
          (GitHub mraxays/india-states.geojson, MIT licence).
        </p>
      </div>

      <div className="jobsmap-wrap">
        <svg className="india-map" viewBox={`0 0 ${INDIA_VIEWBOX.w} ${INDIA_VIEWBOX.h}`} role="img" aria-label={region ? `Map of India zoomed on ${region.label}. ${regionJobs.length} jobs shown.` : "Map of India by province. Click a province to zoom in."}>
          <defs>
            <pattern id="indiaHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="rgba(255,255,255,0.025)" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,0.065)" strokeWidth="1" />
            </pattern>
            <pattern id="indiaHatchOpaque" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="#17181b" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,0.07)" strokeWidth="1" />
            </pattern>
            <pattern id="indiaHatchSel" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="7" height="7" fill="#26272d" />
              <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,0.09)" strokeWidth="1" />
            </pattern>
          </defs>
          {[0.18, 0.38, 0.58, 0.78].map((f) => (
            <line key={`v${f}`} x1={f * INDIA_VIEWBOX.w} y1="0" x2={f * INDIA_VIEWBOX.w} y2={INDIA_VIEWBOX.h} className="graticule" />
          ))}
          {[0.22, 0.47, 0.71, 0.94].map((f) => (
            <line key={`h${f}`} x1="0" y1={f * INDIA_VIEWBOX.h} x2={INDIA_VIEWBOX.w} y2={f * INDIA_VIEWBOX.h} className="graticule" />
          ))}
          <path
            d={INDIA_OUTLINE_PATH}
            fill="url(#indiaHatch)"
            fillRule="evenodd"
            className="india-hatch-base"
            style={{ opacity: selectedId ? 0 : 1 }}
          />
          {REGIONS.filter((r) => r.id !== "remote").map((r) => {
            const a = projectGeo(r.anchorLonLat[0], r.anchorLonLat[1]);
            const isSel = r.id === selectedId;
            const faded = Boolean(selectedId && !isSel);
            const z = isSel ? zoomFor(r.id) : null;
            return (
              <g
                key={r.id}
                className="province-group"
                style={{
                  opacity: faded ? 0 : 1,
                  pointerEvents: faded ? "none" : undefined,
                  transformOrigin: z ? `${z.cx}px ${z.cy}px` : undefined,
                  transform: z
                    ? `translate(${INDIA_VIEWBOX.w / 2 - z.cx}px, ${INDIA_VIEWBOX.h / 2 - z.cy}px) scale(${z.scale})`
                    : undefined,
                }}
                onMouseEnter={() => setHoverId(r.id)}
                onMouseLeave={() => setHoverId(null)}
              >
                <path
                  d={INDIA_ZONE_PATHS[r.id]}
                  fill={isSel ? "url(#indiaHatchSel)" : "url(#indiaHatchOpaque)"}
                  fillRule="evenodd"
                  className={isSel ? "zone-path selected" : "zone-path"}
                  onClick={() => pickRegion(r.id)}
                />
                <circle
                  cx={a.x}
                  cy={a.y}
                  r={isSel ? SELECTED_ANCHOR_RADIUS / (z?.scale ?? 1) : ANCHOR_RADIUS}
                  className={isSel ? "anchor-dot selected" : "anchor-dot"}
                  onClick={() => pickRegion(r.id)}
                />
                {isSel &&
                  regionJobs.map((job) => (
                    <circle
                      key={job.id}
                      cx={job.pos.x}
                      cy={job.pos.y}
                      r={JOB_RADIUS(job.fit) / (z?.scale ?? 1)}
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
              </g>
            );
          })}
          <path
            d={INDIA_OUTLINE_PATH}
            className="india-outline"
            fillRule="evenodd"
            style={{ opacity: selectedId ? 0 : 1 }}
          />
        </svg>

        {selectedId && (
          <button type="button" className="province-pill all-india-btn" onClick={() => pickRegion(null)}>
            All India
          </button>
        )}
        {REGIONS.filter(
          (r) => r.id !== "remote" && (r.id === hoverId || r.id === selectedId)
        ).map((r) => {
          const lp = projectGeo(r.labelLonLat[0], r.labelLonLat[1]);
          const isSel = r.id === selectedId;
          return (
            <span
              key={r.id}
              className={isSel ? "province-pill selected" : "province-pill"}
              style={
                isSel
                  ? undefined
                  : { left: `${(lp.x / INDIA_VIEWBOX.w) * 100}%`, top: `${(lp.y / INDIA_VIEWBOX.h) * 100}%` }
              }
              aria-hidden="true"
            >
              {r.label}
            </span>
          );
        })}

        {selectedJob && narrow && (
          <button
            type="button"
            className="job-panel-backdrop"
            aria-label="Close job details"
            onClick={() => setSelectedJobId(null)}
          />
        )}

        {selectedJob && (
          <aside
            className="job-panel"
            style={narrow ? undefined : (() => {
              const zp = zoomedPoint(selectedJob.pos);
              return {
                left: `${(zp.x / INDIA_VIEWBOX.w) * 100}%`,
                top: `${(zp.y / INDIA_VIEWBOX.h) * 100}%`,
                transform: `${
                  zp.x > INDIA_VIEWBOX.w * 0.62
                    ? "translate(calc(-100% - 14px), "
                    : "translate(14px, "
                }${
                  zp.y < INDIA_VIEWBOX.h * 0.16
                    ? "-6%"
                    : zp.y > INDIA_VIEWBOX.h * 0.84
                      ? "-94%"
                      : "-50%"
                })`,
              };
            })()}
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
            {onPracticeConcept &&
              (() => {
                const skills = selectedJob.skills ?? [];
                if (!skills.length) return null;
                const weakest = skills.reduce((a, b) =>
                  getConcept(profile, a).mastery <= getConcept(profile, b).mastery ? a : b
                );
                return (
                  <div className="quiz-nav" style={{ marginTop: 12 }}>
                    <span className="adm-note">Closest gap to close:</span>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: "7px 14px", fontSize: "10pt" }}
                      onClick={() => onPracticeConcept(weakest)}
                    >
                      Practise {skillLabel(weakest)} →
                    </button>
                  </div>
                );
              })()}
            <p className="job-source">
              {selectedJob.synthetic
                ? "Source: Synthetic demo listing · invented for this prototype, not a real opening"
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

    </>
  );
}
