"""Capture a dated, India-first snapshot of permitted job listings.

Why a snapshot: the orchestrator and career matching must cite stable sources
with retrieval dates. Live scraping at request time is fragile and makes the
demo non-reproducible. This script refreshes the committed snapshot.

Sources (all free, no key, attribution kept):
  - Jobicy remote jobs API (https://jobicy.com/api/v2/remote-jobs)
  - Arbeitnow job board API (https://www.arbeitnow.com/api/job-board-api)
  - Himalayas search API (https://himalayas.app/jobs/api/search), filtered to
    country=IN, Entry-level and ai_training=hide. Its country filter states that
    a result is open to applicants in India, including worldwide-friendly roles,
    so eligibility comes from the source query rather than a region label. The
    AI-training filter removes data annotation, AI tutoring, model evaluation
    and RLHF gig work. Employment type is stored so internships, full-time and
    contractor roles stay distinguishable.

Independence rule: India-specific queries run first and each geography bucket
has its own quota. Broad international results can never truncate the India
bucket. If a bucket is empty, the snapshot says so instead of filling it with
unrelated senior or international roles.

Run:  python experiments/capture_jobs.py
Output: data/jobs_snapshot.json
"""
import datetime as dt
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import job_intel  # noqa: E402  (single source of truth for geography/seniority)

OUT = Path(__file__).resolve().parent.parent / "data" / "jobs_snapshot.json"
HEADERS = {"User-Agent": "LearningCurve-hackathon/1.0 (education demo; contact: repo)"}

QUOTAS = {
    "india_based": 20,
    "india_eligible_remote": 80,
    "international_only": 10,
    "remote_eligibility_unknown": 10,
}
MAX_TOTAL = 120
SYNTHETIC_PER_FAMILY = 12
EARLY_CAREER_SENIORITY = {"fresher", "junior", "unknown"}

# Labelled demo scenarios. These are not vacancies, employers or market claims;
# they exist to demonstrate matching, gaps and plans when the real sample is thin.
SYNTHETIC_TEMPLATES = {
    "sde": [
        ("Junior Software Engineer (Demo)", "Demo Systems Lab",
         "Python is required. SQL is preferred. The team builds REST APIs, writes tests and reviews code.",
         "Full Time", "fresher"),
        ("Graduate Backend Developer (Demo)", "Sample Stack Co",
         "Python is required. Database design is preferred. Data structures are frequently mentioned.",
         "Full Time", "junior"),
        ("Software Engineer Trainee (Demo)", "Example Software Works",
         "Java or Python is required. REST APIs are preferred. Communication is frequently expected.",
         "Intern", "fresher"),
        ("Frontend Developer (Demo)", "Placeholder Web Studio",
         "React is required. JavaScript is preferred. CSS and accessibility are frequently mentioned.",
         "Full Time", "junior"),
        ("Full-Stack Developer (Demo)", "Demo Product Lab",
         "Python is required. React is preferred. SQL and API design are frequently mentioned.",
         "Full Time", "fresher"),
        ("Platform Engineer Trainee (Demo)", "Sample Infrastructure Co",
         "Linux is required. Python is preferred. Bash and monitoring are frequently expected.",
         "Intern", "fresher"),
        ("QA Automation Engineer (Demo)", "Example Test Works",
         "Python is required. Testing is preferred. Data structures are frequently mentioned.",
         "Full Time", "junior"),
        ("Backend API Developer (Demo)", "Demo API Co",
         "REST APIs are required. SQL is required. Python is preferred.",
         "Full Time", "fresher"),
        ("DevOps Trainee (Demo)", "Sample Cloud Lab",
         "Linux is required. Python is preferred. Cloud deployment is frequently mentioned.",
         "Intern", "fresher"),
        ("Junior Data Engineer (Demo)", "Illustrative Data Co",
         "Python is required. SQL is required. Database design is preferred.",
         "Full Time", "junior"),
        ("Software Support Engineer (Demo)", "Demo Support Systems",
         "SQL is required. Communication is preferred. Python is frequently mentioned.",
         "Part Time", "unknown"),
        ("Graduate Software Engineer (Demo)", "Example Code Lab",
         "Data structures are required. Python is preferred. Operating systems are frequently mentioned.",
         "Full Time", "fresher"),
    ],
    "data-analyst": [
        ("Junior Data Analyst (Demo)", "Illustrative Analytics",
         "SQL is required. Python is preferred. Dashboards are frequently mentioned.",
         "Full Time", "fresher"),
        ("Data Analyst Trainee (Demo)", "Demo Insights Co",
         "SQL is required. Excel is preferred. Data cleaning and reporting are frequently expected.",
         "Intern", "fresher"),
        ("Graduate Reporting Analyst (Demo)", "Sample Metrics Lab",
         "SQL is required. Business intelligence is preferred. Presentation skills are frequently mentioned.",
         "Full Time", "junior"),
        ("Business Intelligence Analyst (Demo)", "Placeholder BI Works",
         "Power BI is required. SQL is preferred. Stakeholder communication is frequently mentioned.",
         "Full Time", "fresher"),
        ("Analytics Associate (Demo)", "Demo Analytics Lab",
         "SQL is required. Python is required. Statistics is frequently mentioned.",
         "Full Time", "junior"),
        ("Data Quality Analyst (Demo)", "Example Data Co",
         "SQL is required. Attention to detail is preferred. Excel is frequently mentioned.",
         "Part Time", "unknown"),
        ("Product Analyst (Demo)", "Sample Product Lab",
         "SQL is required. Communication is preferred. A/B testing is frequently mentioned.",
         "Full Time", "fresher"),
        ("Reporting Analyst (Demo)", "Demo Reporting Co",
         "SQL is required. Tableau is preferred. Data cleaning is frequently expected.",
         "Full Time", "junior"),
        ("Junior Insights Analyst (Demo)", "Illustrative Insights Lab",
         "Python is required. SQL is preferred. Visualization is frequently mentioned.",
         "Intern", "fresher"),
        ("Operations Analyst (Demo)", "Example Ops Co",
         "SQL is required. Excel is required. Stakeholder communication is frequently expected.",
         "Full Time", "unknown"),
        ("Data Analyst Intern (Demo)", "Sample Analytics Studio",
         "SQL is preferred. Python is preferred. Coursework and reporting are frequently mentioned.",
         "Intern", "fresher"),
        ("Graduate Data Associate (Demo)", "Demo Data Works",
         "SQL is required. Database design is preferred. Reporting is frequently mentioned.",
         "Full Time", "fresher"),
    ],
    "ml-engineer": [
        ("Junior Machine Learning Engineer (Demo)", "Example ML Works",
         "Python is required. Machine learning is required. SQL is preferred. Model validation is frequently mentioned.",
         "Full Time", "fresher"),
        ("AI/ML Trainee (Demo)", "Demo Model Lab",
         "Python is required. Machine learning is preferred. Statistics and data preparation are frequently expected.",
         "Intern", "fresher"),
        ("Graduate Applied Scientist (Demo)", "Sample AI Studio",
         "Python is required. Machine learning is required. Regression and classification are frequently mentioned.",
         "Full Time", "junior"),
        ("Computer Vision Trainee (Demo)", "Placeholder Vision Lab",
         "Python is required. Machine learning is preferred. Image processing is frequently mentioned.",
         "Intern", "fresher"),
        ("NLP Engineer (Demo)", "Demo Language Co",
         "Python is required. NLP is required. Transformers are preferred.",
         "Full Time", "junior"),
        ("MLOps Associate (Demo)", "Sample Ops AI",
         "Python is required. Docker is preferred. Machine learning deployment is frequently mentioned.",
         "Full Time", "unknown"),
        ("Data Scientist Intern (Demo)", "Example Science Lab",
         "Python is required. Machine learning is preferred. SQL and reporting are frequently mentioned.",
         "Intern", "fresher"),
        ("AI Engineer (Demo)", "Demo AI Works",
         "Python is required. Machine learning is required. API integration is preferred.",
         "Full Time", "junior"),
        ("Research Trainee - ML (Demo)", "Sample Research Co",
         "Python is required. Machine learning is required. Statistics is preferred.",
         "Intern", "fresher"),
        ("Model Validation Analyst (Demo)", "Placeholder Model Lab",
         "Python is required. Machine learning is preferred. Testing and evaluation are frequently mentioned.",
         "Part Time", "unknown"),
        ("Generative AI Trainee (Demo)", "Demo GenAI Co",
         "Python is required. Machine learning is preferred. Prompt engineering is frequently mentioned.",
         "Intern", "fresher"),
        ("Junior Data Scientist (Demo)", "Example Data Science Lab",
         "Python is required. SQL is required. Machine learning is preferred.",
         "Full Time", "junior"),
    ],
    "it-services": [
        ("Graduate Support Engineer (Demo)", "Demo Support Co",
         "SQL is required. Communication is preferred. Troubleshooting is frequently expected.",
         "Full Time", "fresher"),
        ("Junior QA Engineer (Demo)", "Placeholder QA Lab",
         "Python is required. Testing is preferred. Clear bug reports are frequently mentioned.",
         "Full Time", "junior"),
        ("IT Services Trainee (Demo)", "Example Service Desk",
         "SQL is required. Communication is preferred. Documentation is frequently expected.",
         "Intern", "fresher"),
        ("Service Desk Analyst (Demo)", "Demo Helpdesk Co",
         "Communication is required. SQL is preferred. Ticketing is frequently mentioned.",
         "Full Time", "unknown"),
        ("Application Support Engineer (Demo)", "Sample App Support",
         "SQL is required. Python is preferred. Log analysis is frequently mentioned.",
         "Full Time", "fresher"),
        ("QA Automation Trainee (Demo)", "Example Automation Lab",
         "Python is required. Testing is preferred. Continuous integration is frequently mentioned.",
         "Intern", "fresher"),
        ("Technical Support Associate (Demo)", "Demo Tech Care",
         "Communication is required. SQL is required. Troubleshooting is frequently expected.",
         "Full Time", "junior"),
        ("ERP Support Trainee (Demo)", "Sample ERP Co",
         "SQL is required. ERP is preferred. Documentation is frequently mentioned.",
         "Intern", "fresher"),
        ("Integration Support Engineer (Demo)", "Placeholder Integration Lab",
         "REST APIs are required. SQL is preferred. Communication is frequently mentioned.",
         "Full Time", "junior"),
        ("Test Engineer (Demo)", "Demo Test Works",
         "Data structures are required. Python is preferred. Testing is frequently mentioned.",
         "Part Time", "unknown"),
        ("IT Operations Trainee (Demo)", "Example Ops Desk",
         "Linux is required. SQL is preferred. Monitoring is frequently mentioned.",
         "Intern", "fresher"),
        ("Graduate Solutions Engineer (Demo)", "Sample Solutions Co",
         "Communication is required. SQL is preferred. Presentation skills are frequently mentioned.",
         "Full Time", "fresher"),
    ],
}


def family_of(title):
    for name, pattern in job_intel.FAMILY_PATTERNS.items():
        if re.search(pattern, title or "", re.I):
            return name
    return ""


def synthetic_listings(listings, retrieved):
    """Fill each family to the demo target with clearly labelled scenarios."""
    counts = {family: 0 for family in SYNTHETIC_TEMPLATES}
    for row in listings:
        if (row.get("seniority") in EARLY_CAREER_SENIORITY
                and row.get("geography") in ("india_based", "india_eligible_remote")):
            family = family_of(row.get("title", ""))
            if family in counts:
                counts[family] += 1
    out = []
    for family, templates in SYNTHETIC_TEMPLATES.items():
        needed = max(0, SYNTHETIC_PER_FAMILY - counts[family])
        for i in range(needed):
            title, company, description, employment, seniority = templates[i % len(templates)]
            suffix = f" - Scenario {i + 1}"
            out.append({
                "id": f"synthetic-{family}-{i + 1}",
                "title": title + suffix,
                "company": company,
                "location": "India (remote demo scenario)",
                "work_arrangement": "remote",
                "geography": "india_eligible_remote",
                "geography_evidence": "synthetic demo scenario; India-eligible by construction",
                "seniority": seniority,
                "seniority_evidence": "synthetic demo scenario",
                "employment_type": employment,
                "url": "",
                "apply_url": None,
                "description": description,
                "tags": ["demo", family],
                "date_posted": retrieved[:10],
                "source": "Synthetic demo listing",
                "source_query": "demo-scenario",
                "synthetic": True,
                "scenario_note": "Illustrative scenario for the LearningCurve demo. Not a vacancy or market claim.",
            })
    return out

KEEP = re.compile(
    r"engineer|developer|data |data$|analyst|scientist|machine learning|\bml\b|\bai\b|"
    r"devops|site reliability|sre\b|backend|back-end|frontend|front-end|full.?stack|"
    r"software|qa\b|test|cloud|platform|security|infrastructure|mlops|"
    r"research|intern|graduate|junior|fresher|trainee|entry.level|technical staff|"
    r"api\b|python|sql\b|react\b",
    re.I,
)
DROP = re.compile(
    r"affiliate|marketing|sales\b|designer|webdesign|e-commerce|sap abap|cinematic|"
    r"producer|assistant|chargeback|dispute|business development|customer|"
    r"finance|accounting|recruiter|legal|writer|editor|office assistant|"
    r"patient|nurse|therapist|driver|warehouse|retail|human resources|\bhr\b|people ops|"
    r"project manager|program manager|product manager|account executive|"
    r"consultant|solutions architect|enterprise architect",
    re.I,
)

INDIA = job_intel.INDIA_LOCATION

SENIOR = re.compile(
    r"\bsenior\b|\bsr\.?\b|\blead\b|principal|staff\b|director|head of|\bvp\b|"
    r"engineering manager|manager,|manager -|\barchitect\b|distinguished|fellow\b",
    re.I,
)
FRESHER = re.compile(
    r"\bintern(?:ship)?\b|\btrainee\b|\bgraduate\b|\bfresher\b|entry.level|entry level|"
    r"\bapprentice\b|\bcampus\b",
    re.I,
)
JUNIOR = re.compile(r"\bjunior\b|\bassociate\b|\b0\s*[-–]\s*[12]\s*years?\b", re.I)
MID = re.compile(r"midweight|mid.level|mid level|\bintermediate\b|\b2\s*[-–]\s*[45]\s*years?\b", re.I)


def clean(text, limit=1800):
    s = re.sub(r"<[^>]+>", " ", str(text or ""))
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()[:limit]


def fetch_json(url, timeout=20):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "ignore"))


def relevant(title):
    return bool(KEEP.search(title)) and not bool(DROP.search(title))


def seniority_of(title, *parts):
    # A senior/lead title outranks a "midweight" level field or a description cue.
    if SENIOR.search(str(title or "")):
        return "senior", SENIOR.search(title).group(0)[:40]
    text = " ".join(str(p or "") for p in (title, *parts))
    if FRESHER.search(text):
        return "fresher", FRESHER.search(text).group(0)[:40]
    if JUNIOR.search(text):
        return "junior", JUNIOR.search(text).group(0)[:40]
    if MID.search(text):
        return "mid", MID.search(text).group(0)[:40]
    if SENIOR.search(text):
        return "senior", SENIOR.search(text).group(0)[:40]
    return "unknown", ""


def geography_of(location, remote, source, eligible_countries=""):
    """Delegate to job_intel so collector and reader share one rule set."""
    arrangement = "remote" if remote else "onsite"
    geo, _evidence = job_intel.classify_geography(location, arrangement, source, eligible_countries)
    return geo


def geography_evidence(location, remote, source, eligible_countries=""):
    arrangement = "remote" if remote else "onsite"
    return job_intel.classify_geography(location, arrangement, source, eligible_countries)[1]


HIMALAYAS_SEARCH = (
    "https://himalayas.app/jobs/api/search"
    "?country=IN&seniority=Entry-level&ai_training=hide&page={page}"
)
HIMALAYAS_MAX_PAGES = 50
BROAD_REGION = re.compile(r"worldwide|anywhere|global|asia|apac", re.I)
SENIORITY_VALUES = ("entry", "junior", "mid", "senior", "manager", "director", "executive")


def himalayas_seniority(values, title):
    """Source seniority first, with an explicit senior title taking precedence."""
    if SENIOR.search(str(title or "")):
        return "senior", SENIOR.search(title).group(0)[:40]
    vals = [str(v or "").lower() for v in (values or []) if str(v or "").strip()]
    joined = ", ".join(vals)
    if any("entry" in v for v in vals) and not any(k in joined for k in ("mid", "senior", "manager", "director", "executive")):
        return "fresher", joined[:40]
    if any("junior" in v for v in vals):
        return "junior", joined[:40]
    if "mid" in joined:
        return "mid", joined[:40]
    if any(k in joined for k in ("senior", "manager", "director", "executive")):
        return "senior", joined[:40]
    return seniority_of(title)


def himalayas_geography(restrictions):
    """The search is filtered to country=IN, which the source documents as
    including worldwide-friendly roles open to applicants in India. That query
    is the eligibility evidence; explicit other-country-only lists still win.
    """
    names = [str(x or "").strip() for x in (restrictions or []) if str(x or "").strip()]
    joined = ", ".join(names)
    if any(re.search(r"\bindia\b", n, re.I) for n in names):
        return "india_eligible_remote", f"location restrictions: {joined[:80]}"
    if names and all(job_intel.OTHER_COUNTRY.search(n) for n in names) \
            and not any(BROAD_REGION.search(n) for n in names):
        return "international_only", f"location restrictions: {joined[:80]}"
    return "india_eligible_remote", (
        f"source country filter: IN (India); {'worldwide-friendly' if not names else joined[:70]}"
    )


def arrangement_of(location, remote):
    text = f"{location} {remote}".lower()
    if "hybrid" in text:
        return "hybrid"
    if remote or "remote" in text or "homeoffice" in text:
        return "remote"
    return "onsite"


def norm(text):
    return re.sub(r"[^a-z0-9]+", " ", str(text or "").lower()).strip()


def dedupe_key(row):
    return (norm(row.get("title")), norm(row.get("company")), norm(row.get("location")))


def jobicy(url, tag):
    data = fetch_json(url)
    out = []
    for j in data.get("jobs", []):
        title = clean(j.get("jobTitle"), 120)
        if not relevant(title):
            continue
        level = clean(j.get("jobLevel"), 60)
        location = clean(j.get("jobGeo"), 120) or "Remote"
        remote = True
        seniority, cue = seniority_of(title, level, " ".join(j.get("jobIndustry") or []))
        arrangement = arrangement_of(location, remote)
        geo = geography_of(location, remote, "Jobicy")
        out.append({
            "id": f"jobicy-{j.get('id')}",
            "title": title,
            "company": clean(j.get("companyName"), 120),
            "location": location,
            "work_arrangement": arrangement,
            "geography": geo,
            "geography_evidence": geography_evidence(location, remote, "Jobicy"),
            "seniority": seniority,
            "seniority_evidence": cue,
            "url": j.get("url", ""),
            "description": clean(j.get("jobDescription") or j.get("jobExcerpt"), 5000),
            "tags": [clean(t, 40) for t in [j.get("jobIndustry"), level] if t],
            "date_posted": clean(j.get("pubDate"), 40),
            "source": "Jobicy",
            "source_query": tag,
        })
    return out


def arbeitnow(page):
    data = fetch_json(f"https://www.arbeitnow.com/api/job-board-api?page={page}")
    out = []
    for j in data.get("data", []):
        title = clean(j.get("title"), 120)
        if not relevant(title):
            continue
        loc = clean(j.get("location"), 120)
        remote = bool(j.get("remote"))
        seniority, cue = seniority_of(title, " ".join(j.get("tags") or []))
        arrangement = arrangement_of(loc, remote)
        geo = geography_of(loc, remote, "Arbeitnow")
        out.append({
            "id": f"arbeitnow-{j.get('slug')}",
            "title": title,
            "company": clean(j.get("company_name"), 120),
            "location": loc or "Remote",
            "work_arrangement": arrangement,
            "geography": geo,
            "geography_evidence": geography_evidence(loc, remote, "Arbeitnow"),
            "seniority": seniority,
            "seniority_evidence": cue,
            "url": j.get("url", ""),
            "description": clean(j.get("description"), 5000),
            "tags": [clean(t, 40) for t in (j.get("tags") or [])][:8],
            "date_posted": dt.datetime.fromtimestamp(j.get("created_at", 0)).isoformat()[:10]
            if j.get("created_at") else "",
            "source": "Arbeitnow",
            "source_query": f"page-{page}",
        })
    return out


def himalayas(max_pages=HIMALAYAS_MAX_PAGES):
    """Entry-level roles open to India, filtered by the source's country query."""
    out = []
    for page in range(1, max_pages + 1):
        data = fetch_json(HIMALAYAS_SEARCH.format(page=page))
        jobs = data.get("jobs", [])
        if not jobs:
            break
        for j in jobs:
            title = clean(j.get("title"), 120)
            if not relevant(title):
                continue
            restrictions = j.get("locationRestrictions") or []
            geo, evidence = himalayas_geography(restrictions)
            seniority, cue = himalayas_seniority(j.get("seniority"), title)
            posted = j.get("pubDate")
            try:
                date_posted = dt.datetime.fromtimestamp(int(posted), dt.timezone.utc).isoformat()[:10]
            except Exception:
                date_posted = ""
            out.append({
                "id": f"himalayas-{clean(j.get('guid'), 120) or clean(title, 40)}",
                "title": title,
                "company": clean(j.get("companyName"), 120),
                "location": ", ".join(str(x) for x in restrictions) or "Remote, worldwide-friendly",
                "work_arrangement": "remote",
                "geography": geo,
                "geography_evidence": evidence,
                "seniority": seniority,
                "seniority_evidence": cue,
                "url": j.get("applicationLink") or j.get("guid", ""),
                "description": clean(j.get("description") or j.get("excerpt"), 5000),
                "tags": [clean(t, 40) for t in (j.get("categories") or [])][:8],
                "employment_type": clean(j.get("employmentType"), 40),
                "date_posted": date_posted,
                "source": "Himalayas",
                "source_query": f"country=IN&seniority=Entry-level&ai_training=hide&page-{page}",
            })
        # Himalayas can return a short page before the last page; only an empty
        # page means the result set is finished.
        time.sleep(0.2)
    return out


def diverse_pick(items, quota):
    """Round-robin across role families so one family cannot crowd out another."""
    groups = {}
    for row in items:
        title = row.get("title", "")
        family = next(
            (name for name, pattern in job_intel.FAMILY_PATTERNS.items()
             if re.search(pattern, title, re.I)),
            "other",
        )
        groups.setdefault(family, []).append(row)
    picked = []
    while len(picked) < quota:
        added = False
        for family in sorted(groups):
            if groups[family] and len(picked) < quota:
                picked.append(groups[family].pop(0))
                added = True
        if not added:
            break
    return picked


def main():
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    queries = [
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india", "india"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=python", "india-python"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=react", "india-react"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=data", "india-data"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=graduate", "india-graduate"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=junior", "india-junior"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&industry=data-science", "global-data-science"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&industry=engineering", "global-engineering"),
    ]

    candidates, errors = [], []
    for url, tag in queries:
        try:
            candidates.extend(jobicy(url, tag))
        except Exception as exc:  # keep partial snapshots honest
            errors.append(f"jobicy:{tag}: {type(exc).__name__}")
    for page in range(1, 4):
        try:
            candidates.extend(arbeitnow(page))
        except Exception as exc:
            errors.append(f"arbeitnow:page-{page}: {type(exc).__name__}")
    try:
        candidates.extend(himalayas())
    except Exception as exc:
        errors.append(f"himalayas: {type(exc).__name__}")

    # Deduplicate before any truncation, keeping the first (India-first) copy.
    seen, rows = set(), []
    for row in candidates:
        if not row.get("url"):
            continue
        key = dedupe_key(row)
        if key in seen:
            continue
        seen.add(key)
        row["retrieved_at"] = retrieved
        rows.append(row)

    # Bucket quotas: India cannot be crowded out by the broad international pull.
    buckets = {name: [] for name in QUOTAS}
    for row in rows:
        buckets.setdefault(row["geography"], []).append(row)
    priority = {"fresher": 0, "junior": 1, "mid": 2, "unknown": 3, "senior": 4}
    for name, items in buckets.items():
        items.sort(key=lambda r: priority.get(r["seniority"], 3))

    listings = []
    for name, quota in QUOTAS.items():
        items = buckets.get(name, [])
        chosen = diverse_pick(items, quota) if name in ("india_based", "india_eligible_remote") else items[:quota]
        listings.extend(chosen)
    # Spare capacity may fill from non-India buckets only, still capped overall.
    if len(listings) < MAX_TOTAL:
        for name in ("international_only", "india_eligible_remote"):
            room = MAX_TOTAL - len(listings)
            if room <= 0:
                break
            extra = [r for r in buckets.get(name, []) if r not in listings][:room]
            listings.extend(extra)
    listings = listings[:MAX_TOTAL]
    # Fill thin families with labelled demo scenarios, never mixed into real counts.
    synthetic = synthetic_listings(listings, retrieved)
    listings.extend(synthetic)
    real_count = sum(1 for row in listings if not row.get("synthetic"))
    synthetic_count = sum(1 for row in listings if row.get("synthetic"))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema_version": job_intel.SNAPSHOT_SCHEMA,
        "retrieved_at": retrieved,
        "market": "India",
        "data_mode": "mixed" if synthetic_count and real_count else ("demo_scenario" if synthetic_count else "real"),
        "real_count": real_count,
        "synthetic_count": synthetic_count,
        "synthetic_note": ("Synthetic demo scenarios are illustrative only. They are not vacancies, "
                           "employers or evidence of market demand, and they carry no application link."),
        "attribution": "Real listings: Jobicy (https://jobicy.com), Arbeitnow (https://www.arbeitnow.com) and "
                       "Himalayas (https://himalayas.app). Each real listing links back to the original posting. "
                       "Synthetic demo scenarios are labelled and have no application link.",
        "licence_note": "Listing text is quoted only for requirement extraction in this demo; "
                        "always apply on the original source. Synthetic scenarios are illustrative, not vacancies.",
        "count": len(listings),
        "quotas": QUOTAS,
        "errors": errors,
        "listings": listings,
    }
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8")
    counts = {name: sum(1 for r in listings if r["geography"] == name) for name in QUOTAS}
    print(f"wrote {len(listings)} listings to {OUT} ({real_count} real, {synthetic_count} synthetic)")
    print("geography:", counts, "errors:", errors)


if __name__ == "__main__":
    main()
