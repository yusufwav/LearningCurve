"""Spike: placement-probability model (Model 2 candidate) on the Indian
engineering placement dataset. Downloads the CSV at runtime; does NOT bundle
it (licence unverified on the mirror — check the Kaggle original:
benroshan/factors-affecting-campus-placement family / collegePlace source).

Run from backend/:  .venv\\Scripts\\python.exe experiments\\placement_spike.py

Findings baked into the design:
- 2,966 rows but only 1,137 unique (CGPA is int 5-9 -> collisions).
  Random-split AUC 0.922 is leakage-inflated; deduped AUC 0.872 / acc 72.8%.
- Actionable features only (CGPA, internships, backlogs, stream).
  Gender/age/hostel deliberately excluded from the product model.
"""
import io
import urllib.request

import pandas as pd
from sklearn.metrics import accuracy_score, roc_auc_score
from sklearn.model_selection import train_test_split
from xgboost import XGBClassifier

URL = "https://raw.githubusercontent.com/kaushalsharma02/Student-Placement-Prediction/main/collegePlace.csv"

req = urllib.request.Request(URL, headers={"User-Agent": "learningcurve-experiment"})
df = pd.read_csv(io.BytesIO(urllib.request.urlopen(req, timeout=30).read()))
print(f"rows={len(df)} unique={df.drop_duplicates().shape[0]} "
      f"placed_rate={df['PlacedOrNot'].mean():.1%} "
      f"CS_rows={(df['Stream'] == 'Computer Science').sum()}")

dedup = df.drop_duplicates()
feats = ["Internships", "CGPA", "HistoryOfBacklogs", "Stream"]
X = pd.get_dummies(dedup[feats], columns=["Stream"], dtype=float)
y = dedup["PlacedOrNot"].astype(int)
Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
m = XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.06,
                  eval_metric="logloss", random_state=42).fit(Xtr, ytr)
p = m.predict_proba(Xte)[:, 1]
print(f"DEDUPED actionable-only: AUC={roc_auc_score(yte, p):.3f} "
      f"ACC={accuracy_score(yte, m.predict(Xte)):.3f}")
print("importances:", {k: round(float(v), 3) for k, v in
                        sorted(zip(X.columns, m.feature_importances_), key=lambda t: -t[1])})
