"""Real job-description intelligence for LearningCurve.

Deterministic, auditable extraction: a controlled skill lexicon maps phrases
in dated, source-attributed listings to the platform's concept IDs. No LLM is
needed to build requirements, so the same input always yields the same output.

The corpus is a snapshot (`data/jobs_snapshot.json`) of permitted remote job
boards, not a live scrape and not a claim about the whole labour market.
Every extracted requirement keeps a link back to the listing it came from.
"""
from __future__ import annotations

import datetime as dt
import json
import math
import re
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data" / "jobs_snapshot.json"

# Controlled vocabulary: concept id -> label, regex patterns, and target role.
LEXICON = {
    "python": {
        "label": "Python",
        "patterns": [r"\bpython\b", r"\bpandas\b", r"\bnumpy\b", r"\bflask\b", r"\bdjango\b", r"\bfastapi\b"],
    },
    "sql": {
        "label": "SQL",
        "patterns": [r"\bsql\b", r"\bpostgres(?:ql)?\b", r"\bmysql\b", r"\bsnowflake\b", r"\bbigquery\b", r"\bredshift\b"],
    },
    "dsa": {
        "label": "DSA",
        "patterns": [r"data structures?", r"\balgorithms?\b", r"\bcomplexity\b", r"\bleetcode\b"],
    },
    "dbms": {
        "label": "DBMS",
        "patterns": [r"\bdatabase (?:design|modell?ing|internals)\b", r"\bnormaliz(?:e|ation)\b", r"\bindexing\b", r"\brdbms\b", r"\berd\b"],
    },
    "os": {
        "label": "Operating Systems",
        "patterns": [r"\blinux\b", r"\bunix\b", r"operating systems?", r"\bbash\b", r"\bshell scripting\b"],
    },
    "web-react": {
        "label": "Web (React)",
        "patterns": [r"\breact(?:\.js)?\b", r"\bjavascript\b", r"\btypescript\b", r"\bhtml\b", r"\bcss\b", r"\bnext\.js\b", r"\bfrontend\b", r"\bfront-end\b"],
    },
    "backend-apis": {
        "label": "Backend APIs",
        "patterns": [r"\brest(?:ful)?\b", r"\bapi[s]?\b", r"\bmicroservices?\b", r"\bgraphql\b", r"\bgrpc\b", r"\bnode\.js\b", r"\bbackend\b", r"\bback-end\b"],
    },
    "ml-basics": {
        "label": "ML Basics",
        "patterns": [r"machine learning", r"\bml\b", r"\bscikit-learn\b", r"\btensorflow\b", r"\bpytorch\b", r"\bmodel training\b", r"\bstatistics\b", r"\bregression\b", r"\bclassification\b", r"\bgenerative ai\b", r"\bnlp\b"],
    },
    "aptitude": {
        "label": "Aptitude & Logic",
        "patterns": [r"\bquantitative\b", r"\bproblem solving\b", r"\banalytical skills?\b", r"\bmathematics\b"],
    },
    "communication": {
        "label": "Communication",
        "patterns": [r"\bcommunication\b", r"\bstakeholders?\b", r"\bpresentations?\b", r"\bteamwork\b", r"\bcross-functional\b"],
    },
}

# Mirrors frontend/src/lib/data.js TARGETS (goals are platform assumptions,
# never derived from a job listing). Used as a labelled baseline layer.
BASELINE = {
    "sde": {
        "label": "SDE Intern",
        "goals": {"python": 85, "dsa": 85, "dbms": 80, "os": 75, "sql": 75, "web-react": 75, "backend-apis": 80, "ml-basics": 60, "aptitude": 80, "communication": 70},
    },
    "data-analyst": {
        "label": "Data Analyst",
        "goals": {"python": 80, "sql": 85, "ml-basics": 70, "aptitude": 80, "dbms": 75, "communication": 75, "dsa": 60},
    },
    "ml-engineer": {
        "label": "ML Engineer",
        "goals": {"python": 85, "ml-basics": 85, "sql": 80, "dsa": 70, "backend-apis": 65, "aptitude": 65, "communication": 60},
    },
    "it-services": {
        "label": "IT Services",
        "goals": {"python": 70, "aptitude": 85, "communication": 75, "sql": 65, "web-react": 60, "dbms": 65},
    },
    "govt": {
        "label": "Govt Exams",
        "goals": {"aptitude": 90, "python": 50, "communication": 65, "sql": 40},
    },
}

FAMILY_PATTERNS = {
    "sde": r"software engineer|developer|full.?stack|backend|back-end|frontend|front-end|platform engineer|devops|site reliability|\bsre\b|infrastructure|golang|java\b|python engineer|\bapi\b",
    "data-analyst": r"data analyst|analyst|business analytics|analytics|business intelligence|\bbi\b|tableau|power bi|reporting",
    "ml-engineer": r"machine learning|\bml\b|applied scientist|applied researcher|data scientist|research engineer|generative ai|\bnlp\b|computer vision|mlops|ai engineer",
    "it-services": r"technical support|support engineer|\bqa\b|test engineer|solutions architect|sap\b|erp\b|integration engineer|consultant",
}

PREREQS = {
    "dsa": ["python"],
    "dbms": ["python"],
    "os": ["python"],
    "sql": ["dbms"],
    "web-react": ["python"],
    "backend-apis": ["web-react", "dbms"],
    "ml-basics": ["python", "sql"],
}

ACTIONS = {
    "python": ("Run short Academics practice sets, then explain one idea aloud.", "academics"),
    "aptitude": ("Drill timed sets in Academics, percentages and series first.", "academics"),
    "communication": ("Practise spoken answers in Interview, aim for one calm minute.", "interview"),
    "dsa": ("Practise in Academics, then explain your approach out loud.", "academics"),
    "dbms": ("Practise in Academics, sketch one normalisation example from memory.", "academics"),
    "os": ("Practise in Academics, say one process-vs-thread answer out loud.", "academics"),
    "sql": ("Write and check queries in Academics practice rounds.", "academics"),
    "web-react": ("Build one small component, then describe its state flow aloud.", "academics"),
    "backend-apis": ("Sketch one REST endpoint end to end (request, auth, errors).", "academics"),
    "ml-basics": ("Practise in Academics, then explain one model idea in Interview.", "academics"),
}

DENY_EVIDENCE = {"self_reported", "resume_claim"}

# Requirement groups. A keyword frequency is never called mandatory: explicit
# text cues decide "required" / "preferred"; frequency alone is "frequent".
GROUPS = ("required", "preferred", "frequent", "baseline")
WEIGHTS = {"required": 1.0, "preferred": 0.7, "frequent": 0.5, "baseline": 0.35}
REQUIRED_CUE = re.compile(
    r"\b(required|requirements?|must.have|mandatory|proficien\w*|strong (?:knowledge|experience)|hands.on)\b", re.I)
PREFERRED_CUE = re.compile(
    r"\b(preferred|nice to have|good to have|bonus|a plus|advantage|familiarity)\b", re.I)
NOT_REQUIRED_CUE = re.compile(
    r"\bnot\s+(?:a\s+)?(?:required|mandatory|necessary|needed)\b|\bno\s+(?:requirement|need)\b|"
    r"\bisn'?t required\b|\bnot required\b",
    re.I,
)
# Sentence/clause boundaries: terminal punctuation and contrast conjunctions.
# A cue in an adjacent clause must not label a different skill.
_CLAUSE_SEP = re.compile(r"[.!?;\n]|\bbut\b|\bhowever\b|\byet\b|\balthough\b", re.I)


def _clause_at(text: str, start: int, end: int) -> str:
    left, right = 0, len(text)
    for m in _CLAUSE_SEP.finditer(text):
        if m.end() <= start:
            left = m.end()
        elif m.start() >= end:
            right = m.start()
            break
    return text[left:right]


def mention_kind(text: str, start: int, end: int) -> str:
    """Classify one skill mention from the clause that contains it."""
    clause = _clause_at(text, start, end)
    if NOT_REQUIRED_CUE.search(clause):
        return "not_required"
    if REQUIRED_CUE.search(clause):
        return "explicit_required"
    if PREFERRED_CUE.search(clause):
        return "explicit_preferred"
    return "mentioned"


def extract_mentions(text: str) -> list[dict]:
    """One mention per concept per listing text, with a sentence-aware class."""
    found = []
    for concept_id, entry in LEXICON.items():
        match = None
        for pat in entry["patterns"]:
            match = re.search(pat, text, re.I)
            if match:
                break
        if not match:
            continue
        found.append({
            "conceptId": concept_id,
            "label": entry["label"],
            "kind": mention_kind(text, match.start(), match.end()),
            "start": match.start(),
            "end": match.end(),
        })
    return found

SENIORITY_RANK = {"fresher": 0, "junior": 1, "mid": 2, "unknown": 3, "senior": 4}
ENTRY_LEVEL_SENIORITY = {"fresher", "junior"}
# The demo benchmark includes unclassified titles but keeps that status separate,
# so it is an expanded early-career comparison, not a verified entry-level one.
EARLY_CAREER_SENIORITY = {"fresher", "junior", "unknown"}

# Geography is about eligibility, not work arrangement. `remote` says how the
# work is done; it never proves an India-based applicant may apply.
GEOGRAPHY_LABELS = {
    "india_based": "India-based",
    "india_eligible_remote": "Remote, India explicitly eligible",
    "international_only": "International only",
    "remote_eligibility_unknown": "Remote; India eligibility unconfirmed",
    "unknown": "Location/eligibility not established",
}
GEOGRAPHIES = tuple(GEOGRAPHY_LABELS)
STALE_DAYS = 45

INDIA_LOCATION = re.compile(
    r"\bindia\b|bengaluru|bangalore|hyderabad|pune|mumbai|delhi|noida|gurugram|gurgaon|"
    r"chennai|kolkata|ahmedabad|jaipur|indore|kochi|coimbatore|chandigarh|nagpur|"
    r"visakhapatnam|vizag|trivandrum|thiruvananthapuram|mysore|mysuru",
    re.I,
)
# A named non-India country/region explicitly restricts the role elsewhere.
# APAC/Asia are deliberately absent: they do not exclude India, so they stay
# unconfirmed rather than being read either way.
OTHER_COUNTRY = re.compile(
    r"\busa\b|united states|\bcanada\b|\buk\b|united kingdom|\bgermany\b|\bfrance\b|"
    r"netherlands|\bspain\b|\bpoland\b|\baustralia\b|\bsingapore\b|\bjapan\b|\bchina\b|"
    r"\bbrazil\b|\bmexico\b|\bemea\b|\beurope\b|\blatam\b|\bireland\b|\bitaly\b|"
    r"\bsweden\b|\bswitzerland\b|\bportugal\b|\bnorway\b|\bdenmark\b|\bfinland\b",
    re.I,
)


def classify_geography(location, work_arrangement="", source="", eligible_countries=""):
    """Return (geography, evidence). Eligibility must be explicit.

    `Worldwide`, `Global`, `Anywhere`, `Asia` or `APAC` alone are *not* India
    eligibility. Only an explicit India location or an explicit eligible-country
    list that names India confirms it. Everything else stays unconfirmed.
    """
    loc = _norm(location)
    countries = _norm(eligible_countries)
    if INDIA_LOCATION.search(loc):
        return "india_based", (INDIA_LOCATION.search(loc).group(0))
    if re.search(r"\bindia\b", countries, re.I):
        return "india_eligible_remote", "explicit eligible-country list names India"
    remote = str(work_arrangement).lower() == "remote"
    if OTHER_COUNTRY.search(loc):
        return "international_only", (OTHER_COUNTRY.search(loc).group(0))
    if remote:
        return "remote_eligibility_unknown", (loc[:60] or "remote, no eligibility evidence")
    if loc:
        return "unknown", (loc[:60])
    return "unknown", "no location or eligibility field"


def is_entry_level(row: dict) -> bool:
    return row.get("seniority") in ENTRY_LEVEL_SENIORITY


def is_early_career(row: dict) -> bool:
    return row.get("seniority") in EARLY_CAREER_SENIORITY



def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _snippet(text: str, start: int, end: int, width: int = 180) -> str:
    lo = max(0, start - width // 2)
    return _norm(text[lo:end + width // 2])[:220]


SNAPSHOT_SCHEMA = 2


def _migrate_snapshot(snapshot: dict) -> dict:
    """Reclassify an older snapshot from stored source fields.

    Broad regional labels from earlier collector versions are not India
    eligibility, so records are re-derived under the current rules instead of
    being reinterpreted silently.
    """
    if not isinstance(snapshot, dict):
        return snapshot
    if snapshot.get("schema_version") == SNAPSHOT_SCHEMA:
        return snapshot
    listings = snapshot.get("listings")
    if isinstance(listings, list):
        for row in listings:
            if not isinstance(row, dict):
                continue
            geo, evidence = classify_geography(
                row.get("location"), row.get("work_arrangement"), row.get("source", ""),
            )
            row["geography"] = geo
            row["geography_evidence"] = evidence
            if not row.get("seniority") or row.get("seniority") not in SENIORITY_RANK:
                row["seniority"] = "unknown"
            if not row.get("seniority_evidence"):
                row["seniority_evidence"] = ""
            if not row.get("work_arrangement"):
                row["work_arrangement"] = "unknown"
            if not row.get("employment_type"):
                row["employment_type"] = "unknown"
            if "synthetic" not in row:
                row["synthetic"] = False
            if "apply_url" not in row:
                row["apply_url"] = row.get("url") or None
    snapshot["schema_version"] = SNAPSHOT_SCHEMA
    snapshot["geography_note"] = (
        "Reclassified from stored source fields under schema v2. Regional labels "
        "such as Worldwide, Global, Asia or APAC were not treated as India eligibility."
    )
    return snapshot


@lru_cache(maxsize=1)
def load_snapshot() -> dict:
    if not DATA.exists():
        return {"retrieved_at": None, "count": 0, "listings": [], "errors": ["snapshot missing"]}
    return _migrate_snapshot(json.loads(DATA.read_text(encoding="utf-8")))


def _age_days(retrieved_at: str | None) -> int | None:
    if not retrieved_at:
        return None
    try:
        then = dt.datetime.fromisoformat(retrieved_at.replace("Z", "+00:00"))
        now = dt.datetime.now(dt.timezone.utc)
        return max(0, (now - then).days)
    except Exception:
        return None


def family_for(target: str) -> str:
    return target if target in FAMILY_PATTERNS else "sde"


def _row_text(row: dict) -> str:
    return " ".join([row.get("title", ""), row.get("description", ""), " ".join(row.get("tags") or [])])


def _family_rows(target: str) -> tuple[list[dict], list[dict]]:
    listings = load_snapshot().get("listings", [])
    pattern = re.compile(FAMILY_PATTERNS[family_for(target)], re.I)
    return listings, [row for row in listings if pattern.search(row.get("title", ""))]


def snapshot_freshness(snapshot: dict | None = None) -> dict:
    """Age and staleness of the dated snapshot. Stale is never hidden."""
    snap = snapshot if snapshot is not None else load_snapshot()
    age = _age_days(snap.get("retrieved_at"))
    stale = age is not None and age > STALE_DAYS or age is None
    reason = ""
    if age is None:
        reason = "Snapshot has no readable retrieval timestamp, so demand cannot be called current."
    elif stale:
        reason = f"Snapshot is {age} days old (freshness window {STALE_DAYS} days)."
    return {"age_days": age, "stale": bool(stale), "stale_reason": reason, "freshness_window_days": STALE_DAYS}


def select_sample(target: str, include_synthetic: bool = True) -> tuple[list[dict], str, str, dict]:
    """Pick an early-career role-family sample.

    Fresher and junior listings plus unclassified titles are included; `mid`,
    `senior` and lead/manager roles are excluded. Unclassified rows keep their
    `unknown` seniority and are reported separately, so the result is an
    expanded early-career comparison, not a verified entry-level benchmark.
    India first, then an explicitly labelled international fallback. When the
    pool is too small the answer is `insufficient`, never a relaxed mix.
    """
    _, family_rows = _family_rows(target)
    if not include_synthetic:
        family_rows = [row for row in family_rows if not row.get("synthetic")]
    if target == "govt":
        return [], "not_applicable", "Government exam preparation; job listings do not apply", {
            "family_rows": 0, "early_career_rows": 0, "benchmark_rows": 0,
            "seniority_mix": {"fresher": 0, "junior": 0, "unknown": 0},
            "excluded_seniority": {"mid": 0, "senior": 0},
            "real_rows": 0, "synthetic_rows": 0,
            "excluded_geography_unconfirmed": 0,
        }
    early = [row for row in family_rows if is_early_career(row)]
    india = [row for row in early
             if row.get("geography") in ("india_based", "india_eligible_remote")]
    india_based = sum(1 for row in india if row.get("geography") == "india_based")
    international_remote = [row for row in early
                            if row.get("geography") == "international_only"
                            and row.get("work_arrangement") == "remote"]
    if len(india) >= 3:
        pool, kind = india, "india"
        label = ("India-based roles" if india_based == len(india)
                 else f"{india_based} India-based and {len(india) - india_based} India-eligible remote roles")
    elif len(international_remote) >= 3:
        pool, kind = international_remote, "international_fallback"
        label = "International remote roles (fallback: no India early-career sample)"
    else:
        pool, kind = [], "insufficient"
        label = "No reliable early-career role-family sample in the dated snapshot"

    seniority_mix = {
        name: sum(1 for row in pool if row.get("seniority") == name)
        for name in ("fresher", "junior", "unknown")
    }
    stats = {
        "family_rows": len(family_rows),
        "early_career_rows": len(early),
        "benchmark_rows": len(pool),
        "seniority_mix": seniority_mix,
        "unclassified_rows": seniority_mix["unknown"],
        "excluded_seniority": {
            name: sum(1 for row in family_rows if row.get("seniority") == name)
            for name in ("mid", "senior")
        },
        "real_rows": sum(1 for row in pool if not row.get("synthetic")),
        "synthetic_rows": sum(1 for row in pool if row.get("synthetic")),
        "excluded_geography_unconfirmed": sum(
            1 for row in early
            if row.get("geography") in ("remote_eligibility_unknown", "unknown")
        ),
        "india_rows": len(india),
        "india_based_rows": india_based,
        "international_remote_rows": len(international_remote),
    }
    return pool, kind, label, stats


@lru_cache(maxsize=16)
def requirements_for(target: str, include_synthetic: bool = True) -> dict:
    """Build source-backed requirement sets for one target from the snapshot.

    "Required" is only used when listing text explicitly says so. A skill that
    is merely common is labelled "frequent", never mandatory.
    """
    snapshot = load_snapshot()
    pool, scope_kind, scope_label, stats = select_sample(target, include_synthetic)
    spec = BASELINE.get(target) or BASELINE["sde"]
    goals = spec["goals"]

    hits: dict[str, dict] = {}
    for row in pool:
        text = _row_text(row)
        for mention in extract_mentions(text):
            concept_id = mention["conceptId"]
            kind = mention["kind"]
            bucket = hits.setdefault(concept_id, {
                "conceptId": concept_id,
                "label": mention["label"],
                "mentions": 0,
                "required": 0,
                "preferred": 0,
                "required_real": 0,
                "required_synthetic": 0,
                "preferred_real": 0,
                "preferred_synthetic": 0,
                "real": 0,
                "synthetic": 0,
                "unknown_seniority": 0,
                "sources": [],
            })
            bucket["mentions"] += 1
            if row.get("synthetic"):
                bucket["synthetic"] += 1
            else:
                bucket["real"] += 1
            if row.get("seniority") == "unknown":
                bucket["unknown_seniority"] += 1
            if kind == "explicit_required":
                bucket["required"] += 1
                bucket["required_synthetic" if row.get("synthetic") else "required_real"] += 1
            elif kind == "explicit_preferred":
                bucket["preferred"] += 1
                bucket["preferred_synthetic" if row.get("synthetic") else "preferred_real"] += 1
            if len(bucket["sources"]) < 3:
                bucket["sources"].append({
                    "title": row.get("title", ""),
                    "company": row.get("company", ""),
                    "url": row.get("url", ""),
                    "apply_url": row.get("apply_url"),
                    "synthetic": bool(row.get("synthetic")),
                    "scenario_note": row.get("scenario_note", ""),
                    "location": row.get("location", ""),
                    "source": row.get("source", ""),
                    "geography": row.get("geography", ""),
                    "seniority": row.get("seniority", ""),
                    "employment_type": row.get("employment_type", ""),
                    "snippet": _snippet(text, mention["start"], mention["end"]),
                    "classification": kind,
                })

    n = max(1, len(pool))
    required, preferred, frequent, mentioned = [], [], [], []
    req_min = max(1, math.ceil(0.15 * n))
    for concept_id, item in hits.items():
        share = round(item["mentions"] / n, 3)
        source_type = ("mixed" if item["real"] and item["synthetic"]
                       else "synthetic_demo" if item["synthetic"] else "listing")
        unknown_share = item["unknown_seniority"] / max(1, item["mentions"])
        penalty = round(1 - 0.25 * unknown_share, 3)
        provenance = {
            "sourceType": source_type,
            "realListings": item["real"],
            "syntheticListings": item["synthetic"],
            "unknownSeniority": item["unknown_seniority"],
            "illustrative": item["synthetic"] > 0,
            "confidenceBasis": ("reduced for unclassified seniority" if item["unknown_seniority"] else "source seniority"),
        }
        row = {
            "conceptId": concept_id,
            "label": item["label"],
            "share": share,
            "mentions": item["mentions"],
            "required": item["required"],
            "preferred": item["preferred"],
            "requiredReal": item["required_real"],
            "requiredSynthetic": item["required_synthetic"],
            "preferredReal": item["preferred_real"],
            "preferredSynthetic": item["preferred_synthetic"],
            "listings": len(pool),
            "goal": goals.get(concept_id, 75),
            "sources": item["sources"],
            **provenance,
        }
        if item["required"] >= req_min:
            row.update(requirement="required", classification="explicit_required",
                       confidence=round(min(0.95, 0.55 + 0.4 * share) * penalty, 2),
                       evidence=f"{item['required']} listing(s) explicitly mark it required or must-have: "
                                f"{item['required_real']} real + {item['required_synthetic']} demo scenarios.")
            required.append(row)
        elif item["preferred"] >= 1:
            row.update(requirement="preferred", classification="explicit_preferred",
                       confidence=round(0.6 * penalty, 2),
                       evidence=f"{item['preferred']} listing(s) explicitly mark it preferred or a plus: "
                                f"{item['preferred_real']} real + {item['preferred_synthetic']} demo scenarios.")
            preferred.append(row)
        elif share >= 0.35:
            row.update(requirement="frequent", classification="frequently_mentioned",
                       confidence=round((0.35 + 0.4 * share) * penalty, 2),
                       evidence=f"Mentioned in {item['mentions']} of {n} listings "
                                f"({item['real']} real, {item['synthetic']} demo); no explicit requirement wording.")
            frequent.append(row)
        elif item["mentions"] >= 2:
            row.update(requirement="mentioned", classification="mentioned", confidence=round(0.3 * penalty, 2),
                       evidence=f"Mentioned in {item['mentions']} listings ({item['real']} real, "
                                f"{item['synthetic']} demo); too rare to rank.")
            mentioned.append(row)

    for group, cap in ((required, 7), (preferred, 4), (frequent, 5), (mentioned, 8)):
        group.sort(key=lambda r: (-r["mentions"], r["label"]))
        del group[cap:]

    # Baselines are product assumptions, never derived from a listing.
    present = {r["conceptId"] for r in required + preferred + frequent}
    baseline = []
    for concept_id, goal in goals.items():
        baseline.append({
            "conceptId": concept_id,
            "label": LEXICON.get(concept_id, {}).get("label", concept_id),
            "goal": goal,
            "requirement": "baseline",
            "sourceType": "platform assumption",
            "note": "Not found in the listing sample; kept as a labelled platform baseline, not a market claim.",
            **({"inListingSample": True} if concept_id in present else {}),
        })

    # Counts are reported over the whole role family, then the benchmark subset,
    # so exclusions are visible instead of hidden inside a single total.
    _, family_rows = _family_rows(target)
    if not include_synthetic:
        family_rows = [row for row in family_rows if not row.get("synthetic")]
    geo_counts = {geo: 0 for geo in GEOGRAPHIES}
    for row in family_rows:
        geo = row.get("geography") or "unknown"
        geo_counts[geo] = geo_counts.get(geo, 0) + 1
    seniority_counts = {}
    for row in family_rows:
        seniority_counts[row.get("seniority", "unknown")] = seniority_counts.get(row.get("seniority", "unknown"), 0) + 1

    freshness = snapshot_freshness(snapshot)
    india_based = geo_counts.get("india_based", 0)
    employment_counts = {}
    for row in pool:
        kind = row.get("employment_type") or "unknown"
        employment_counts[kind] = employment_counts.get(kind, 0) + 1
    notes = [
        "Labels come from listing wording: required/must-have is distinct from preferred, and keyword frequency alone is 'frequently mentioned'.",
        "The benchmark is an expanded early-career sample: fresher, junior and unclassified titles. Mid, senior and lead roles are excluded, and unclassified rows keep their status and lower confidence.",
        "Remote is a work arrangement, not proof that an India-based applicant is eligible.",
        "This is an illustrative pattern, not a market-demand statistic.",
    ]
    if india_based == 0:
        notes.append("This dated sample contains 0 India-based listings; India-eligible or unconfirmed remote roles are shown separately.")
    if scope_kind == "international_fallback":
        notes.append("No India early-career role-family sample was large enough, so requirements come from international remote "
                     "early-career roles and are labelled as a fallback, not India-specific demand.")
    if scope_kind == "not_applicable":
        notes.append("This target is an exam track, not a job listing sample; only platform baselines apply.")
    if scope_kind == "insufficient":
        notes.append("No reliable early-career role-family sample was available; only platform baselines remain.")
    if stats.get("synthetic_rows"):
        notes.append(f"{stats['synthetic_rows']} of {len(pool)} benchmark rows are labelled synthetic demo scenarios; "
                     "they illustrate the workflow and are not vacancies or market evidence.")
    if freshness["stale"]:
        notes.append(f"{freshness['stale_reason']} Treat any listing vocabulary as a labelled historical fallback, not current hiring demand.")
    if len(pool) < 5:
        notes.append("The benchmark sample is small; frequencies are indicative only.")

    audit = {
        "candidate_listings": len(family_rows),
        "benchmark_listings": len(pool),
        "real_benchmark_listings": stats.get("real_rows", 0),
        "synthetic_benchmark_listings": stats.get("synthetic_rows", 0),
        "seniority_mix": stats.get("seniority_mix", {}),
        "geography_counts": geo_counts,
        "seniority_counts": seniority_counts,
        "employment_type_counts": employment_counts,
        "excluded_seniority": stats.get("excluded_seniority", {}),
        "excluded_geography_unconfirmed": stats.get("excluded_geography_unconfirmed", 0),
        "age_days": freshness["age_days"],
        "stale": freshness["stale"],
        "freshness_window_days": freshness["freshness_window_days"],
        "retrieved_at": snapshot.get("retrieved_at"),
        "sources": snapshot.get("attribution", ""),
        "collector_errors": snapshot.get("errors", []),
    }

    return {
        "target": target,
        "label": spec["label"],
        "market": "India",
        "statistic_kind": "illustrative_pattern",
        "not_market_demand": True,
        "data_mode": snapshot.get("data_mode", "real"),
        "data_scope": "demo" if include_synthetic else "real",
        "real_benchmark_listings": stats.get("real_rows", 0),
        "synthetic_benchmark_listings": stats.get("synthetic_rows", 0),
        "benchmark_seniority_mix": stats.get("seniority_mix", {}),
        "synthetic_note": snapshot.get("synthetic_note", ""),
        "scope": scope_label,
        "scope_kind": scope_kind,
        "scope_note": " ".join(notes),
        "listings_considered": len(pool),
        "benchmark_listings": len(pool),
        "candidate_listings": len(family_rows),
        "sample_size_warning": len(pool) < 5,
        "sample_stats": stats,
        "audit": audit,
        "geography_counts": geo_counts,
        "seniority_counts": seniority_counts,
        "retrieved_at": snapshot.get("retrieved_at"),
        "age_days": freshness["age_days"],
        "stale": freshness["stale"],
        "stale_reason": freshness["stale_reason"],
        "freshness_window_days": freshness["freshness_window_days"],
        "method": "Deterministic, sentence-aware lexicon extraction over dated listing text. Every requirement names its source; real rows link out, synthetic rows are labelled demo scenarios.",
        "required": required,
        "preferred": preferred,
        "frequent": frequent,
        "mentioned": mentioned,
        "baseline": baseline,
        "attribution": snapshot.get("attribution", ""),
        "errors": snapshot.get("errors", []),
    }


VERIFIED_EVIDENCE = {"platform_assessed", "project_evidence", "mentor_verified"}
CREDENTIAL_EVIDENCE = {"credential_verified"}


def _evidence_status(concept: dict, goal: int) -> tuple[str, str]:
    """Separate mastery from evidence strength.

    High mastery alone is not "strong" if the only records are self-reported.
    A credential raises confidence in a claim; it does not prove a skill level,
    so it never turns a low-mastery concept into a strong one.
    """
    mastery = int(concept.get("mastery") or 0)
    attempts = int(concept.get("attempts") or 0)
    evidence = [e for e in (concept.get("evidence") or []) if isinstance(e, dict)]
    verified = [e for e in evidence if e.get("type") in VERIFIED_EVIDENCE]
    credentials = [e for e in evidence if e.get("type") in CREDENTIAL_EVIDENCE]
    claims = [e for e in evidence if e.get("type") in DENY_EVIDENCE]
    if attempts == 0 and not verified and not credentials:
        return "unknown", "No evidence yet. Unknown is not the same as unable."
    # A practice-counted mastery with an empty ledger is platform-backed. Once
    # the ledger exists, only verified records can make it strong.
    practice_backed = attempts > 0 and not evidence
    if mastery >= max(75, goal) and (verified or practice_backed):
        return "strong", (f"Mastery {mastery}/100 from {attempts} practice check(s), with "
                          f"{len(verified)} verified evidence record(s).")
    if mastery >= max(75, goal):
        return "partial", (f"Mastery {mastery}/100 is high, but the ledger has only claim or credential "
                           f"records ({len(claims)} claim(s), {len(credentials)} credential(s)); add a "
                           "platform assessment or project record before calling it strong.")
    if mastery >= 40:
        return "partial", f"Mastery {mastery}/100, some evidence but below the goal of {goal}."
    return "gap", f"Mastery {mastery}/100, an early priority, not a verdict."


def _source_type(real: int, synthetic: int) -> str:
    return "mixed" if real and synthetic else "synthetic_demo" if synthetic else "listing"


def match_profile(target: str, concepts: dict, include_synthetic: bool = True) -> dict:
    reqs = requirements_for(target, include_synthetic)
    merged: dict[str, dict] = {}
    order = {group: i for i, group in enumerate(GROUPS)}
    for group in GROUPS:
        weight = WEIGHTS[group]
        for req in reqs[group]:
            goal = max(int(req.get("goal") or 0), 75)
            existing = merged.get(req["conceptId"])
            if existing:
                existing["sources"] = (existing.get("sources") or []) + [
                    s for s in req.get("sources", []) if s not in (existing.get("sources") or [])
                ][:3]
                existing["goal"] = max(existing["goal"], goal)
                existing["realListings"] = existing.get("realListings", 0) + req.get("realListings", 0)
                existing["syntheticListings"] = existing.get("syntheticListings", 0) + req.get("syntheticListings", 0)
                existing["sourceType"] = _source_type(existing["realListings"], existing["syntheticListings"])
                existing["illustrative"] = existing.get("illustrative", False) or req.get("illustrative", False)
                continue
            merged[req["conceptId"]] = {
                "conceptId": req["conceptId"],
                "label": req["label"],
                "requirement": group,
                "goal": goal,
                "sources": list(req.get("sources", [])),
                "sourceType": req.get("sourceType"),
                "realListings": req.get("realListings", 0),
                "syntheticListings": req.get("syntheticListings", 0),
                "illustrative": req.get("illustrative", False),
                "confidence": req.get("confidence"),
                "_weight": weight,
            }
    rows, counts = [], {"strong": 0, "partial": 0, "gap": 0, "unknown": 0}
    weighted, weight_total = 0.0, 0.0
    for concept_id, base in merged.items():
        group = base["requirement"]
        weight = base["_weight"]
        concept = concepts.get(concept_id, {})
        status, why = _evidence_status(concept, base["goal"])
        counts[status] += 1
        value = {"strong": 1.0, "partial": 0.5, "gap": 0.0, "unknown": 0.0}[status]
        weighted += value * weight
        weight_total += weight
        rows.append({
            "conceptId": concept_id,
            "label": base["label"],
            "requirement": group,
            "status": status,
            "mastery": int(concept.get("mastery") or 0),
            "goal": base["goal"],
            "why": why,
            "sources": base["sources"][:3],
            "sourceType": base["sourceType"],
            "realListings": base.get("realListings", 0),
            "syntheticListings": base.get("syntheticListings", 0),
            "illustrative": base.get("illustrative", False),
            "sourceConfidence": base.get("confidence"),
        })
    rows.sort(key=lambda r: ({"gap": 0, "unknown": 1, "partial": 2, "strong": 3}[r["status"]],
                             order[r["requirement"]], r["label"]))
    score = round(100 * weighted / weight_total) if weight_total else 0
    return {
        "score": score,
        "counts": counts,
        "rows": rows,
        "scope": reqs.get("scope"),
        "scope_kind": reqs.get("scope_kind"),
        "sample_stats": reqs.get("sample_stats"),
        "data_mode": reqs.get("data_mode"),
        "data_scope": reqs.get("data_scope"),
        "statistic_kind": reqs.get("statistic_kind"),
        "not_market_demand": reqs.get("not_market_demand"),
        "real_benchmark_listings": reqs.get("real_benchmark_listings"),
        "synthetic_benchmark_listings": reqs.get("synthetic_benchmark_listings"),
        "note": "This is evidence coverage against stated requirements, not a probability of being hired. "
                "Missing evidence is shown as unknown, never as inability.",
    }


def _depth(concept_id: str, seen: set | None = None) -> int:
    seen = seen or set()
    if concept_id in seen:
        return 0
    seen.add(concept_id)
    prereqs = PREREQS.get(concept_id, [])
    return 1 + max((_depth(p, seen) for p in prereqs), default=-1) if prereqs else 0


STEP_SOURCE_FIELDS = (
    "title", "company", "url", "apply_url", "synthetic", "scenario_note",
    "location", "source", "seniority", "employment_type", "snippet", "classification",
)


def _step_sources(sources) -> list[dict]:
    """Keep real links and internal demo metadata without inventing a URL."""
    out = []
    for src in sources or []:
        if not isinstance(src, dict):
            continue
        item = {key: src[key] for key in STEP_SOURCE_FIELDS if key in src}
        if item.get("synthetic"):
            item["url"] = ""
            item["apply_url"] = None
        elif not item.get("url"):
            continue
        out.append(item)
    return out[:3]


def build_plan(target: str, concepts: dict, hours_per_week: float = 6.0,
               include_synthetic: bool = True) -> dict:
    match = match_profile(target, concepts, include_synthetic)
    goals = {row["conceptId"]: row["goal"] for row in match["rows"]}
    required_ids = {
        row["conceptId"] for row in match["rows"]
        if row["requirement"] == "required" and row["status"] in ("gap", "unknown")
    }
    chain = set(required_ids)
    frontier = list(required_ids)
    while frontier:
        concept = frontier.pop()
        for prereq in PREREQS.get(concept, []):
            if prereq not in chain:
                chain.add(prereq)
                frontier.append(prereq)
    steps = []
    for row in match["rows"]:
        if row["mastery"] >= row["goal"]:
            continue
        mastery = row["mastery"]
        goal = row["goal"]
        gap = max(0, goal - mastery)
        pace = max(0.5, min(20.0, float(hours_per_week or 6))) / 6.0
        weeks = max(1, math.ceil(gap / (15 * pace))) if gap else 1
        action, tab = ACTIONS.get(row["conceptId"], ("Practise this topic in Academics.", "academics"))
        steps.append({
            "conceptId": row["conceptId"],
            "label": row["label"],
            "mastery": mastery,
            "goal": goal,
            "gap": gap,
            "status": row["status"],
            "requirement": row["requirement"],
            "sourceType": row.get("sourceType"),
            "realListings": row.get("realListings", 0),
            "syntheticListings": row.get("syntheticListings", 0),
            "illustrative": row.get("illustrative", False),
            "weeks": weeks,
            "action": action,
            "tab": tab,
            "deepLink": f"{tab}?concept={row['conceptId']}",
            "objective": f"Raise {row['label']} from {mastery} to {goal} on an assessed task.",
            "expected_output": (f"One completed {row['label']} practice set plus two lines on what you can now do."
                                if tab == "academics" else
                                f"One spoken or typed {row['label']} answer with a recorded rubric score."),
            "completion_check": (f"A platform-assessed {row['label']} result updates mastery and appends evidence. "
                                 "Re-run to compare."
                                 if tab == "academics" else
                                 f"A scored Interview answer writes platform evidence for {row['label']}. Re-run to compare."),
            "sources": _step_sources(row.get("sources")),
            "why": ("Foundation the required skills depend on." if _depth(row["conceptId"]) == 0
                    else "Prerequisite for a higher-level requirement in this target."),
            "depth": _depth(row["conceptId"]),
        })
    # Include unmet prerequisites that are not themselves listed requirements.
    present_ids = {s["conceptId"] for s in steps}
    for concept_id in sorted(chain):
        if concept_id in present_ids or concept_id in goals:
            continue
        concept = concepts.get(concept_id, {})
        mastery = int(concept.get("mastery") or 0)
        if mastery >= 70:
            continue
        action, tab = ACTIONS.get(concept_id, ("Practise this topic in Academics.", "academics"))
        steps.append({
            "conceptId": concept_id,
            "label": LEXICON.get(concept_id, {}).get("label", concept_id),
            "mastery": mastery,
            "goal": 70,
            "gap": max(0, 70 - mastery),
            "status": "gap" if mastery < 40 else "partial",
            "requirement": "prerequisite",
            "sourceType": "prerequisite",
            "realListings": 0,
            "syntheticListings": 0,
            "illustrative": False,
            "weeks": max(1, math.ceil(max(0, 70 - mastery) / (15 * (max(0.5, min(20.0, float(hours_per_week or 6))) / 6.0)))),
            "action": action,
            "tab": tab,
            "deepLink": f"{tab}?concept={concept_id}",
            "objective": f"Build the prerequisite {LEXICON.get(concept_id, {}).get('label', concept_id)} to 70.",
            "expected_output": (f"One completed {LEXICON.get(concept_id, {}).get('label', concept_id)} practice set "
                                "plus a short written explanation."),
            "completion_check": (f"A platform-assessed result updates {LEXICON.get(concept_id, {}).get('label', concept_id)} "
                                 "and appends evidence. Re-run to compare."),
            "sources": [],
            "why": "Unlocks a listed requirement through the prerequisite chain.",
            "depth": _depth(concept_id),
        })
    steps.sort(key=lambda s: (s["conceptId"] not in chain, s["depth"],
                              GROUPS.index(s["requirement"]) if s["requirement"] in GROUPS else len(GROUPS),
                              -s["gap"], s["label"]))
    for i, step in enumerate(steps, 1):
        step["order"] = i
    return {
        "steps": steps,
        "total_weeks": sum(s["weeks"] for s in steps),
        "hours_per_week": hours_per_week,
        "data_mode": match.get("data_mode"),
        "data_scope": match.get("data_scope"),
        "statistic_kind": match.get("statistic_kind"),
        "not_market_demand": match.get("not_market_demand"),
        "real_benchmark_listings": match.get("real_benchmark_listings"),
        "synthetic_benchmark_listings": match.get("synthetic_benchmark_listings"),
        "estimate_note": "Time estimates are rough planning aids (about 15 mastery points per focused week at 6 h/week), "
                         "not promises. They should be recalibrated with real completion data.",
        "replan_note": "Re-run after each assessment or new evidence. Only evidence-backed changes should move a step.",
        "goals": goals,
    }


def practice_activity(target: str, concept_id: str | None = None, concepts: dict | None = None) -> dict:
    if not concept_id and concepts:
        match = match_profile(target, concepts)
        candidates = [r for r in match["rows"]
                      if r["status"] in ("gap", "unknown") and r["requirement"] == "required"]
        if not candidates:
            candidates = [r for r in match["rows"] if r["status"] in ("gap", "unknown")]
        concept_id = candidates[0]["conceptId"] if candidates else (match["rows"][0]["conceptId"] if match["rows"] else "python")
    concept_id = concept_id or "python"
    action, tab = ACTIONS.get(concept_id, ("Practise this topic in Academics.", "academics"))
    return {
        "conceptId": concept_id,
        "label": LEXICON.get(concept_id, {}).get("label", concept_id),
        "tab": tab,
        "activity": action,
        "deepLink": f"{tab}?concept={concept_id}",
        "note": "Practice updates the skill graph only when the platform records an assessed result.",
    }


def _posted_age_days(value: str | None) -> int | None:
    text = str(value or "").strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%a, %d %b %Y %H:%M:%S %z"):
        try:
            then = dt.datetime.strptime(text[:len("Wed, 10 Dec 2025 08:00:00 +0000")], fmt)
            break
        except Exception:
            continue
    else:
        return None
    now = dt.datetime.now(then.tzinfo) if then.tzinfo else dt.datetime.now()
    return max(0, (now - then).days)


def audit_snapshot() -> dict:
    """Machine-readable health check for the dated job snapshot.

    This is an audit, not a market claim: it reports what was captured, which
    buckets are empty, whether senior titles were separated, and how stale the
    listings are.
    """
    snapshot = load_snapshot()
    listings = snapshot.get("listings", [])
    now_age = _age_days(snapshot.get("retrieved_at"))

    def count(key: str) -> dict:
        out: dict[str, int] = {}
        for row in listings:
            value = str(row.get(key) or "unknown")
            out[value] = out.get(value, 0) + 1
        return dict(sorted(out.items(), key=lambda kv: (-kv[1], kv[0])))

    families = {}
    for target in BASELINE:
        _, family_rows = _family_rows(target)
        families[target] = {
            "family_rows": len(family_rows),
            "geography": {
                geo: sum(1 for r in family_rows if r.get("geography") == geo)
                for geo in GEOGRAPHIES
            },
            "seniority": {
                level: sum(1 for r in family_rows if r.get("seniority") == level)
                for level in SENIORITY_RANK
            },
            "sample": select_sample(target)[1:],
        }

    ages = [_posted_age_days(row.get("date_posted")) for row in listings]
    ages = [a for a in ages if a is not None]
    freshness = {
        "undated": sum(1 for row in listings if not row.get("date_posted")),
        "within_7_days": sum(1 for a in ages if a <= 7),
        "within_30_days": sum(1 for a in ages if a <= 30),
        "older_than_45_days": sum(1 for a in ages if a > STALE_DAYS),
    }

    senior_titles = [
        row.get("title", "") for row in listings
        if re.search(r"\bsenior\b|\bsr\.?\b|\blead\b|principal|staff\b|director|head of",
                     row.get("title", ""), re.I)
        and row.get("seniority") != "senior"
    ]

    label_counts = {}
    for target in BASELINE:
        reqs = requirements_for(target)
        label_counts[target] = {
            "scope_kind": reqs["scope_kind"],
            "listings_considered": reqs["listings_considered"],
            **{group: len(reqs[group]) for group in GROUPS},
            "explicit_required": sum(1 for r in reqs["required"] if r.get("classification") == "explicit_required"),
            "explicit_preferred": sum(1 for r in reqs["preferred"] if r.get("classification") == "explicit_preferred"),
            "frequently_mentioned": sum(1 for r in reqs["frequent"] if r.get("classification") == "frequently_mentioned"),
        }

    return {
        "retrieved_at": snapshot.get("retrieved_at"),
        "age_days": now_age,
        "count": len(listings),
        "errors": snapshot.get("errors", []),
        "by_source": count("source"),
        "by_geography": count("geography"),
        "by_seniority": count("seniority"),
        "by_arrangement": count("work_arrangement"),
        "by_family": families,
        "freshness": freshness,
        "senior_titles_not_classified_senior": senior_titles,
        "label_counts": label_counts,
        "warnings": [
            "No India-based listings captured; do not present remote vocabulary as India-based demand."
            if count("geography").get("india_based", 0) == 0 else "",
            f"{len(senior_titles)} senior-title listing(s) were not classified as senior." if senior_titles else "",
        ],
    }


def freshness_note(reqs: dict) -> str:
    age = reqs.get("age_days")
    if age is None:
        return "Snapshot date unavailable; treat sources as potentially stale."
    if age <= 7:
        return f"Snapshot is {age} day(s) old."
    if age <= 30:
        return f"Snapshot is {age} days old; recheck listings before applying."
    return f"Snapshot is {age} days old and may be stale; refresh before relying on it."


def main() -> None:
    """Print a readable snapshot audit. Run: python job_intel.py"""
    report = audit_snapshot()
    print(f"snapshot: {report['retrieved_at']} ({report['age_days']} day(s) old), {report['count']} listings")
    for key in ("by_source", "by_geography", "by_seniority", "by_arrangement", "freshness"):
        print(f"{key}: {report[key]}")
    print("errors:", report["errors"])
    for target, data in report["by_family"].items():
        kind, label, stats = data["sample"]
        print(f"{target}: family={data['family_rows']} kind={kind} pool={stats['pool']} "
              f"india={stats['india_rows']} senior_excluded={stats['excluded_senior']}  {label}")
    print("label counts:")
    for target, data in report["label_counts"].items():
        print(" ", target, data)
    for warning in [w for w in report["warnings"] if w]:
        print("warning:", warning)
    if report["senior_titles_not_classified_senior"]:
        print("senior titles not classified as senior:")
        for title in report["senior_titles_not_classified_senior"]:
            print("  -", title)


if __name__ == "__main__":
    main()
