"""Capture a dated, India-first snapshot of permitted job listings.

Why a snapshot: the orchestrator and career matching must cite stable sources
with retrieval dates. Live scraping at request time is fragile and makes the
demo non-reproducible. This script refreshes the committed snapshot.

Sources (all free, no key, attribution kept):
  - Jobicy remote jobs API (https://jobicy.com/api/v2/remote-jobs)
  - Arbeitnow job board API (https://www.arbeitnow.com/api/job-board-api)
  - Himalayas search API (https://himalayas.app/jobs/api/search), filtered to
    country=IN and Entry-level. Its country filter states that a result is open
    to applicants in India, including worldwide-friendly roles, so eligibility
    comes from the source query rather than a region label.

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


HIMALAYAS_SEARCH = "https://himalayas.app/jobs/api/search?country=IN&seniority=Entry-level&page={page}"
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
                "date_posted": date_posted,
                "source": "Himalayas",
                "source_query": f"country=IN&seniority=Entry-level&page-{page}",
            })
        if len(jobs) < 20:
            break
        time.sleep(0.2)
    return out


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
        listings.extend(buckets.get(name, [])[:quota])
    # Spare capacity may fill from non-India buckets only, still capped overall.
    if len(listings) < MAX_TOTAL:
        for name in ("international_only", "india_eligible_remote"):
            room = MAX_TOTAL - len(listings)
            if room <= 0:
                break
            extra = [r for r in buckets.get(name, []) if r not in listings][:room]
            listings.extend(extra)
    listings = listings[:MAX_TOTAL]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "schema_version": job_intel.SNAPSHOT_SCHEMA,
        "retrieved_at": retrieved,
        "market": "India",
        "attribution": "Jobicy (https://jobicy.com), Arbeitnow (https://www.arbeitnow.com) and "
                       "Himalayas (https://himalayas.app). Listings link back to the original posting; "
                       "this file is a dated demo snapshot.",
        "licence_note": "Listing text is quoted only for requirement extraction in this demo; "
                        "always apply on the original source.",
        "count": len(listings),
        "quotas": QUOTAS,
        "errors": errors,
        "listings": listings,
    }
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8")
    counts = {name: sum(1 for r in listings if r["geography"] == name) for name in QUOTAS}
    print(f"wrote {len(listings)} listings to {OUT}")
    print("geography:", counts, "errors:", errors)


if __name__ == "__main__":
    main()
