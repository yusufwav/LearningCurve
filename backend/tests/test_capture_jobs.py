"""Tests for the India-first job snapshot collector.

Run:  python -m unittest discover -s tests -v   (from backend/)
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "experiments"))

import capture_jobs  # noqa: E402


class TestCaptureJobs(unittest.TestCase):
    def test_dedupe_ignores_punctuation_and_case(self):
        a = {"title": "Software Engineer - Python", "company": "Acme", "location": "Remote"}
        b = {"title": "software engineer python", "company": "ACME", "location": " remote "}
        self.assertEqual(capture_jobs.dedupe_key(a), capture_jobs.dedupe_key(b))

    def test_india_city_is_india_based(self):
        self.assertEqual(capture_jobs.geography_of("Bengaluru, India", True, "Jobicy"), "india_based")
        self.assertEqual(capture_jobs.geography_of("Pune", False, "Arbeitnow"), "india_based")

    def test_global_remote_is_not_automatically_india_eligible(self):
        # Remote is an arrangement, not eligibility. Broad labels stay unconfirmed.
        self.assertEqual(capture_jobs.geography_of("Remote job", True, "Arbeitnow"),
                         "remote_eligibility_unknown")
        self.assertEqual(capture_jobs.geography_of("Worldwide", True, "Jobicy"),
                         "remote_eligibility_unknown")
        self.assertEqual(capture_jobs.geography_of("APAC", True, "Jobicy"),
                         "remote_eligibility_unknown")
        # Explicit eligible-country list naming India confirms eligibility.
        self.assertEqual(capture_jobs.geography_of("Remote", True, "Jobicy", "India, Philippines"),
                         "india_eligible_remote")
        # A named other country restricts the role elsewhere.
        self.assertEqual(capture_jobs.geography_of("USA", True, "Jobicy"), "international_only")

    def test_senior_title_beats_level_text(self):
        seniority, cue = capture_jobs.seniority_of("Senior Data Engineer", "Midweight")
        self.assertEqual(seniority, "senior")
        self.assertTrue(cue)

        seniority, _ = capture_jobs.seniority_of("Software Engineer", "Senior level")
        self.assertEqual(seniority, "senior")

    def test_fresher_and_junior_are_not_senior(self):
        self.assertEqual(capture_jobs.seniority_of("Graduate Software Engineer")[0], "fresher")
        self.assertEqual(capture_jobs.seniority_of("Junior Data Analyst")[0], "junior")
        self.assertEqual(capture_jobs.seniority_of("Software Engineer")[0], "unknown")

    def test_irrelevant_titles_are_dropped(self):
        self.assertFalse(capture_jobs.relevant("Affiliate Marketing Manager"))
        self.assertTrue(capture_jobs.relevant("Machine Learning Engineer"))

    def test_remotive_uses_the_explicit_eligible_location(self):
        self.assertEqual(capture_jobs.remotive_geography("India")[0], "india_eligible_remote")
        self.assertEqual(capture_jobs.remotive_geography("India, Philippines")[0], "india_eligible_remote")
        self.assertEqual(capture_jobs.remotive_geography("USA Only")[0], "international_only")
        self.assertEqual(capture_jobs.remotive_geography("Worldwide")[0], "remote_eligibility_unknown")
        self.assertEqual(capture_jobs.remotive_geography("")[0], "remote_eligibility_unknown")

    def test_quota_buckets_do_not_crowd_out_india(self):
        self.assertIn("india_based", capture_jobs.QUOTAS)
        self.assertGreater(capture_jobs.QUOTAS["india_based"], 0)
        self.assertGreaterEqual(capture_jobs.MAX_TOTAL, sum(capture_jobs.QUOTAS.values()))


if __name__ == "__main__":
    unittest.main()
