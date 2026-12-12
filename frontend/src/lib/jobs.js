// Jobs explorer logic (pure): regions, fit scoring, location mapping,
// dot placement, and the labelled synthetic demo listings.
import { CONCEPT_MAP } from "./data.js";
import { getConcept } from "./profile.js";

// Anchors are hub-city points projected into the indiaZones.js viewBox.
export const REGIONS = [
  { id: "kashmir", label: "J&K · Himachal", anchor: { x: 226, y: 95 } },
  { id: "north", label: "Delhi NCR · Haryana · Punjab", anchor: { x: 309, y: 269 } },
  { id: "gangetic", label: "Uttar Pradesh · Bihar", anchor: { x: 437, y: 325 } },
  { id: "ne", label: "North-East", anchor: { x: 806, y: 347 } },
  { id: "west", label: "Rajasthan · Gujarat", anchor: { x: 150, y: 446 } },
  { id: "central", label: "Madhya Pradesh · Chhattisgarh", anchor: { x: 263, y: 456 } },
  { id: "east", label: "West Bengal · Odisha · Jharkhand", anchor: { x: 690, y: 460 } },
  { id: "deccan", label: "Maharashtra · Goa", anchor: { x: 194, y: 589 } },
  { id: "south-central", label: "Telangana · Andhra Pradesh", anchor: { x: 353, y: 625 } },
  { id: "south", label: "Karnataka · Tamil Nadu · Kerala", anchor: { x: 322, y: 765 } },
  { id: "remote", label: "Remote · India-wide", anchor: { x: 370, y: 494 } },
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
 * across the job's entry skills. Transparent by design — the UI shows the
 * per-skill levels behind it.
 */
export function fitForJob(profile, job) {
  const skills = job?.skills?.length ? job.skills : inferJobSkills(job);
  if (!skills.length) return 0;
  const total = skills.reduce((s, id) => s + Math.min(getConcept(profile, id).mastery / 70, 1), 0);
  return Math.round((total / skills.length) * 100);
}

/** Deterministic dot position near the region anchor (stable per job id). */
export function jobDotPosition(job) {
  const region = REGIONS.find((r) => r.id === job?.regionId) ?? REGIONS[REGIONS.length - 1];
  const id = String(job?.id ?? "");
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < id.length; i++) {
    h1 = (h1 * 31 + id.charCodeAt(i)) >>> 0;
    h2 = (h2 * 17 + id.charCodeAt(i) * (i + 3)) >>> 0;
  }
  const spread = job.regionId === "remote" ? 2.2 : 1;
  return {
    x: Math.min(960, Math.max(60, region.anchor.x + ((h1 % 200) - 100) * 0.5 * spread)),
    y: Math.min(930, Math.max(30, region.anchor.y + ((h2 % 160) - 80) * 0.45 * spread)),
  };
}

export const skillLabel = (conceptId) => CONCEPT_MAP[conceptId]?.label ?? conceptId;

// Fictional demo listings. Always shown with the synthetic label in the UI
// (same fine-print spot as the real-listing source) so the map looks alive
// without ever pretending these openings exist.
const S = (id, regionId, title, company, location, skills, entails) => ({
  id: `syn-${id}`,
  regionId,
  title,
  company,
  location,
  skills,
  entails,
  url: "",
  source: "Synthetic demo listing",
  synthetic: true,
});

export const SYNTHETIC_JOBS = [
  S("blr-1", "south", "Junior Software Engineer", "Nimbus Systems", "Bengaluru, Karnataka", ["python", "dsa", "sql"], "Build and fix features in a Python services team. You will pair with seniors, write tests, and ship small changes every week."),
  S("blr-2", "south", "Data Analyst Intern", "InsightKart", "Chennai, Tamil Nadu", ["sql", "python", "communication"], "Clean sales data, build weekly dashboards, and explain the numbers to the operations team in simple words."),
  S("hyd-1", "south-central", "Backend Developer (Fresher)", "Cloudadda Labs", "Hyderabad, Telangana", ["backend-apis", "dbms", "python"], "Design REST APIs for a billing product, learn database indexing, and review pull requests with mentors."),
  S("hyd-2", "south-central", "ML Engineering Intern", "DataMitti", "Hyderabad, Telangana(pharma data room)", ["ml-basics", "python", "sql"], "Train small prediction models on tabular data and present accuracy results to the client team."),
  S("pune-1", "deccan", "React Developer", "PixelSutra", "Pune, Maharashtra", ["web-react", "backend-apis", "communication"], "Build responsive screens for a SaaS dashboard and connect them to REST APIs."),
  S("pune-2", "deccan", "QA + Support Engineer", "ServeDesk India", "Mumbai, Maharashtra", ["communication", "aptitude", "python"], "Reproduce customer issues, log crisp bug reports, and help users over calls and chat."),
  S("del-1", "north", "Software Development Intern", "FinKuber", "Gurugram, Haryana", ["dsa", "python", "aptitude"], "Solve service problems with clean code, take part in code reviews, and own a small feature end-to-end."),
  S("del-2", "north", "Product Analyst", "Rupeeloan", "Noida, Uttar Pradesh", ["sql", "aptitude", "communication"], "Analyse funnel drops, write SQL pulls for PMs, and present findings every Friday."),
  S("mum-1", "deccan", "Data Engineer Trainee", "Lakehouse Labs", "Mumbai, Maharashtra", ["sql", "dbms", "python"], "Build ETL pipelines that move data from apps into a warehouse, with checks at every step."),
  S("kol-1", "east", "Frontend Developer", "BongoWeb Studio", "Kolkata, West Bengal", ["web-react", "python"], "Turn designs into accessible web pages and keep page speed healthy on slow networks."),
  S("kol-2", "east", "IT Support Engineer", "MediServe Systems", "Bhubaneswar, Odisha", ["communication", "os", "aptitude"], "Support hospital staff with laptops, accounts and printers; document every fix in a knowledge base."),
  S("jai-1", "west", "Python Developer (Entry)", "Marudhar Tech", "Jaipur, Rajasthan", ["python", "backend-apis", "sql"], "Automate reports for a logistics client and maintain Django services."),
  S("ahm-1", "west", "Junior Data Analyst", "Gujarat Agro Analytics", "Ahmedabad, Gujarat", ["sql", "python", "aptitude"], "Track crop-price data, build charts in Excel/SQL, and flag anomalies to the team."),
  S("lko-1", "gangetic", "Trainee Software Engineer", "Awadh Softworks", "Lucknow, Uttar Pradesh", ["python", "dsa", "communication"], "Join a services team delivering client portals; heavy mentoring, written communication judged kindly but clearly."),
  S("pat-1", "gangetic", "EdTech Content Engineer", "PathPad Bihar", "Patna, Bihar", ["communication", "web-react", "aptitude"], "Build quiz experiences for school students and analyse which questions help them learn."),
  S("ind-1", "central", "Full-Stack Developer (Fresher)", "Malwa Digital", "Indore, Madhya Pradesh", ["web-react", "backend-apis", "dbms"], "Own small features across database, API and screen for local business clients."),
  S("ghy-1", "ne", "Support-and-Success Associate", "HillsConnect", "Guwahati, Assam", ["communication", "sql"], "Onboard local retailers onto the platform and turn their feedback into tickets."),
  S("sri-1", "kashmir", "Web Developer", "DalLake Studios", "Srinagar, J&K", ["web-react", "communication"], "Build tourism booking pages for local houseboats and hotels; design sense matters."),
  S("rem-1", "remote", "Remote Software Intern", "DevSewa Remote", "Remote · India", ["python", "dsa", "web-react"], "Fully remote internship: weekly demos, async updates, and a mentor who reviews every pull request."),
  S("rem-2", "remote", "Remote Data Operations Analyst", "RemoteKart Support", "Remote · India", ["sql", "aptitude", "communication"], "Keep marketplace data clean from home; sharp SQL and clearer written updates win here."),
];
