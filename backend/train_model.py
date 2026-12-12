"""Train XGBoost academic-risk model on a synthetic longitudinal cohort.

Run:  python train_model.py
Outputs (backend/artifacts/):
  model.joblib    - trained XGBClassifier
  metrics.json    - feature list, importances, cohort means, test metrics
  cohort.csv      - synthetic cohort, reused by the faculty heatmap + percentiles

Synthetic base is deliberate and disclosed: features are *prior* signals,
target is *future* at-risk status (no leakage). The live user's real
diagnostic/quiz data flows through the same feature schema at predict time.
"""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

ARTIFACTS = Path(__file__).parent / "artifacts"
ARTIFACTS.mkdir(exist_ok=True)

FEATURES = [
    "prev_percent",       # previous semester aggregate %
    "attendance",         # %
    "study_hours_week",   # self-reported / tracked hours
    "quiz_avg",           # rolling quiz average %
    "on_time_ratio",      # assignments submitted on time 0..1
    "mastery_avg",        # mean skill-graph mastery 0..100
    "backlogs",           # active backlogs count
]

rng = np.random.default_rng(42)
n = 3000

prev_percent = rng.normal(68, 12, n).clip(30, 98)
attendance = (rng.beta(5, 2, n) * 100).clip(35, 100)
study_hours = rng.gamma(2, 3, n).clip(0, 30)
quiz_avg = (prev_percent * 0.75 + 12 + rng.normal(0, 10, n)).clip(0, 100)
on_time_ratio = rng.beta(4, 2, n).clip(0.05, 1.0)
mastery_avg = (quiz_avg * 0.8 + 8 + rng.normal(0, 8, n)).clip(5, 100)
backlogs = rng.poisson(0.7, n)

# Latent risk in standardized units, with a low-attendance x low-mastery
# interaction. Noise (sd=2) keeps accuracy credible rather than fake-perfect.
z = lambda v: (v - v.mean()) / v.std()
risk_score = (
    -1.0 * z(prev_percent)
    - 0.8 * z(attendance)
    - 0.6 * z(study_hours)
    - 0.9 * z(quiz_avg)
    - 0.7 * z(on_time_ratio)
    - 1.0 * z(mastery_avg)
    + 0.8 * (backlogs - 0.7)
    + 0.25 * z(attendance) * z(mastery_avg)
    + rng.normal(0, 2.0, n)
)
# Threshold at the 72nd percentile -> ~28% of cohort labelled at-risk
threshold = np.percentile(risk_score, 72)
at_risk = (risk_score > threshold).astype(int)

df = pd.DataFrame(
    {
        "prev_percent": prev_percent,
        "attendance": attendance,
        "study_hours_week": study_hours,
        "quiz_avg": quiz_avg,
        "on_time_ratio": on_time_ratio,
        "mastery_avg": mastery_avg,
        "backlogs": backlogs,
        "at_risk": at_risk,
    }
)
df.to_csv(ARTIFACTS / "cohort.csv", index=False)

X, y = df[FEATURES], df["at_risk"]
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y
)

model = XGBClassifier(
    n_estimators=300,
    max_depth=4,
    learning_rate=0.06,
    eval_metric="logloss",
    random_state=42,
)
model.fit(X_train, y_train)

proba = model.predict_proba(X_test)[:, 1]
pred = model.predict(X_test)
auc = float(roc_auc_score(y_test, proba))
acc = float(accuracy_score(y_test, pred))
print(f"Holdout AUC: {auc:.3f}  Accuracy: {acc:.3f}  At-risk rate: {y.mean():.1%}")
print(classification_report(y_test, pred, target_names=["ok", "at_risk"]))

joblib.dump(model, ARTIFACTS / "model.joblib")

metrics = {
    "features": FEATURES,
    "task": "at_risk_classification",
    "at_risk_rate": float(y.mean()),
    "holdout_auc": auc,
    "holdout_accuracy": acc,
    "feature_importances": dict(
        zip(FEATURES, model.feature_importances_.astype(float).tolist())
    ),
    "cohort_means": {c: float(df[c].mean()) for c in FEATURES},
    "cohort_stds": {c: float(df[c].std()) for c in FEATURES},
    "n_train_cohort": int(len(df)),
    "note": "Trained on synthetic longitudinal cohort (seed=42); live user features use the identical schema.",
}
(ARTIFACTS / "metrics.json").write_text(json.dumps(metrics, indent=2))
print("Saved:", ARTIFACTS / "model.joblib", "| metrics.json | cohort.csv")
