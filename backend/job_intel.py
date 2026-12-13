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

DENY_EVIDENCE = {"self_reported", "resume_claim", "credential_verified"}


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _snippet(text: str, start: int, end: int, width: int = 180) -> str:
    lo = max(0, start - width // 2)
    return _norm(text[lo:end + width // 2])[:220]


@lru_cache(maxsize=1)
def load_snapshot() -> dict:
    if not DATA.exists():
        return {"retrieved_at": None, "count": 0, "listings": [], "errors": ["snapshot missing"]}
    return json.loads(DATA.read_text(encoding="utf-8"))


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


@lru_cache(maxsize=8)
def requirements_for(target: str) -> dict:
    """Build source-backed requirement sets for one target from the snapshot."""
    snapshot = load_snapshot()
    listings = snapshot.get("listings", [])
    family = family_for(target)
    pattern = re.compile(FAMILY_PATTERNS[family], re.I)
    pool = [row for row in listings if pattern.search(row.get("title", ""))]
    scope = "role-family listings"
    if len(pool) < 3:
        pool = listings
        scope = "all tech listings (role-family sample too small)"

    hit_counts: dict[str, int] = {}
    sources: dict[str, list] = {}
    for row in pool:
        text = " ".join([row.get("title", ""), row.get("description", ""), " ".join(row.get("tags") or [])])
        seen_in_listing = set()
        for concept_id, spec in LEXICON.items():
            for pat in spec["patterns"]:
                m = re.search(pat, text, re.I)
                if not m:
                    continue
                if concept_id not in seen_in_listing:
                    hit_counts[concept_id] = hit_counts.get(concept_id, 0) + 1
                    seen_in_listing.add(concept_id)
                if len(sources.get(concept_id, [])) < 3:
                    sources.setdefault(concept_id, []).append({
                        "title": row.get("title", ""),
                        "company": row.get("company", ""),
                        "url": row.get("url", ""),
                        "location": row.get("location", ""),
                        "snippet": _snippet(text, m.start(), m.end()),
                    })
                break

    n = max(1, len(pool))
    ranked = sorted(hit_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    essential, preferred = [], []
    for concept_id, count in ranked:
        share = round(count / n, 3)
        row = {
            "conceptId": concept_id,
            "label": LEXICON[concept_id]["label"],
            "share": share,
            "mentions": count,
            "listings": n,
            "sources": sources.get(concept_id, []),
            "sourceType": "listing",
        }
        if share >= 0.35 and len(essential) < 7:
            row["requirement"] = "essential"
            essential.append(row)
        elif count >= 2 and len(preferred) < 6:
            row["requirement"] = "preferred"
            preferred.append(row)
    present = {r["conceptId"] for r in essential + preferred}
    baseline = []
    spec = BASELINE.get(target) or BASELINE["sde"]
    for concept_id, goal in spec["goals"].items():
        baseline.append({
            "conceptId": concept_id,
            "label": LEXICON.get(concept_id, {}).get("label", concept_id),
            "goal": goal,
            "requirement": "baseline",
            "sourceType": "platform assumption",
            "note": "Not found in the listing sample; kept as a labelled platform baseline, not a market claim.",
            **({"inListingSample": True} if concept_id in present else {}),
        })
    return {
        "target": target,
        "label": spec["label"],
        "geography": "India-first, remote-friendly listings",
        "scope": scope,
        "listings_considered": n,
        "retrieved_at": snapshot.get("retrieved_at"),
        "age_days": _age_days(snapshot.get("retrieved_at")),
        "method": "Deterministic lexicon extraction over dated listing text. Every requirement links to its source listing.",
        "scope_note": "Snapshot of permitted remote job boards, not a live scrape or a claim about the whole market. "
                      "Senior/mid postings are represented, so treat shares as requirement vocabulary, not entry-level demand.",
        "essential": essential,
        "preferred": preferred,
        "baseline": baseline,
        "attribution": snapshot.get("attribution", ""),
        "errors": snapshot.get("errors", []),
    }


def _evidence_status(concept: dict, goal: int) -> tuple[str, str]:
    mastery = int(concept.get("mastery") or 0)
    attempts = int(concept.get("attempts") or 0)
    evidence = concept.get("evidence") or []
    strong_types = [e for e in evidence if e.get("type") not in DENY_EVIDENCE]
    if attempts == 0 and not strong_types:
        return "unknown", "No evidence yet. Unknown is not the same as unable."
    if mastery >= max(75, goal):
        return "strong", f"Mastery {mastery}/100 with {attempts} practice check(s) and {len(strong_types)} independent evidence record(s)."
    if mastery >= 40:
        return "partial", f"Mastery {mastery}/100, some evidence but below the goal of {goal}."
    return "gap", f"Mastery {mastery}/100, an early priority, not a verdict."


def match_profile(target: str, concepts: dict) -> dict:
    reqs = requirements_for(target)
    merged: dict[str, dict] = {}
    order = {"essential": 0, "preferred": 1, "baseline": 2}
    for group, weight in (("essential", 1.0), ("preferred", 0.5), ("baseline", 0.35)):
        for req in reqs[group]:
            concept = concepts.get(req["conceptId"], {})
            goal = max(int(req.get("goal") or 0), 75)
            existing = merged.get(req["conceptId"])
            if existing:
                existing["sources"] = (existing.get("sources") or []) + [
                    s for s in req.get("sources", []) if s not in (existing.get("sources") or [])
                ][:3]
                existing["goal"] = max(existing["goal"], goal)
                continue
            merged[req["conceptId"]] = {
                "conceptId": req["conceptId"],
                "label": req["label"],
                "requirement": group,
                "essential": group == "essential",
                "goal": goal,
                "sources": list(req.get("sources", [])),
                "sourceType": req.get("sourceType"),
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
            "essential": group == "essential",
            "status": status,
            "mastery": int(concept.get("mastery") or 0),
            "goal": base["goal"],
            "why": why,
            "sources": base["sources"][:3],
            "sourceType": base["sourceType"],
        })
    rows.sort(key=lambda r: ({"gap": 0, "unknown": 1, "partial": 2, "strong": 3}[r["status"]],
                             order[r["requirement"]], r["label"]))
    score = round(100 * weighted / weight_total) if weight_total else 0
    return {
        "score": score,
        "counts": counts,
        "rows": rows,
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


def build_plan(target: str, concepts: dict, hours_per_week: float = 6.0) -> dict:
    match = match_profile(target, concepts)
    goals = {row["conceptId"]: row["goal"] for row in match["rows"]}
    essential_ids = {
        row["conceptId"] for row in match["rows"]
        if row["requirement"] == "essential" and row["status"] in ("gap", "unknown")
    }
    chain = set(essential_ids)
    frontier = list(essential_ids)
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
            "weeks": weeks,
            "action": action,
            "tab": tab,
            "why": ("Foundation an essential requirement depends on." if _depth(row["conceptId"]) == 0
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
            "weeks": max(1, math.ceil(max(0, 70 - mastery) / (15 * (max(0.5, min(20.0, float(hours_per_week or 6))) / 6.0)))),
            "action": action,
            "tab": tab,
            "why": "Unlocks a listed requirement through the prerequisite chain.",
            "depth": _depth(concept_id),
        })
    steps.sort(key=lambda s: (s["conceptId"] not in chain, s["depth"], s["requirement"] != "essential", -s["gap"], s["label"]))
    for i, step in enumerate(steps, 1):
        step["order"] = i
    return {
        "steps": steps,
        "total_weeks": sum(s["weeks"] for s in steps),
        "hours_per_week": hours_per_week,
        "estimate_note": "Time estimates are rough planning aids (about 15 mastery points per focused week at 6 h/week), "
                         "not promises. They should be recalibrated with real completion data.",
        "replan_note": "Re-run after each assessment or new evidence. Only evidence-backed changes should move a step.",
        "goals": goals,
    }


def practice_activity(target: str, concept_id: str | None = None, concepts: dict | None = None) -> dict:
    if not concept_id and concepts:
        match = match_profile(target, concepts)
        candidates = [r for r in match["rows"] if r["status"] in ("gap", "unknown") and r["essential"]]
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


def freshness_note(reqs: dict) -> str:
    age = reqs.get("age_days")
    if age is None:
        return "Snapshot date unavailable; treat sources as potentially stale."
    if age <= 7:
        return f"Snapshot is {age} day(s) old."
    if age <= 30:
        return f"Snapshot is {age} days old; recheck listings before applying."
    return f"Snapshot is {age} days old and may be stale; refresh before relying on it."
