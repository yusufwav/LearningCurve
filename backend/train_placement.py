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
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, roc_auc_score
from sklearn.model_selection import train_test_split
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
