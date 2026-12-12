# LearningCurve

**One skill graph that learns from seven features** — admission → academics → placement.

AI/ML platform for the SVC AI/ML Buildathon (Education & Career Intelligence):
AI Admission Assistant · Smart Student Management · Student Performance Prediction ·
AI Resume Analyzer · Career Recommendation Engine · Personalized Learning Path ·
AI Interview Preparation.

## Status

Hackathon build in progress (solo). ML core v1 trained and verified:
XGBoost academic-risk model, holdout AUC 0.880 on disclosed synthetic cohort
(`backend/artifacts/metrics.json`). Placement-probability spike (Model 2) in
`backend/experiments/` — deduped AUC 0.872 on the Indian engineering placement set.

## Run locally

Backend (Python 3.13 venv — system 3.15 lacks ML wheels):

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe train_model.py
.\.venv\Scripts\uvicorn app:app --port 8000
```

Frontend:

```powershell
cd frontend
npm install
npm run dev   # http://localhost:5173
```

## Layout

- `backend/` — FastAPI ML API (`/predict`, `/health`, `/cohort-summary`, `/extract-resume`) + XGBoost training
- `frontend/` — React + Vite app (skill graph, prediction panel)
- `backend/experiments/` — placement-model spike (downloads data at runtime, bundles none)

## Honesty notes

Model 1 is trained on a disclosed synthetic cohort calibrated to Indian aggregates;
the feature schema is drop-in compatible with institutional data. See
`backend/train_model.py` docstring. Dataset licences are being verified before
any external CSV is bundled.
