"""LearningCurve ML backend: XGBoost risk prediction + cohort aggregates.

Run:  uvicorn app:app --reload --port 8000     (from backend/)
Docs: http://localhost:8000/docs
"""
import json
from pathlib import Path

import joblib
import pandas as pd
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, ValidationError

ARTIFACTS = Path(__file__).parent / "artifacts"
MODEL_PATH = ARTIFACTS / "model.joblib"
METRICS_PATH = ARTIFACTS / "metrics.json"
COHORT_PATH = ARTIFACTS / "cohort.csv"
PLACEMENT_MODEL_PATH = ARTIFACTS / "placement_model.joblib"
PLACEMENT_METRICS_PATH = ARTIFACTS / "placement_metrics.json"
UCI_MODEL_PATH = ARTIFACTS / "uci_model.joblib"
UCI_METRICS_PATH = ARTIFACTS / "uci_metrics.json"

app = FastAPI(title="LearningCurve ML API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # local hackathon demo (Vite on :5173)
    allow_methods=["*"],
    allow_headers=["*"],
)

_model = joblib.load(MODEL_PATH) if MODEL_PATH.exists() else None
_metrics = json.loads(METRICS_PATH.read_text()) if METRICS_PATH.exists() else {}
FEATURES = _metrics.get("features", [])
_cohort = pd.read_csv(COHORT_PATH) if COHORT_PATH.exists() else pd.DataFrame()
_placement_model = joblib.load(PLACEMENT_MODEL_PATH) if PLACEMENT_MODEL_PATH.exists() else None
_placement_metrics = (
    json.loads(PLACEMENT_METRICS_PATH.read_text()) if PLACEMENT_METRICS_PATH.exists() else {}
)
_PLACEMENT_FEATURES = _placement_metrics.get("features", [])
_PLACEMENT_STREAMS = _placement_metrics.get("stream_categories", [])
_uci_model = joblib.load(UCI_MODEL_PATH) if UCI_MODEL_PATH.exists() else None
_uci_metrics = json.loads(UCI_METRICS_PATH.read_text()) if UCI_METRICS_PATH.exists() else {}
_UCI_FEATURES = list(_uci_metrics.get("primary", {}).get("importances", {}).keys())

# Direction of risk per feature: -1 means lower value = higher risk
_RISK_DIRECTION = {
    "prev_percent": -1, "attendance": -1, "study_hours_week": -1,
    "quiz_avg": -1, "on_time_ratio": -1, "mastery_avg": -1, "backlogs": 1,
}
_LABELS = {
    "prev_percent": "previous semester %",
    "attendance": "attendance",
    "study_hours_week": "weekly study hours",
    "quiz_avg": "quiz average",
    "on_time_ratio": "on-time assignment rate",
    "mastery_avg": "average skill mastery",
    "backlogs": "active backlogs",
}


class StudentFeatures(BaseModel):
    prev_percent: float = Field(..., ge=0, le=100)
    attendance: float = Field(..., ge=0, le=100)
    study_hours_week: float = Field(..., ge=0, le=60)
    quiz_avg: float = Field(..., ge=0, le=100)
    on_time_ratio: float = Field(..., ge=0, le=1)
    mastery_avg: float = Field(..., ge=0, le=100)
    backlogs: int = Field(..., ge=0, le=20)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_loaded": _model is not None,
        "holdout_auc": _metrics.get("holdout_auc"),
        "holdout_accuracy": _metrics.get("holdout_accuracy"),
        "placement_model_loaded": _placement_model is not None,
        "placement_holdout_auc": _placement_metrics.get("holdout_auc"),
        "uci_model_loaded": _uci_model is not None,
        "uci_holdout_auc": _uci_metrics.get("primary", {}).get("holdout_auc"),
    }


@app.post("/predict")
def predict(s: StudentFeatures):
    if _model is None:
        raise HTTPException(503, "Model not trained yet — run train_model.py")
    row = {f: getattr(s, f) for f in FEATURES}
    proba = float(_model.predict_proba(pd.DataFrame([row])[FEATURES])[0, 1])
    band = "high" if proba >= 0.65 else "medium" if proba >= 0.4 else "low"

    # Explainable drivers: standardized gap vs cohort, weighted by importance
    means, stds = _metrics.get("cohort_means", {}), _metrics.get("cohort_stds", {})
    imp = _metrics.get("feature_importances", {})
    drivers = []
    for f in FEATURES:
        if f not in means or not stds.get(f):
            continue
        z = (row[f] - means[f]) / stds[f]          # negative = below cohort avg
        risk_push = z * _RISK_DIRECTION[f]          # positive = pushing risk up
        drivers.append((risk_push * imp.get(f, 0), f, z, risk_push))
    drivers.sort(reverse=True, key=lambda t: t[0])
    top = [
        {
            "factor": _LABELS.get(f, f),
            "value": round(float(row[f]), 2),
            "cohort_mean": round(float(means[f]), 2),
            "direction": "raising risk" if rp > 0 else "lowering risk",
        }
        for _, f, _, rp in drivers[:3]
    ]
    return {"risk_probability": round(proba, 4), "risk_band": band, "top_drivers": top}


# Support-need thresholds for the Faculty view (aggregate shares only).
_SUPPORT_RULES = [
    ("attendance", "Attendance below 75%", lambda s: s < 75),
    ("quiz_avg", "Quiz average below 50", lambda s: s < 50),
    ("mastery_avg", "Skill mastery below 50", lambda s: s < 50),
    ("study_hours_week", "Under 3 study hours/week", lambda s: s < 3),
    ("on_time_ratio", "Assignments on time under 60%", lambda s: s < 0.6),
    ("backlogs", "Has at least 1 backlog", lambda s: s > 0),
]


@app.get("/cohort-summary")
def cohort_summary():
    if _cohort.empty:
        raise HTTPException(503, "cohort.csv missing — run train_model.py")
    n = int(len(_cohort))
    support = []
    for col, label, rule in _SUPPORT_RULES:
        if col not in _cohort.columns:
            continue
        count = int(rule(_cohort[col]).sum())
        support.append({
            "factor": col,
            "label": label,
            "share": round(count / n, 4) if n else 0.0,
            "count": count,
        })
    support.sort(key=lambda r: -r["share"])
    return {
        "n_students": n,
        "at_risk_rate": round(float(_cohort["at_risk"].mean()), 4),
        "feature_means": {c: round(float(_cohort[c].mean()), 2) for c in FEATURES},
        "feature_importances": _metrics.get("feature_importances", {}),
        "support_shares": support,
        "holdout_auc": _metrics.get("holdout_auc"),
        "holdout_accuracy": _metrics.get("holdout_accuracy"),
        "cohort_kind": "synthetic simulator cohort (demo structure, not a real class)",
    }


@app.get("/fairness-summary")
def fairness_summary():
    """UCI holdout fairness slices for the Faculty audit panel.

    Demographics (gender, course) were never model inputs — they appear here
    only to audit whether the model treats groups even-handedly.
    """
    if not _uci_metrics:
        raise HTTPException(503, "UCI metrics missing — run experiments/uci_spike.py")
    primary = _uci_metrics.get("primary", {})
    slices = _uci_metrics.get("slices_holdout", {})
    return {
        "dataset": "UCI Predict Students' Dropout (real, 4,424 students; Enrolled excluded from primary)",
        "note": _uci_metrics.get("note", ""),
        "primary": {
            "n": primary.get("n"),
            "holdout_auc": primary.get("holdout_auc"),
            "accuracy": primary.get("accuracy"),
            "dropout_recall": primary.get("dropout_recall"),
            "brier": primary.get("brier"),
        },
        "slices": [
            {
                "key": key,
                "kind": "gender" if key.startswith("Gender") else "course",
                "code": key.split("=", 1)[-1],
                "n": v.get("n"),
                "dropout_rate": v.get("dropout_rate"),
                "auc": v.get("auc"),
                "recall": v.get("recall"),
            }
            for key, v in slices.items()
        ],
    }


class PlacementFeatures(BaseModel):
    cgpa: float = Field(..., ge=0, le=10)
    internships: int = Field(..., ge=0, le=20)
    historyOfBacklogs: bool
    stream: str


class CounterfactualRequest(BaseModel):
    base: PlacementFeatures
    changes: dict


def _placement_row(f: PlacementFeatures) -> pd.DataFrame:
    row = {name: 0.0 for name in _PLACEMENT_FEATURES}
    if "Internships" in row:
        row["Internships"] = float(f.internships)
    if "CGPA" in row:
        row["CGPA"] = float(f.cgpa)
    if "HistoryOfBacklogs" in row:
        row["HistoryOfBacklogs"] = 1.0 if f.historyOfBacklogs else 0.0
    key = f"Stream_{f.stream}"
    if key in row:
        row[key] = 1.0
    return pd.DataFrame([row])[_PLACEMENT_FEATURES]


def _placement_probability(f: PlacementFeatures) -> float:
    return float(_placement_model.predict_proba(_placement_row(f))[0, 1])


def _placement_band(p: float) -> str:
    return "likely" if p >= 0.65 else "possible" if p >= 0.4 else "unlikely"


@app.post("/placement")
def placement(f: PlacementFeatures):
    if _placement_model is None:
        raise HTTPException(503, "Placement model not trained yet — run train_placement.py")
    proba = _placement_probability(f)
    imp = _placement_metrics.get("feature_importances", {})
    labels = {"Internships": "internships", "CGPA": "CGPA", "HistoryOfBacklogs": "backlog history"}
    row = _placement_row(f).iloc[0]
    drivers = [
        {
            "factor": labels.get(name, name.replace("Stream_", "stream: ")),
            "value": float(row[name]),
            "importance": round(float(imp.get(name, 0)), 4),
        }
        for name in sorted(imp, key=lambda n: -imp[n])[:3]
    ]
    return {
        "placement_probability": round(proba, 4),
        "placement_band": _placement_band(proba),
        "drivers": drivers,
        "model_holdout_auc": _placement_metrics.get("holdout_auc"),
    }


@app.post("/counterfactual")
def counterfactual(req: CounterfactualRequest):
    if _placement_model is None:
        raise HTTPException(503, "Placement model not trained yet — run train_placement.py")
    merged = req.base.model_dump()
    merged.update(req.changes)
    try:
        cf = PlacementFeatures(**merged)
    except ValidationError as e:
        raise HTTPException(422, str(e))
    base_p = _placement_probability(req.base)
    cf_p = _placement_probability(cf)
    base_dump = req.base.model_dump()
    applied = {k: v for k, v in merged.items() if merged[k] != base_dump.get(k)}
    return {
        "base_probability": round(base_p, 4),
        "counterfactual_probability": round(cf_p, 4),
        "delta": round(cf_p - base_p, 4),
        "applied_changes": applied,
        "base_band": _placement_band(base_p),
        "counterfactual_band": _placement_band(cf_p),
    }


def _strip_html(text: str, limit: int = 400) -> str:
    import re

    clean = re.sub(r"<[^>]+>", " ", str(text or ""))
    return re.sub(r"\s+", " ", clean).strip()[:limit]


@app.get("/jobs")
def jobs(tag: str = ""):
    """Live job listings for the Career map. Jobicy (free, no key) first,
    Arbeitnow second. Only real listings are returned — the frontend adds
    clearly-labelled synthetic demo jobs itself. Apply links always point
    at the original posting on the source site (attribution terms)."""
    import urllib.request
    import urllib.parse

    headers = {"User-Agent": "LearningCurve-hackathon/1.0"}
    results = []
    sources = []

    def fetch_json(url):
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8", "ignore"))

    # Primary: Jobicy remote jobs filtered to India.
    try:
        q = {"count": 30, "geo": "india"}
        if tag:
            q["tag"] = tag
        data = fetch_json("https://jobicy.com/api/v2/remote-jobs?" + urllib.parse.urlencode(q))
        for j in data.get("jobs", []):
            results.append({
                "id": f"jobicy-{j.get('id')}",
                "title": j.get("jobTitle", "Untitled role"),
                "company": j.get("companyName", "Unknown company"),
                "location": j.get("jobGeo") or "India (remote)",
                "url": j.get("url", ""),
                "excerpt": _strip_html(j.get("jobExcerpt") or j.get("jobDescription")),
                "tags": [t for t in [j.get("jobIndustry"), j.get("jobLevel")] if t],
                "source": "Jobicy",
                "synthetic": False,
            })
        if results:
            sources.append("Jobicy")
    except Exception:
        pass

    # Secondary: Arbeitnow, kept only when the listing is India/remote-based.
    if len(results) < 5:
        try:
            data = fetch_json("https://www.arbeitnow.com/api/job-board-api")
            kept = 0
            for j in data.get("data", []):
                loc = str(j.get("location") or "")
                if "india" not in loc.lower() and str(j.get("remote")) != "True":
                    continue
                results.append({
                    "id": f"arbeitnow-{j.get('slug')}",
                    "title": j.get("title", "Untitled role"),
                    "company": j.get("company_name", "Unknown company"),
                    "location": loc or "Remote",
                    "url": j.get("url", ""),
                    "excerpt": _strip_html(j.get("description")),
                    "tags": j.get("tags") or [],
                    "source": "Arbeitnow",
                    "synthetic": False,
                })
                kept += 1
                if kept >= 10:
                    break
            if kept:
                sources.append("Arbeitnow")
        except Exception:
            pass

    return {"jobs": results[:30], "sources_used": sources}


class RealStudentFeatures(BaseModel):
    """UCI sem-1 schema for the real-data model (prediction point: end of sem 1)."""
    admission_grade: float = Field(..., ge=0, le=200)
    prev_qual_grade: float = Field(..., ge=0, le=200)
    sem1_approved: int = Field(..., ge=0, le=60)
    sem1_enrolled: int = Field(..., ge=0, le=60)
    sem1_approved_ratio: float = Field(..., ge=0, le=1)
    sem1_grade: float = Field(..., ge=0, le=20)
    sem1_evaluations: int = Field(..., ge=0, le=100)
    sem1_without_evaluations: int = Field(..., ge=0, le=60)
    age_at_enrollment: int = Field(..., ge=16, le=80)
    tuition_up_to_date: bool
    scholarship_holder: bool


@app.post("/predict-real")
def predict_real(f: RealStudentFeatures):
    """Real-data dropout-risk model (UCI, sem-1 features only).

    Trained on 3,630 real higher-ed students (Dropout vs Graduate; Enrolled
    excluded from primary training). Holdout AUC 0.920 / CV 0.899 — see
    artifacts/uci_metrics.json. Demographics are NOT inputs.
    """
    if _uci_model is None:
        raise HTTPException(503, "UCI model not trained yet — run experiments/uci_spike.py")
    row = {
        "Admission grade": f.admission_grade,
        "Previous qualification (grade)": f.prev_qual_grade,
        "Curricular units 1st sem (approved)": float(f.sem1_approved),
        "Curricular units 1st sem (enrolled)": float(f.sem1_enrolled),
        "sem1_approved_ratio": f.sem1_approved_ratio,
        "Curricular units 1st sem (grade)": f.sem1_grade,
        "Curricular units 1st sem (evaluations)": float(f.sem1_evaluations),
        "Curricular units 1st sem (without evaluations)": float(f.sem1_without_evaluations),
        "Age at enrollment": float(f.age_at_enrollment),
        "Tuition fees up to date": 1.0 if f.tuition_up_to_date else 0.0,
        "Scholarship holder": 1.0 if f.scholarship_holder else 0.0,
    }
    proba = float(_uci_model.predict_proba(pd.DataFrame([row])[_UCI_FEATURES])[0, 1])
    imp = _uci_metrics.get("primary", {}).get("importances", {})
    labels = {
        "sem1_approved_ratio": "sem1 approved ratio",
        "Curricular units 1st sem (grade)": "sem1 grade",
        "Admission grade": "admission grade",
        "Previous qualification (grade)": "previous qualification grade",
        "Age at enrollment": "age at enrollment",
    }
    drivers = [
        {"factor": labels.get(name, name), "value": round(float(row[name]), 3),
         "importance": round(float(imp.get(name, 0)), 4)}
        for name in sorted(imp, key=lambda n: -imp[n])[:3]
    ]
    band = "high" if proba >= 0.65 else "medium" if proba >= 0.4 else "low"
    return {
        "dropout_probability": round(proba, 4),
        "risk_band": band,
        "drivers": drivers,
        "model_holdout_auc": _uci_metrics.get("primary", {}).get("holdout_auc"),
        "dataset": "UCI Predict Students Dropout (real, sem1-only)",
    }


@app.post("/extract-resume")
async def extract_resume(file: UploadFile = File(...)):
    """Minimal resume text extraction. Skill matching lives in the frontend
    vocab so claimed-vs-validated comparison happens against the live graph."""
    from pypdf import PdfReader
    import io

    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(422, "PDF only in this endpoint; paste text in the UI fallback")
    reader = PdfReader(io.BytesIO(await file.read()))
    text = "\n".join((p.extract_text() or "") for p in reader.pages)
    return {"chars": len(text), "text_preview": text[:20000]}
