"""API-boundary tests for the FastAPI app.

Validation happens before the model is touched, so 4xx assertions hold even
when the model artifacts are absent (for example in CI). Success-path tests
skip themselves when the relevant model is not loaded.

Run:  python -m unittest discover -s tests -v   (from backend/)
"""
import json
import unittest

from fastapi.testclient import TestClient

import app as app_module

client = TestClient(app_module.app)

PRIYA = {
    "personaId": "priya",
    "name": "Priya Sharma",
    "targetKey": "sde",
    "year": 2,
    "cgpa": 6.4,
    "arrears": 1,
    "concepts": {"python": {"mastery": 68, "attempts": 14, "confidence": 0.8}},
}

PLACEMENT_OK = {"cgpa": 7.2, "internships": 1, "historyOfBacklogs": False, "stream": "Computer Science"}
UCI_OK = {
    "admission_grade": 14, "prev_qual_grade": 13, "sem1_approved": 5, "sem1_enrolled": 6,
    "sem1_approved_ratio": round(5 / 6, 3), "sem1_grade": 7, "sem1_evaluations": 6,
    "sem1_without_evaluations": 0, "age_at_enrollment": 18,
    "tuition_up_to_date": True, "scholarship_holder": False,
}


def _post_json(path, payload):
    return client.post(path, content=json.dumps(payload), headers={"Content-Type": "application/json"})


class TestOrchestrateBoundary(unittest.TestCase):
    def test_request_supplied_key_or_model_is_rejected(self):
        for extra in ({"api_key": "x"}, {"model": "evil/model"}):
            resp = _post_json("/orchestrate", {"student": PRIYA, "goal": "career readiness", **extra})
            self.assertEqual(resp.status_code, 422, extra)

    def test_unknown_concept_is_rejected(self):
        bad = {**PRIYA, "concepts": {**PRIYA["concepts"], "rust": {"mastery": 50}}}
        self.assertEqual(_post_json("/orchestrate", {"student": bad, "goal": "career readiness"}).status_code, 422)

    def test_unknown_target_and_missing_concepts_are_rejected(self):
        self.assertEqual(_post_json("/orchestrate", {"student": PRIYA, "goal": "career", "target": "astronaut"}).status_code, 422)
        self.assertEqual(_post_json("/orchestrate", {"student": {"name": "x"}, "goal": "career"}).status_code, 422)

    def test_non_finite_and_oversized_student_are_rejected(self):
        nan_student = {**PRIYA, "concepts": {"python": {"mastery": "NaN", "attempts": 1}}}
        self.assertEqual(_post_json("/orchestrate", {"student": nan_student, "goal": "career readiness"}).status_code, 422)
        big = {**PRIYA, "evidence": [{"type": "resume_claim"} for _ in range(app_module.MAX_EVIDENCE_RECORDS + 1)]}
        self.assertEqual(_post_json("/orchestrate", {"student": big, "goal": "career readiness"}).status_code, 422)

    def test_data_scope_is_allowlisted(self):
        from pydantic import ValidationError
        for scope in ("real", "demo"):
            req = app_module.OrchestrateRequest(student=PRIYA, goal="career readiness", data_scope=scope)
            self.assertEqual(req.data_scope, scope)
        with self.assertRaises(ValidationError):
            app_module.OrchestrateRequest(student=PRIYA, goal="career readiness", data_scope="fake")

    def test_unknown_evidence_type_is_rejected(self):
        bad = {**PRIYA, "evidence": [{"type": "telepathy", "conceptId": "python"}]}
        self.assertEqual(_post_json("/orchestrate", {"student": bad, "goal": "career readiness"}).status_code, 422)


class TestPlacementBoundary(unittest.TestCase):
    def test_missing_and_out_of_range_fields_are_rejected(self):
        self.assertEqual(_post_json("/placement", {"cgpa": 7.2}).status_code, 422)
        self.assertEqual(_post_json("/placement", {**PLACEMENT_OK, "cgpa": 11}).status_code, 422)
        self.assertEqual(_post_json("/placement", {**PLACEMENT_OK, "internships": -1}).status_code, 422)

    def test_unsupported_stream_and_unknown_field_are_rejected(self):
        self.assertEqual(_post_json("/placement", {**PLACEMENT_OK, "stream": "Underwater Basket Weaving"}).status_code, 422)
        self.assertEqual(_post_json("/placement", {**PLACEMENT_OK, "gender": "F"}).status_code, 422)

    def test_non_finite_values_are_rejected(self):
        from pydantic import ValidationError
        for bad in (float("inf"), float("-inf"), float("nan")):
            with self.assertRaises(ValidationError):
                app_module.PlacementFeatures(**{**PLACEMENT_OK, "cgpa": bad})

    def test_counterfactual_rejects_unknown_fields_and_empty_changes(self):
        self.assertEqual(_post_json("/counterfactual", {"base": PLACEMENT_OK, "changes": {"hack": 1}}).status_code, 422)
        self.assertEqual(_post_json("/counterfactual", {"base": PLACEMENT_OK, "changes": {}}).status_code, 422)

    def test_valid_placement_returns_an_estimate_or_503(self):
        resp = _post_json("/placement", PLACEMENT_OK)
        self.assertIn(resp.status_code, (200, 503))
        if resp.status_code == 200:
            body = resp.json()
            self.assertIn("placement_probability", body)
            self.assertIn("historical", json.dumps(body.get("model_scope", {})).lower())

    def test_placement_reports_measured_outcome_rate_for_the_score_band(self):
        resp = _post_json("/placement", PLACEMENT_OK)
        if resp.status_code != 200:
            self.skipTest("placement artifact not trained in this environment")
        cal = resp.json()["calibration"]
        self.assertGreaterEqual(cal["n"], 1000)
        self.assertLess(cal["brier"], cal["no_skill_brier"])
        self.assertGreaterEqual(len(cal["bins"]), 4)
        for band in cal["bins"]:
            self.assertGreaterEqual(band["n"], 30)  # no anecdote-sized bands
            self.assertGreaterEqual(band["observed"], 0)
            self.assertLessEqual(band["observed"], 1)
            self.assertLessEqual(band["lo"], band["hi"])

        proba = resp.json()["placement_probability"]
        band = cal["band"]
        self.assertLessEqual(band["lo"], proba + 1e-3)  # bin edges are rounded for display
        self.assertGreaterEqual(band["hi"], proba - 1e-3)
        self.assertEqual(band["predicted"], proba)


class TestUciBoundary(unittest.TestCase):
    def test_unanswered_booleans_are_not_false(self):
        payload = {k: v for k, v in UCI_OK.items() if k not in ("tuition_up_to_date", "scholarship_holder")}
        self.assertEqual(_post_json("/predict-real", payload).status_code, 422)
        self.assertEqual(_post_json("/predict-real", {**UCI_OK, "tuition_up_to_date": None}).status_code, 422)

    def test_inconsistent_unit_counts_are_rejected(self):
        self.assertEqual(_post_json("/predict-real", {**UCI_OK, "sem1_approved": 6, "sem1_enrolled": 5}).status_code, 422)
        bad_ratio = {**UCI_OK, "sem1_approved_ratio": 0.1}
        self.assertEqual(_post_json("/predict-real", bad_ratio).status_code, 422)

    def test_out_of_range_grade_is_rejected(self):
        self.assertEqual(_post_json("/predict-real", {**UCI_OK, "sem1_grade": 64}).status_code, 422)

    def test_uci_result_is_informational_only(self):
        resp = _post_json("/predict-real", UCI_OK)
        self.assertIn(resp.status_code, (200, 503))
        if resp.status_code == 200:
            body = resp.json()
            blob = json.dumps(body).lower()
            self.assertIn("not validated for india", blob)
            for forbidden in ("components", "mastery", "readiness", "validatedskills"):
                self.assertNotIn(forbidden, body)
            again = _post_json("/predict-real", UCI_OK).json()
            self.assertEqual(body["dropout_probability"], again["dropout_probability"])


class TestSyntheticScope(unittest.TestCase):
    """Synthetic and faculty aggregates must announce their data source and size."""

    def test_predict_reports_synthetic_scope(self):
        resp = _post_json("/predict", {
            "prev_percent": 68, "attendance": 75, "study_hours_week": 6, "quiz_avg": 60,
            "on_time_ratio": 0.65, "mastery_avg": 55, "backlogs": 0,
        })
        self.assertIn(resp.status_code, (200, 503))
        if resp.status_code == 200:
            scope = resp.json()["model_scope"]
            self.assertEqual(scope["kind"], "synthetic simulator")

    def test_cohort_and_fairness_report_source_and_size(self):
        cohort = client.get("/cohort-summary")
        self.assertIn(cohort.status_code, (200, 503))
        if cohort.status_code == 200:
            body = cohort.json()
            self.assertIn("synthetic", body["cohort_kind"].lower())
            self.assertGreater(body["n_students"], 0)
        fairness = client.get("/fairness-summary")
        self.assertIn(fairness.status_code, (200, 503))
        if fairness.status_code == 200:
            body = fairness.json()
            self.assertIn("UCI", body["dataset"])
            self.assertGreater(body["primary"]["n"], 0)


if __name__ == "__main__":
    unittest.main()

