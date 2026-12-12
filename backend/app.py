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
from pydantic import BaseModel, Field

ARTIFACTS = Path(__file__).parent / "artifacts"
MODEL_PATH = ARTIFACTS / "model.joblib"
METRICS_PATH = ARTIFACTS / "metrics.json"
COHORT_PATH = ARTIFACTS / "cohort.csv"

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


@app.get("/cohort-summary")
def cohort_summary():
    if _cohort.empty:
        raise HTTPException(503, "cohort.csv missing — run train_model.py")
    return {
        "n_students": int(len(_cohort)),
        "at_risk_rate": round(float(_cohort["at_risk"].mean()), 4),
        "feature_means": {c: round(float(_cohort[c].mean()), 2) for c in FEATURES},
        "feature_importances": _metrics.get("feature_importances", {}),
        "holdout_auc": _metrics.get("holdout_auc"),
        "holdout_accuracy": _metrics.get("holdout_accuracy"),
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
    return {"chars": len(text), "text_preview": text[:4000]}
