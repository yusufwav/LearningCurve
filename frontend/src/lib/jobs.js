// Jobs explorer logic (pure): regions, fit scoring, location mapping,
// dot placement, and the labelled synthetic demo listings.
import { CONCEPT_MAP } from "./data.js";
import { getConcept } from "./profile.js";
import { INDIA_BOUNDS, INDIA_VIEWBOX, INDIA_ZONE_PATHS } from "./indiaZones.js";

/** Project lon/lat into the indiaZones.js SVG coordinate space. */
export function projectGeo(lon, lat) {
  const { minLon, minLat, maxLon, maxLat } = INDIA_BOUNDS;
  return {
    x: ((lon - minLon) / (maxLon - minLon)) * INDIA_VIEWBOX.w,
    y: ((maxLat - lat) / (maxLat - minLat)) * INDIA_VIEWBOX.h,
  };
}

// anchor = hub city for job dots; label = province-centre point for the name pill.
export const REGIONS = [
  { id: "kashmir", label: "J&K · Himachal", anchorLonLat: [74.80, 34.08], labelLonLat: [76.5, 33.2] },
  { id: "north", label: "Delhi NCR · Haryana · Punjab", anchorLonLat: [77.21, 28.61], labelLonLat: [76.9, 29.6] },
  { id: "gangetic", label: "Uttar Pradesh · Bihar", anchorLonLat: [80.95, 26.85], labelLonLat: [81.8, 26.4] },
  { id: "west", label: "Rajasthan · Gujarat", anchorLonLat: [72.58, 23.03], labelLonLat: [73.4, 24.6] },
  { id: "central", label: "Madhya Pradesh · Chhattisgarh", anchorLonLat: [75.86, 22.72], labelLonLat: [79.6, 22.7] },
  { id: "east", label: "West Bengal · Odisha · Jharkhand", anchorLonLat: [88.36, 22.57], labelLonLat: [86.8, 22.7] },
  { id: "ne", label: "North-East", anchorLonLat: [91.74, 26.14], labelLonLat: [92.6, 26.1] },
  { id: "deccan", label: "Maharashtra · Goa", anchorLonLat: [73.86, 18.52], labelLonLat: [75.6, 19.6] },
  { id: "south-central", label: "Telangana · Andhra Pradesh", anchorLonLat: [78.49, 17.39], labelLonLat: [79.6, 16.7] },
  { id: "south", label: "Karnataka · Tamil Nadu · Kerala", anchorLonLat: [77.59, 12.97], labelLonLat: [77.6, 13.9] },
  { id: "remote", label: "Remote · India-wide", anchorLonLat: [79.0, 21.5], labelLonLat: [79.0, 21.5] },
];

const REGION_OF = new Map();
function claim(regionId, keywords) {
  for (const k of keywords) REGION_OF.set(k, regionId);
}
claim("north", ["delhi", "gurgaon", "gurugram", "noida", "haryana", "punjab", "chandigarh", "faridabad", "ghaziabad", "new delhi"]);
claim("kashmir", ["srinagar", "jammu", "kashmir", "himachal", "shimla", "uttarakhand", "dehradun", "ladakh"]);
claim("gangetic", ["lucknow", "uttar pradesh", "kanpur", "prayagraj", "varanasi", "patna", "bihar", "gorakhpur", "agra", "meerut"]);
claim("west", ["jaipur", "rajasthan", "ahmedabad", "gujarat", "surat", "vadodara", "gandhinagar", "udaipur", "jodhpur"]);
claim("central", ["indore", "bhopal", "madhya pradesh", "raipur", "chhattisgarh", "jabalpur", "gwalior"]);
claim("east", ["kolkata", "west bengal", "bhubaneswar", "odisha", "ranchi", "jharkhand", "siliguri", "howrah", "durgapur"]);
claim("ne", ["guwahati", "assam", "north east", "northeast", "shillong", "imphal", "agartala", "kohima", "arunachal", "manipur", "meghalaya", "mizoram", "nagaland", "tripura"]);
claim("deccan", ["pune", "mumbai", "maharashtra", "nagpur", "nashik", "goa", "thane", "aurangabad"]);
claim("south-central", ["hyderabad", "telangana", "vijayawada", "visakhapatnam", "andhra", "amaravati", "guntur", "warangal"]);
claim("south", ["bengaluru", "bangalore", "karnataka", "chennai", "tamil nadu", "coimbatore", "kochi", "kerala", "thiruvananthapuram", "madurai", "mysuru", "mangalore", "hubli"]);

/** Map a free-text listing location to a map region ("remote" fallback). */
export function regionForLocation(text) {
  const t = String(text ?? "").toLowerCase();
  for (const [keyword, regionId] of REGION_OF) {
    if (t.includes(keyword)) return regionId;
  }
  return "remote";
}

const SKILL_KEYWORDS = [
  ["python", "python"],
  ["data analyst", "sql"], ["sql", "sql"], ["data science", "ml-basics"],
  ["machine learning", "ml-basics"], ["ml ", "ml-basics"],
  ["react", "web-react"], ["frontend", "web-react"], ["front-end", "web-react"], ["web developer", "web-react"],
  ["backend", "backend-apis"], ["api", "backend-apis"], ["node", "backend-apis"],
  ["database", "dbms"], ["dbms", "dbms"],
  ["operating system", "os"],
  ["algorithm", "dsa"], ["data structure", "dsa"], ["software engineer", "dsa"],
  ["support", "communication"], ["communication", "communication"],
  ["aptitude", "aptitude"],
];

/** Infer entry-skill concepts for a real listing from its text. */
export function inferJobSkills(job) {
  const text = `${job?.title ?? ""} ${(job?.tags ?? []).join(" ")} ${job?.excerpt ?? ""}`.toLowerCase();
  const found = [];
  for (const [keyword, conceptId] of SKILL_KEYWORDS) {
    if (text.includes(keyword) && !found.includes(conceptId)) found.push(conceptId);
  }
  return found.length ? found.slice(0, 4) : ["python"];
}

/**
 * Fit score 0-100: how close current mastery is to a working level (70)
 * across the job's entry skills. Transparent by design, the UI shows the
 * per-skill levels behind it.
 */
export function fitForJob(profile, job) {
  const skills = job?.skills?.length ? job.skills : inferJobSkills(job);
  if (!skills.length) return 0;
  const total = skills.reduce((s, id) => s + Math.min(getConcept(profile, id).mastery / 70, 1), 0);
  return Math.round((total / skills.length) * 100);
}

/** Deterministic dot position near the region hub (stable per job id). Synthetic jobs carry their own x/y. */
export function jobDotPosition(job) {
  if (job?.x != null && job?.y != null) return { x: job.x, y: job.y };
  const region = REGIONS.find((r) => r.id === job?.regionId) ?? REGIONS[REGIONS.length - 1];
  const anchor = projectGeo(region.anchorLonLat[0], region.anchorLonLat[1]);
  const id = String(job?.id ?? "");
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < id.length; i++) {
    h1 = (h1 * 31 + id.charCodeAt(i)) >>> 0;
    h2 = (h2 * 17 + id.charCodeAt(i) * (i + 3)) >>> 0;
  }
  const spread = job.regionId === "remote" ? 2.2 : 1;
  return {
    x: Math.min(960, Math.max(60, anchor.x + ((h1 % 200) - 100) * 0.5 * spread)),
    y: Math.min(890, Math.max(30, anchor.y + ((h2 % 160) - 80) * 0.45 * spread)),
  };
}

/**
 * Push overlapping dot positions apart until every pair is at least
 * `minDist` apart, staying inside `bounds`. Deterministic (input order and
 * index-based tie-breaks only), so a region looks the same on every render.
 */
export function spreadDots(points, { minDist, anchor = null, bounds, iterations = 260 }) {
  const pts = points.map((p) => ({ ...p }));
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  for (let it = 0; it < iterations; it += 1) {
    let moved = false;
    for (let i = 0; i < pts.length; i += 1) {
      for (let j = i + 1; j < pts.length; j += 1) {
        const a = pts[i];
        const b = pts[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= minDist) continue;
        if (d < 0.001) {
          dx = ((i * 37) % 7) - 3;
          dy = ((j * 53) % 7) - 3;
          d = Math.hypot(dx, dy) || 1;
        }
        const push = (minDist - d) / 2 + 0.05;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    if (anchor) {
      for (const p of pts) {
        let dx = p.x - anchor.x;
        let dy = p.y - anchor.y;
        let d = Math.hypot(dx, dy);
        if (d >= anchor.minDist) continue;
        if (d < 0.001) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const push = anchor.minDist - d;
        p.x += (dx / d) * push;
        p.y += (dy / d) * push;
        moved = true;
      }
    }
    for (const p of pts) {
      p.x = clamp(p.x, bounds.minX, bounds.maxX);
      p.y = clamp(p.y, bounds.minY, bounds.maxY);
    }
    if (!moved) break;
  }
  return pts;
}

export const skillLabel = (conceptId) => CONCEPT_MAP[conceptId]?.label ?? conceptId;

// ---------------------------------------------------------------------------
// Synthetic demo listings. Fictional companies/roles placed at real major
// population hubs, generated deterministically (seeded), 16-28 per province.
// Always shown with the synthetic label in the UI (same fine-print spot as
// the real-listing source) so the map looks alive without ever pretending
// these openings exist.
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Major population hubs per province: [city, lon, lat]
const HUBS = {
  kashmir: [["Srinagar", 74.80, 34.08], ["Jammu", 74.87, 32.73], ["Shimla", 77.17, 31.10], ["Dehradun", 78.03, 30.32]],
  north: [["Delhi", 77.21, 28.61], ["Gurugram", 77.02, 28.46], ["Noida", 77.32, 28.57], ["Chandigarh", 76.77, 30.73], ["Ludhiana", 75.86, 30.90], ["Amritsar", 74.87, 31.63]],
  gangetic: [["Lucknow", 80.95, 26.85], ["Kanpur", 80.35, 26.47], ["Patna", 85.14, 25.61], ["Varanasi", 82.99, 25.32], ["Prayagraj", 81.85, 25.44], ["Gorakhpur", 80.37, 26.76]],
  west: [["Ahmedabad", 72.58, 23.03], ["Surat", 72.83, 21.17], ["Jaipur", 75.79, 26.91], ["Vadodara", 73.19, 22.31], ["Rajkot", 70.80, 22.30], ["Udaipur", 73.71, 24.58]],
  central: [["Indore", 75.86, 22.72], ["Bhopal", 77.41, 23.26], ["Raipur", 81.63, 21.25], ["Jabalpur", 79.99, 23.16], ["Gwalior", 78.18, 26.22]],
  east: [["Kolkata", 88.36, 22.57], ["Bhubaneswar", 85.82, 20.30], ["Ranchi", 85.32, 23.34], ["Jamshedpur", 86.18, 22.80], ["Siliguri", 88.43, 26.71], ["Howrah", 88.31, 22.59]],
  ne: [["Guwahati", 91.74, 26.14], ["Shillong", 91.89, 25.58], ["Imphal", 93.94, 24.82], ["Agartala", 91.28, 23.84], ["Kohima", 94.11, 25.67], ["Dibrugarh", 95.00, 27.47]],
  deccan: [["Mumbai", 72.88, 19.08], ["Pune", 73.86, 18.52], ["Nagpur", 79.09, 21.15], ["Nashik", 73.79, 19.99], ["Thane", 72.98, 19.22], ["Panaji (Goa)", 73.83, 15.49]],
  "south-central": [["Hyderabad", 78.49, 17.39], ["Vijayawada", 80.65, 16.51], ["Visakhapatnam", 83.30, 17.69], ["Warangal", 79.59, 18.00], ["Guntur", 80.44, 16.30]],
  south: [["Bengaluru", 77.59, 12.97], ["Chennai", 80.27, 13.08], ["Coimbatore", 76.96, 11.02], ["Kochi", 76.27, 9.93], ["Thiruvananthapuram", 76.94, 8.52], ["Mysuru", 76.64, 12.30], ["Madurai", 78.12, 9.93]],
  remote: [["Remote (home anywhere in India)", 79.0, 21.5]],
};

const COMPANIES = [
  "Nimbus Systems", "Cloudadda Labs", "PixelSutra", "FinKuber", "DataMitti", "Lakehouse Labs",
  "ServeDesk", "InsightKart", "TechSetu Labs", "NivaCloud", "PaisaPool Fintech", "SehatServe",
  "KisanKart Agro", "VidyaPath EdTech", "YatraBook", "MediServe Systems", "AgriSense", "RoadRun Logistics",
  "SkillBazaar", "SurakshaShield", "BharatSoft", "TextileHub Retail",
];

const ROLES = [
  { title: "Junior Software Engineer", skills: ["python", "dsa", "sql"], entails: "Build and fix features in a Python services team at {company}. You will pair with seniors, write tests, and ship small changes every week." },
  { title: "Software Development Intern", skills: ["dsa", "python", "aptitude"], entails: "Solve service problems with clean code at {company}, take part in code reviews, and own a small feature end-to-end." },
  { title: "Data Analyst Intern", skills: ["sql", "python", "communication"], entails: "Clean operational data, build weekly dashboards, and explain the numbers to the team in simple words at {company}." },
  { title: "Junior Data Analyst", skills: ["sql", "aptitude", "python"], entails: "Track business metrics, write SQL pulls for decision-makers, and flag anomalies early at {company}." },
  { title: "Backend Developer (Fresher)", skills: ["backend-apis", "dbms", "python"], entails: "Design REST APIs for a product at {company}, learn database indexing, and review pull requests with mentors." },
  { title: "React Developer", skills: ["web-react", "backend-apis", "communication"], entails: "Build responsive screens for a SaaS dashboard at {company} and connect them to REST APIs." },
  { title: "Frontend Developer", skills: ["web-react", "python"], entails: "Turn designs into accessible web pages at {company} and keep page speed healthy on slow networks." },
  { title: "Full-Stack Developer (Fresher)", skills: ["web-react", "backend-apis", "dbms"], entails: "Own small features across database, API and screen for clients of {company}." },
  { title: "ML Engineering Intern", skills: ["ml-basics", "python", "sql"], entails: "Train small prediction models on tabular data at {company} and present accuracy results to the client team." },
  { title: "Data Engineer Trainee", skills: ["sql", "dbms", "python"], entails: "Build ETL pipelines that move data from apps into a warehouse at {company}, with checks at every step." },
  { title: "IT Support Engineer", skills: ["communication", "os", "aptitude"], entails: "Support staff with laptops, accounts and printers at {company}; document every fix in a knowledge base." },
  { title: "QA + Support Engineer", skills: ["communication", "aptitude", "python"], entails: "Reproduce customer issues, log crisp bug reports, and help users over calls and chat for {company}." },
  { title: "Trainee Software Engineer", skills: ["python", "dsa", "communication"], entails: "Join a services team at {company} delivering client portals; heavy mentoring, clear written communication judged kindly but clearly." },
  { title: "Python Developer (Entry Level)", skills: ["python", "backend-apis", "sql"], entails: "Automate reports and maintain Python services for clients of {company}." },
  { title: "Product Analyst", skills: ["sql", "aptitude", "communication"], entails: "Analyse funnel drops at {company}, write SQL pulls for PMs, and present findings every Friday." },
  { title: "Support-and-Success Associate", skills: ["communication", "sql"], entails: "Onboard local customers onto the {company} platform and turn their feedback into tracked tickets." },
  { title: "Web Developer", skills: ["web-react", "communication"], entails: "Build fast, accessible pages for {company} clients; design sense matters as much as code." },
  { title: "EdTech Content Engineer", skills: ["communication", "web-react", "aptitude"], entails: "Build quiz experiences for students at {company} and analyse which questions actually help them learn." },
];

// Parse a zone path into rings and ray-cast test points (keeps dots on land).
const ZONE_RINGS = Object.fromEntries(
  Object.entries(INDIA_ZONE_PATHS).map(([id, d]) => {
    const rings = [];
    let current = null;
    for (const m of d.matchAll(/([ML])(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)) {
      if (m[1] === "M") {
        current = [];
        rings.push(current);
      }
      if (current) current.push([Number(m[2]), Number(m[3])]);
    }
    return [id, rings];
  })
);
function pointInZone(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function generateSyntheticJobs() {
  const jobs = [];
  for (const region of REGIONS) {
    const rng = mulberry32(hashString(`synthetic:${region.id}`));
    const hubs = HUBS[region.id] ?? HUBS.remote;
    const count = region.id === "remote" ? 14 : 16 + Math.floor(rng() * 13); // 16-28 per province
    for (let i = 0; i < count; i++) {
      const [city, lon, lat] = hubs[Math.floor(rng() * hubs.length)];
      const role = ROLES[Math.floor(rng() * ROLES.length)];
      const company = COMPANIES[Math.floor(rng() * COMPANIES.length)];
      const p = projectGeo(lon, lat);
      const rings = ZONE_RINGS[region.id];
      let px = p.x;
      let py = p.y;
      if (rings) {
        for (let attempt = 0; attempt < 14; attempt++) {
          const cx = p.x + (rng() - 0.5) * 110;
          const cy = p.y + (rng() - 0.5) * 84;
          if (pointInZone(rings, cx, cy)) {
            px = cx;
            py = cy;
            break;
          }
        }
      }
      jobs.push({
        id: `syn-${region.id}-${i + 1}`,
        regionId: region.id,
        title: role.title,
        company,
        location: region.id === "remote" ? city : `${city}`,
        skills: role.skills,
        entails: role.entails.replace("{company}", company),
        x: Math.min(985, Math.max(15, Math.round(px * 10) / 10)),
        y: Math.min(INDIA_VIEWBOX.h - 15, Math.max(15, Math.round(py * 10) / 10)),
        url: "",
        source: "Synthetic demo listing",
        synthetic: true,
      });
    }
  }
  return jobs;
}

export const SYNTHETIC_JOBS = generateSyntheticJobs();
