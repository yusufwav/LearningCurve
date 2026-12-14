"""Train Model 2: placement probability on the Indian engineering placement set.

Source (downloaded at runtime, NOT bundled): collegePlace.csv via GitHub mirror
of the Kaggle campus-placement data. Verify the Kaggle original's licence
before redistributing the raw CSV; this script trains from a URL and ships
only the model artifact + metrics.

Critical data lesson (see experiments/placement_spike.py): the raw file has
2,966 rows but only 1,137 unique feature combinations (CGPA is integer 5-9),
so a naive random split leaks duplicates and inflates AUC (0.922). We dedupe
FIRST, then split — honest deduped AUC 0.872 / accuracy 72.8%.

Actionable features only (CGPA, internships, backlog history, stream).
Gender/age/hostel deliberately excluded — demographic inputs have no place
in a student-facing employability score.

Run:  .venv\\Scripts\\python.exe train_placement.py   (from backend/)
Outputs (backend/artifacts/): placement_model.joblib, placement_metrics.json
"""
import io
import json
import urllib.request
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    classification_report,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from xgboost import XGBClassifier

ARTIFACTS = Path(__file__).parent / "artifacts"
ARTIFACTS.mkdir(exist_ok=True)

SOURCE_URL = (
    "https://raw.githubusercontent.com/kaushalsharma02/"
    "Student-Placement-Prediction/main/collegePlace.csv"
)
FEATURES = ["Internships", "CGPA", "HistoryOfBacklogs"]

req = urllib.request.Request(SOURCE_URL, headers={"User-Agent": "learningcurve-training"})
raw = pd.read_csv(io.BytesIO(urllib.request.urlopen(req, timeout=60).read()))
print(f"raw rows: {len(raw)}  placed rate: {raw['PlacedOrNot'].mean():.1%}")

df = raw.drop_duplicates().reset_index(drop=True)
print(f"deduped rows: {len(df)}  placed rate: {df['PlacedOrNot'].mean():.1%}")
cs = df[df["Stream"] == "Computer Science"]
print(f"CS rows (deduped): {len(cs)}  placed rate: {cs['PlacedOrNot'].mean():.1%}")

stream_categories = sorted(df["Stream"].unique().tolist())
X = pd.get_dummies(df[FEATURES + ["Stream"]], columns=["Stream"], dtype=float)
y = df["PlacedOrNot"].astype(int)

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y
)
model = XGBClassifier(
    n_estimators=300, max_depth=4, learning_rate=0.06,
    eval_metric="logloss", random_state=42,
)
model.fit(X_train, y_train)
proba = model.predict_proba(X_test)[:, 1]
pred = model.predict(X_test)
auc = float(roc_auc_score(y_test, proba))
acc = float(accuracy_score(y_test, pred))
print(f"Holdout (deduped) AUC: {auc:.3f}  Accuracy: {acc:.3f}")
print(classification_report(y_test, pred, target_names=["not_placed", "placed"]))

# Calibration. The score is not automatically a probability: our 0.72 could mean
# 72% of similar students were placed, or it could mean 55%. Measure it with
# out-of-fold predictions over every deduplicated record, then report, per score
# band, how many students in that band were actually placed. Brier scores the
# whole curve; ECE averages the per-band miss, weighted by band size.
cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
oof = cross_val_predict(
    XGBClassifier(
        n_estimators=300, max_depth=4, learning_rate=0.06,
        eval_metric="logloss", random_state=42,
    ),
    X, y, cv=cv, method="predict_proba", n_jobs=1,
)[:, 1]
y_all = y.to_numpy()
brier = float(brier_score_loss(y_all, oof))
base_rate = float(y_all.mean())
no_skill_brier = float(brier_score_loss(y_all, np.full_like(oof, base_rate)))

edges = [i / 10 for i in range(11)]
raw_bins = []
for i in range(10):
    lo, hi = edges[i], edges[i + 1]
    last = i == 9
    mask = (oof >= lo) & ((oof <= hi) if last else (oof < hi))
    n = int(mask.sum())
    if not n:
        continue
    raw_bins.append({
        "lo": lo,
        "hi": hi,
        "n": n,
        "mean_pred": float(oof[mask].mean()),
        "observed": float(y_all[mask].mean()),
    })

# A reliability band needs enough records to mean anything. Fold any band under
# 30 records into the band above it, so no row is a 3-person anecdote.
MIN_BAND = 30
bins = []
for b in raw_bins:
    if bins and b["n"] < MIN_BAND:
        prev = bins[-1]
        total = prev["n"] + b["n"]
        prev["mean_pred"] = (prev["mean_pred"] * prev["n"] + b["mean_pred"] * b["n"]) / total
        prev["observed"] = (prev["observed"] * prev["n"] + b["observed"] * b["n"]) / total
        prev["n"] = total
        prev["hi"] = b["hi"]
        continue
    bins.append(dict(b))

for i, b in enumerate(bins):
    b["index"] = i + 1
    b["lo"] = round(b["lo"], 3)
    b["hi"] = round(b["hi"], 3)
    b["mean_pred"] = round(b["mean_pred"], 4)
    b["observed"] = round(b["observed"], 4)
    b["gap"] = round(b["observed"] - b["mean_pred"], 4)
ece = float(sum(b["n"] / len(y_all) * abs(b["gap"]) for b in bins))
print(f"Calibration: Brier {brier:.3f} (no-skill {no_skill_brier:.3f})  ECE {ece:.3f}")
print(" band  score range      n  mean pred  observed")
for b in bins:
    print(f"  {b['index']:>2}   {b['lo']:.2f}-{b['hi']:.2f}  {b['n']:>5}  {b['mean_pred']:.3f}     {b['observed']:.3f}")


joblib.dump(model, ARTIFACTS / "placement_model.joblib")
metrics = {
    "task": "placement_classification",
    "source_url": SOURCE_URL,
    "n_raw": int(len(raw)),
    "n_deduped": int(len(df)),
    "placed_rate_deduped": float(df["PlacedOrNot"].mean()),
    "cs_placed_rate_deduped": float(cs["PlacedOrNot"].mean()) if len(cs) else None,
    "holdout_auc": auc,
    "holdout_accuracy": acc,
    "calibration": {
        "method": (
            "5-fold out-of-fold predictions on the 1,137 deduplicated records, "
            "equal-count score bands"
        ),
        "n": int(len(y_all)),
        "brier": round(brier, 4),
        "no_skill_brier": round(no_skill_brier, 4),
        "ece": round(ece, 4),
        "base_rate": round(base_rate, 4),
        "bins": bins,
        "reading": (
            "Each band lists how many records scored in that range and how many "
            "were actually placed. Use the observed rate as the honest number; "
            "the raw model score is a ranking, not a probability."
        ),
    },
    "features": list(X.columns),
    "stream_categories": stream_categories,
    "feature_importances": dict(
        zip(X.columns, model.feature_importances_.astype(float).tolist())
    ),
    "note": (
        "Trained on deduped Indian engineering placement data (actionable "
        "features only; demographics excluded). Raw CSV not bundled — "
        "verify Kaggle licence before redistributing data."
    ),
}
(ARTIFACTS / "placement_metrics.json").write_text(json.dumps(metrics, indent=2))
print("Saved placement_model.joblib + placement_metrics.json")
