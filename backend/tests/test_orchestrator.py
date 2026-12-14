"""Backend tests for the intelligence orchestrator and job intelligence.

Run:  python -m unittest discover -s tests -v   (from backend/)
"""
import json
import unittest

import job_intel
import orchestrator

PRIYA = {
    "personaId": "priya",
    "name": "Priya Sharma",
    "targetKey": "sde",
    "year": 2,
    "cgpa": 6.4,
    "arrears": 1,
    "attendance": 58,
    "experienceCounts": {"internships": 0, "projects": 2},
    "components": {"academic": {"score": 54, "confidence": 0.9}},
    "documents": {"resume": "pending"},
    "concepts": {
        "python": {"mastery": 68, "attempts": 14, "confidence": 0.8, "source": "quiz"},
        "aptitude": {"mastery": 55, "attempts": 9, "confidence": 0.7},
        "communication": {"mastery": 52, "attempts": 5, "confidence": 0.5},
        "dsa": {"mastery": 38, "attempts": 11, "confidence": 0.8},
        "dbms": {"mastery": 41, "attempts": 10, "confidence": 0.8},
        "os": {"mastery": 45, "attempts": 6, "confidence": 0.6},
        "sql": {"mastery": 35, "attempts": 4, "confidence": 0.5},
        "web-react": {"mastery": 66, "attempts": 12, "confidence": 0.7},
        "backend-apis": {"mastery": 48, "attempts": 5, "confidence": 0.5},
        "ml-basics": {"mastery": 18, "attempts": 2, "confidence": 0.3},
    },
}


class TestJobIntel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reqs = job_intel.requirements_for("ml-engineer")
        cls.concepts = orchestrator.normalise_concepts(PRIYA)
        cls.match = job_intel.match_profile("ml-engineer", cls.concepts)

    def test_snapshot_is_real_and_dated(self):
        snapshot = job_intel.load_snapshot()
        self.assertGreaterEqual(snapshot.get("count", 0), 20)
        self.assertTrue(snapshot.get("retrieved_at"))
        self.assertTrue(all(row.get("url") for row in snapshot.get("listings", [])))

    def test_listing_requirements_keep_sources(self):
        for group in ("required", "preferred", "frequent"):
            for row in self.reqs[group]:
                self.assertEqual(row["sourceType"], "listing")
                self.assertGreater(len(row["sources"]), 0)
                self.assertTrue(all(src.get("url") for src in row["sources"]))

    def test_requirement_labels_distinguish_explicit_from_frequent(self):
        expected = {"required": "explicit_required",
                    "preferred": "explicit_preferred",
                    "frequent": "frequently_mentioned"}
        for group, classification in expected.items():
            for row in self.reqs[group]:
                self.assertEqual(row["requirement"], group)
                self.assertEqual(row["classification"], classification)
                self.assertLessEqual(row["share"], 1.0)
        self.assertTrue(any(r.get("classification") == "explicit_required" for r in self.reqs["required"])
                        or self.reqs["required"] == [])

    def test_senior_titles_are_separated_from_the_sample(self):
        pool, kind, _, stats = job_intel.select_sample("ml-engineer")
        self.assertIn(kind, {"india", "international_fallback", "mixed_fallback", "insufficient"})
        self.assertGreaterEqual(stats["excluded_senior"], 0)
        self.assertTrue(all(row.get("seniority") != "senior" for row in pool))

    def test_scope_reports_counts_instead_of_hiding_geography(self):
        self.assertEqual(self.reqs["market"], "India")
        self.assertIn(self.reqs["scope_kind"],
                      {"india", "international_fallback", "mixed_fallback", "insufficient"})
        self.assertIn("india_based", self.reqs["geography_counts"])
        self.assertEqual(sum(self.reqs["geography_counts"].values()), self.reqs["listings_considered"])

    def test_audit_snapshot_matches_listings(self):
        audit = job_intel.audit_snapshot()
        snapshot = job_intel.load_snapshot()
        self.assertEqual(audit["count"], len(snapshot.get("listings", [])))
        self.assertEqual(sum(audit["by_geography"].values()), audit["count"])
        self.assertEqual(sum(audit["by_seniority"].values()), audit["count"])
        self.assertEqual(audit["senior_titles_not_classified_senior"], [])

    def test_baselines_are_labelled_assumptions(self):
        for row in self.reqs["baseline"]:
            self.assertEqual(row["sourceType"], "platform assumption")

    def test_gaps_are_unique_and_bounded(self):
        ids = [row["conceptId"] for row in self.match["rows"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreaterEqual(self.match["score"], 0)
        self.assertLessEqual(self.match["score"], 100)
        self.assertEqual(sum(self.match["counts"].values()), len(ids))

    def test_high_mastery_with_only_claims_is_not_strong(self):
        concept = {"mastery": 88, "attempts": 3,
                   "evidence": [{"type": "resume_claim", "excerpt": "Python"}]}
        status, why = job_intel._evidence_status(concept, 75)
        self.assertEqual(status, "partial")
        self.assertIn("claim", why)

    def test_platform_evidence_makes_high_mastery_strong(self):
        concept = {"mastery": 88, "attempts": 3,
                   "evidence": [{"type": "platform_assessed", "score": 88}]}
        status, _ = job_intel._evidence_status(concept, 75)
        self.assertEqual(status, "strong")

    def test_credential_alone_does_not_prove_mastery(self):
        concept = {"mastery": 35, "attempts": 0,
                   "evidence": [{"type": "credential_verified", "source": "Certificate"}]}
        status, why = job_intel._evidence_status(concept, 75)
        self.assertEqual(status, "gap")
        self.assertIn("early priority", why)

    def test_claim_on_blank_concept_stays_unknown(self):
        concept = {"mastery": 0, "attempts": 0,
                   "evidence": [{"type": "resume_claim", "excerpt": "SQL"}]}
        status, _ = job_intel._evidence_status(concept, 75)
        self.assertEqual(status, "unknown")

    def test_missing_evidence_is_unknown_not_zero(self):
        empty = orchestrator.normalise_concepts({"concepts": {}})
        match = job_intel.match_profile("ml-engineer", empty)
        self.assertEqual(match["counts"]["unknown"], len(match["rows"]))
        self.assertTrue(all(row["status"] == "unknown" for row in match["rows"]))

    def test_plan_respects_prerequisites(self):
        plan = job_intel.build_plan("ml-engineer", self.concepts, 6)
        order = {step["conceptId"]: step["order"] for step in plan["steps"]}
        if "python" in order and "ml-basics" in order:
            self.assertLess(order["python"], order["ml-basics"])
        if "sql" in order and "ml-basics" in order:
            self.assertLess(order["sql"], order["ml-basics"])
        self.assertTrue(all(step["weeks"] >= 1 for step in plan["steps"]))


class TestOrchestrator(unittest.TestCase):
    def run_goal(self, **kwargs):
        return orchestrator.run_orchestration(
            profile=PRIYA,
            goal=kwargs.get("goal", "I want to become a machine learning engineer"),
            target=kwargs.get("target", "sde"),
            hours=kwargs.get("hours", 6),
            resume_text=kwargs.get("resume_text", "Skills: Python, SQL, pandas. Built a React dashboard."),
        )

    def test_end_to_end_loop_is_complete_and_verified(self):
        result = self.run_goal()
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["verification"]["status"], "passed", json.dumps(result["verification"]["errors"], indent=1))
        self.assertEqual(result["target"], "ml-engineer")
        self.assertEqual(result["tool_trace"][0]["tool"], "get_student_snapshot")
        self.assertLessEqual(len(result["tool_trace"]), orchestrator.MAX_TOOL_CALLS)
        self.assertTrue(result["verification"]["ok"], json.dumps(result["verification"], indent=1))
        self.assertIsNotNone(result["plan"])
        self.assertIsNotNone(result["practice"])
        self.assertGreater(len(result["requirements"]["required"])
                           + len(result["requirements"]["frequent"]), 0)

    def test_claim_is_never_mastery(self):
        result = self.run_goal()
        updates = result["proposed_profile_updates"]
        self.assertGreater(len(updates), 0)
        for update in updates:
            self.assertEqual(update["type"], "resume_claim")
            self.assertIsNone(update["score"])
            self.assertEqual(update["kind"], "evidence")

    def test_no_resume_text_skips_claims(self):
        result = self.run_goal(resume_text="")
        self.assertIsNone(result["resume"])
        self.assertEqual(result["proposed_profile_updates"], [])

    def test_deterministic_mode_without_key(self):
        result = self.run_goal()
        self.assertEqual(result["mode"], "deterministic")
        self.assertIn("Deterministic run", result["mode_note"])

    def test_target_detection_from_goal(self):
        self.assertEqual(orchestrator.detect_target("I want a data analyst job", "sde"), "data-analyst")
        self.assertEqual(orchestrator.detect_target("Prepare for SSC CGL", "sde"), "govt")
        self.assertEqual(orchestrator.detect_target("become an SDE intern", "sde"), "sde")

    def base_payload(self):
        return json.loads(json.dumps(self.run_goal()))

    def test_verifier_rejects_missing_required_score(self):
        payload = self.base_payload()
        payload["match"].pop("score")
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("score is present" in c["check"] for c in verification["errors"]))

    def test_verifier_rejects_failed_mandatory_tool(self):
        payload = self.base_payload()
        for step in payload["tool_trace"]:
            if step["tool"] == "search_career_requirements":
                step["status"] = "error"
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("mandatory tool succeeded: search_career_requirements" in c["check"]
                            for c in verification["errors"]))

    def test_verifier_rejects_unknown_gap_concept(self):
        payload = self.base_payload()
        payload["gaps"][0]["conceptId"] = "made-up-skill"
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("gap concept known" in c["check"] for c in verification["errors"]))

    def test_verifier_rejects_empty_sources(self):
        payload = self.base_payload()
        listing = (payload["requirements"]["required"] or payload["requirements"]["frequent"])[0]
        listing["sources"] = []
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("has source listings" in c["check"] and not c["passed"]
                            for c in verification["checks"]))

    def test_verifier_rejects_invalid_source_url(self):
        payload = self.base_payload()
        listing = (payload["requirements"]["required"] or payload["requirements"]["frequent"])[0]
        listing["sources"][0]["url"] = "javascript:alert(1)"
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("source 1 is valid" in c["check"] and not c["passed"]
                            for c in verification["checks"]))

    def test_verifier_rejects_frequency_dressed_up_as_required(self):
        payload = self.base_payload()
        listing = (payload["requirements"]["required"] or payload["requirements"]["frequent"])[0]
        listing["classification"] = "explicit_required"
        listing["requirement"] = "frequent"
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("keeps its label class" in c["check"] and not c["passed"]
                            for c in verification["checks"]))

    def test_verifier_rejects_unlabelled_plan_step(self):
        payload = self.base_payload()
        payload["plan"]["steps"][0]["conceptId"] = "made-up-skill"
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("plan step concept known" in c["check"] for c in verification["errors"]))

    def test_verifier_rejects_scored_resume_claim(self):
        payload = self.base_payload()
        payload["proposed_profile_updates"] = [{
            "kind": "evidence", "conceptId": "python", "type": "resume_claim",
            "source": "Resume", "excerpt": "Python", "score": 90, "confidence": 0.25,
        }]
        payload["requires_confirmation"] = True
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("carries no mastery score" in c["check"] for c in verification["errors"]))

    def test_verifier_rejects_employer_requirement_as_student_evidence(self):
        payload = self.base_payload()
        payload["proposed_profile_updates"] = [{
            "kind": "evidence", "conceptId": "python", "type": "employer_requirement",
            "source": "Listing", "excerpt": "Python required", "score": None, "confidence": 0.5,
        }]
        payload["requires_confirmation"] = True
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("uses a student evidence type" in c["check"] for c in verification["errors"]))

    def test_verifier_warns_when_optional_tool_fails(self):
        payload = self.base_payload()
        for step in payload["tool_trace"]:
            if step["tool"] == "create_practice_activity":
                step["status"] = "error"
        payload["practice"] = None
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "passed_with_warnings")
        self.assertTrue(verification["ok"])
        self.assertTrue(any("optional tool failed" in c["check"] for c in verification["warnings"]))

    def test_verifier_accepts_legitimate_empty_result(self):
        payload = {
            "tool_trace": [
                {"tool": "get_student_snapshot", "status": "success"},
                {"tool": "search_career_requirements", "status": "success"},
                {"tool": "calculate_skill_gaps", "status": "success"},
                {"tool": "generate_learning_plan", "status": "success"},
            ],
            "snapshot": {"concepts": {cid: {"mastery": 50, "attempts": 0, "confidence": 0.5}
                                       for cid in orchestrator.CONCEPT_IDS}},
            "requirements": {
                "required": [], "preferred": [], "frequent": [], "baseline": [],
                "retrieved_at": "2026-12-13T10:00:00+00:00",
                "scope": "India-based and India-eligible remote roles",
                "scope_note": "India-based entry-level sample; no matching listings in this dated snapshot.",
                "result_status": "no_results",
            },
            "gaps": [],
            "gap_status": "no_gaps",
            "match": {"score": 0, "counts": {"strong": 0, "partial": 0, "gap": 0, "unknown": 0}},
            "plan": {"steps": [], "total_weeks": 0, "hours_per_week": 6},
            "plan_status": "nothing_to_plan",
            "proposed_profile_updates": [],
            "evidence_references": [],
        }
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "passed", json.dumps(verification["errors"], indent=1))

    def test_verifier_rejects_empty_gap_set_without_explanation(self):
        payload = self.base_payload()
        payload["gaps"] = []
        payload["gap_status"] = None
        payload["match"]["counts"] = {"strong": 0, "partial": 0, "gap": 0, "unknown": 0}
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("empty gap set is explicit" in c["check"] for c in verification["errors"]))

    def test_verifier_rejects_unknown_tool(self):
        payload = self.base_payload()
        payload["tool_trace"].append({"tool": "run_arbitrary_code", "status": "success"})
        verification = orchestrator._verifier(payload)
        self.assertEqual(verification["status"], "failed")
        self.assertTrue(any("allowlist" in c["check"] for c in verification["errors"]))


if __name__ == "__main__":
    unittest.main()
