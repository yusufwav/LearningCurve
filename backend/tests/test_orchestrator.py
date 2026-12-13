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
        for row in self.reqs["essential"] + self.reqs["preferred"]:
            self.assertEqual(row["sourceType"], "listing")
            self.assertGreater(len(row["sources"]), 0)
            self.assertTrue(all(src.get("url") for src in row["sources"]))

    def test_baselines_are_labelled_assumptions(self):
        for row in self.reqs["baseline"]:
            self.assertEqual(row["sourceType"], "platform assumption")

    def test_gaps_are_unique_and_bounded(self):
        ids = [row["conceptId"] for row in self.match["rows"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreaterEqual(self.match["score"], 0)
        self.assertLessEqual(self.match["score"], 100)
        self.assertEqual(sum(self.match["counts"].values()), len(ids))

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
        self.assertEqual(result["target"], "ml-engineer")
        self.assertEqual(result["tool_trace"][0]["tool"], "get_student_snapshot")
        self.assertLessEqual(len(result["tool_trace"]), orchestrator.MAX_TOOL_CALLS)
        self.assertTrue(result["verification"]["ok"], json.dumps(result["verification"], indent=1))
        self.assertIsNotNone(result["plan"])
        self.assertIsNotNone(result["practice"])
        self.assertGreater(len(result["requirements"]["essential"]), 0)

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

    def test_verifier_rejects_bad_updates(self):
        payload = {
            "tool_trace": [{"tool": "get_student_snapshot"}],
            "requirements": {"essential": [], "preferred": []},
            "snapshot": {"concepts": {"python": {}}},
            "gaps": [{"conceptId": "python"}],
            "match": {"score": 100},
            "proposed_profile_updates": [
                {"conceptId": "python", "type": "resume_claim", "score": 90}
            ],
        }
        verification = orchestrator._verifier(payload)
        self.assertFalse(verification["ok"])
        self.assertTrue(any("never becomes mastery" in c["check"] for c in verification["checks"] if not c["passed"]))


if __name__ == "__main__":
    unittest.main()
