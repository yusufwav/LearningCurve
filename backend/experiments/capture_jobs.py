"""Capture a dated snapshot of live, permitted job listings for role intelligence.

Why a snapshot: the orchestrator and career matching must cite stable sources
with retrieval dates. Live scraping at request time is fragile and makes the
demo non-reproducible. This script refreshes the committed snapshot.

Sources (both free, no key, attribution kept):
  - Jobicy remote jobs API (https://jobicy.com/api/v2/remote-jobs)
  - Arbeitnow job board API (https://www.arbeitnow.com/api/job-board-api)

Only tech/data role listings are kept (the product's target roles). Listing
text is quoted for requirement extraction only; apply links point at source.

Run:  python experiments/capture_jobs.py
Output: data/jobs_snapshot.json
"""
import datetime as dt
import html
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "jobs_snapshot.json"
HEADERS = {"User-Agent": "LearningCurve-hackathon/1.0 (education demo; contact: repo)"}

KEEP = re.compile(
    r"engineer|developer|data |data$|analyst|scientist|machine learning|\bml\b|\bai\b|"
    r"devops|site reliability|sre\b|backend|back-end|frontend|front-end|full.?stack|"
    r"software|qa\b|test|cloud|platform|architect|security|infrastructure|mlops|"
    r"research|intern|graduate|junior|technical staff|api\b|python|sql\b|react\b",
    re.I,
)
DROP = re.compile(
    r"affiliate|marketing|sales\b|designer|webdesign|e-commerce|sap abap|cinematic|"
    r"producer|assistant|chargeback|dispute|business development|customer|"
    r"finance|accounting|recruiter|legal|writer|editor|office assistant|"
    r"patient|nurse|therapist|driver|warehouse|retail",
    re.I,
)


def clean(text, limit=1800):
    s = re.sub(r"<[^>]+>", " ", str(text or ""))
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()[:limit]


def fetch_json(url, timeout=15):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "ignore"))


def relevant(title):
    return bool(KEEP.search(title)) and not bool(DROP.search(title))


def jobicy(url, tag):
    data = fetch_json(url)
    out = []
    for j in data.get("jobs", []):
        title = clean(j.get("jobTitle"), 120)
        if not relevant(title):
            continue
        out.append({
            "id": f"jobicy-{j.get('id')}",
            "title": title,
            "company": clean(j.get("companyName"), 120),
            "location": clean(j.get("jobGeo"), 120) or "Remote",
            "url": j.get("url", ""),
            "description": clean(j.get("jobDescription") or j.get("jobExcerpt"), 5000),
            "tags": [clean(t, 40) for t in [j.get("jobIndustry"), j.get("jobLevel")] if t],
            "date_posted": clean(j.get("pubDate"), 40),
            "remote": True,
            "source": "Jobicy",
            "retrieved_for_tag": tag,
        })
    return out


def arbeitnow():
    data = fetch_json("https://www.arbeitnow.com/api/job-board-api")
    out = []
    for j in data.get("data", []):
        title = clean(j.get("title"), 120)
        loc = clean(j.get("location"), 120)
        remote = bool(j.get("remote"))
        if not relevant(title):
            continue
        if "india" not in loc.lower() and not remote:
            continue
        out.append({
            "id": f"arbeitnow-{j.get('slug')}",
            "title": title,
            "company": clean(j.get("company_name"), 120),
            "location": loc or "Remote",
            "url": j.get("url", ""),
            "description": clean(j.get("description"), 5000),
            "tags": [clean(t, 40) for t in (j.get("tags") or [])][:8],
            "date_posted": dt.datetime.fromtimestamp(j.get("created_at", 0)).isoformat()[:10]
            if j.get("created_at") else "",
            "remote": remote,
            "source": "Arbeitnow",
            "retrieved_for_tag": "general",
        })
        if len(out) >= 10:
            break
    return out


def main():
    retrieved = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    queries = [
        ("https://jobicy.com/api/v2/remote-jobs?count=50&industry=data-science", "data-science"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&industry=engineering", "engineering"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=python", "india-python"),
        ("https://jobicy.com/api/v2/remote-jobs?count=50&geo=india&tag=react", "india-react"),
    ]
    seen, listings, errors = set(), [], []
    for url, tag in queries:
        try:
            for row in jobicy(url, tag):
                if row["id"] in seen or not row["url"]:
                    continue
                seen.add(row["id"])
                row["retrieved_at"] = retrieved
                listings.append(row)
        except Exception as exc:  # keep partial snapshots honest
            errors.append(f"jobicy:{tag}: {type(exc).__name__}")
    try:
        for row in arbeitnow():
            if row["id"] in seen or not row["url"]:
                continue
            seen.add(row["id"])
            row["retrieved_at"] = retrieved
            listings.append(row)
    except Exception as exc:
        errors.append(f"arbeitnow: {type(exc).__name__}")

    # keep the snapshot a demo-sized, role-relevant corpus
    listings = listings[:60]

    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "retrieved_at": retrieved,
        "attribution": "Jobicy (https://jobicy.com) and Arbeitnow (https://www.arbeitnow.com). "
                       "Listings link back to the original posting; this file is a dated demo snapshot.",
        "licence_note": "Listing text is quoted only for requirement extraction in this demo; "
                        "always apply on the original source.",
        "count": len(listings),
        "errors": errors,
        "listings": listings,
    }
    OUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {len(listings)} listings to {OUT} (errors: {errors})")


if __name__ == "__main__":
    main()
