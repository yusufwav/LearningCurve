"""Spike: real-data Model 1 candidate on UCI Dropout & Academic Success.

Prediction point: end of semester 1. Features are sem-1 + admission only
(semester-2 features are measured/leakage-checked separately, not shipped).
Demographics (gender, marital, nationality, parental quals/occupation,
special needs, international) are EXCLUDED from features and used only for
slice audits. Target (primary): Dropout=1 vs Graduate=0; Enrolled excluded
(still-in-progress label), with an enrolled-as-non-dropout sensitivity run.

Run: .venv\\Scripts\\python.exe experiments\\uci_spike.py   (from backend/)
Writes: artifacts/uci_metrics.json (model itself is NOT saved by the spike)
"""
import io
import json
import urllib.request
import zipfile
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import accuracy_score, brier_score_loss, recall_score, roc_auc_score
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from xgboost import XGBClassifier

ARTIFACTS = Path(__file__).parent.parent / "artifacts"
URL = ("https://archive.ics.uci.edu/static/public/697/"
       "predict+students+dropout+and+academic+success.zip")

req = urllib.request.Request(URL, headers={"User-Agent": "learningcurve-experiment"})
z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=60).read()))
name = [n for n in z.namelist() if n.lower().endswith(".csv")][0]
df = pd.read_csv(io.TextIOWrapper(z.open(name), encoding="utf-8-sig"), sep=";")
print(f"raw rows {len(df)} unique {len(df.drop_duplicates())}")

def yn(s):
    return (s.astype(str).str.lower() == "yes").astype(float)

df["sem1_approved_ratio"] = df["Curricular units 1st sem (approved)"] / df["Curricular units 1st sem (enrolled)"].replace(0, np.nan)
df["sem2_approved_ratio"] = df["Curricular units 2nd sem (approved)"] / df["Curricular units 2nd sem (enrolled)"].replace(0, np.nan)

SEM1 = [
    "Admission grade",
    "Previous qualification (grade)",
    "Curricular units 1st sem (approved)",
    "Curricular units 1st sem (enrolled)",
    "sem1_approved_ratio",
    "Curricular units 1st sem (grade)",
    "Curricular units 1st sem (evaluations)",
    "Curricular units 1st sem (without evaluations)",
]
CONTEXT = ["Age at enrollment"]
FINANCIAL = ["Tuition fees up to date", "Scholarship holder"]
df["Tuition fees up to date"] = yn(df["Tuition fees up to date"])
df["Scholarship holder"] = yn(df["Scholarship holder"])
BASE = SEM1 + CONTEXT + FINANCIAL
SEM2_EXTRA = ["sem2_approved_ratio", "Curricular units 2nd sem (grade)"]

def evaluate(frame, features, label):
    X = frame[features].astype(float)
    y = frame["y"]
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    m = XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.06,
                      eval_metric="logloss", random_state=42)
    cv = cross_val_score(m, Xtr, ytr, cv=StratifiedKFold(5, shuffle=True, random_state=42), scoring="roc_auc")
    m.fit(Xtr, ytr)
    p = m.predict_proba(Xte)[:, 1]
    pred = (p >= 0.5).astype(int)
    result = {
        "label": label, "n": int(len(frame)), "dropout_rate": float(y.mean()),
        "cv_auc_mean": float(cv.mean()), "cv_auc_std": float(cv.std()),
        "holdout_auc": float(roc_auc_score(yte, p)),
        "accuracy": float(accuracy_score(yte, pred)),
        "dropout_recall": float(recall_score(yte, pred)),
        "brier": float(brier_score_loss(yte, p)),
        "importances": {k: float(v) for k, v in zip(features, m.feature_importances_)},
    }
    # calibration by decile bins of predicted proba
    bins = pd.qcut(p, 5, duplicates="drop")
    cal = pd.DataFrame({"bin": bins, "y": yte.values, "p": p}).groupby("bin", observed=True).agg(
        n=("y", "size"), mean_pred=("p", "mean"), observed=("y", "mean"))
    result["calibration_quintiles"] = [
        {"n": int(r.n), "mean_pred": round(float(r.mean_pred), 3), "observed": round(float(r.observed), 3)}
        for r in cal.itertuples()
    ]
    print(f"\n[{label}] n={len(frame)} dropout_rate={y.mean():.1%}")
    print(f" CV AUC {cv.mean():.3f}±{cv.std():.3f} | holdout AUC {result['holdout_auc']:.3f} "
          f"acc {result['accuracy']:.3f} dropout_recall {result['dropout_recall']:.3f} brier {result['brier']:.3f}")
    print(" calibration quintiles (n, mean_pred, observed):",
          [(c["n"], c["mean_pred"], c["observed"]) for c in result["calibration_quintiles"]])
    print(" importances:", {k: round(v, 3) for k, v in sorted(result["importances"].items(), key=lambda t: -t[1])})
    return result, m, (Xte, yte, p)

primary = df[df["Target"].isin(["Dropout", "Graduate"])].copy()
primary["y"] = (primary["Target"] == "Dropout").astype(int)
res_primary, model, (Xte, yte, p) = evaluate(primary[BASE + ["y"]].assign(Gender=primary["Gender"], Course=primary["Course"]) if False else primary, BASE, "PRIMARY sem1-only Dropout vs Graduate")

# Slice audit on the primary holdout (audit-only fields)
test_idx = Xte.index
audit = primary.loc[test_idx].copy()
audit["p"] = p
print("\nSlice audit (holdout):")
slices = {}
for col in ["Gender", "Course"]:
    for val, sub in audit.groupby(col):
        if len(sub) >= 30 and sub["y"].nunique() == 2:
            rec = float(recall_score(sub["y"], (sub["p"] >= 0.5).astype(int)))
            auc = float(roc_auc_score(sub["y"], sub["p"]))
            slices[f"{col}={val}"] = {"n": int(len(sub)), "dropout_rate": float(sub["y"].mean()), "auc": auc, "recall": rec}
            print(f" {col}={val}: n={len(sub)} dropout={sub['y'].mean():.0%} AUC={auc:.3f} recall={rec:.3f}")

# Sensitivity: Enrolled counted as non-dropout
sens = df.copy()
sens["y"] = (sens["Target"] == "Dropout").astype(int)
res_sens, _, _ = evaluate(sens, BASE, "SENSITIVITY Enrolled as non-dropout")

# Leakage check: adding semester-2 features (prediction point moves to end of sem2)
res_leak, _, _ = evaluate(primary, BASE + SEM2_EXTRA, "LEAKAGE-CHECK sem1+sem2 features")

# Final ship model: same sem1-only features, trained on ALL primary rows.
final_model = XGBClassifier(n_estimators=300, max_depth=4, learning_rate=0.06,
                            eval_metric="logloss", random_state=42)
final_model.fit(primary[BASE].astype(float), primary["y"])
joblib.dump(final_model, ARTIFACTS / "uci_model.joblib")
print("saved final UCI model (all primary rows) -> artifacts/uci_model.joblib")

out = {"primary": res_primary, "sensitivity_enrolled_nondropout": res_sens,
       "sem2_leakage_check": res_leak, "slices_holdout": slices,
       "note": "UCI 697, sem1-only features, demographics excluded (audit-only). Enrolled excluded from primary."}
ARTIFACTS.mkdir(exist_ok=True)
(ARTIFACTS / "uci_metrics.json").write_text(json.dumps(out, indent=2))
print("\nwrote artifacts/uci_metrics.json")
