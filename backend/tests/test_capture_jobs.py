"""Tests for the India-first job snapshot collector.

Run:  python -m unittest discover -s tests -v   (from backend/)
"""
import sys
import unittest
from unittest import mock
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

    def test_himalayas_uses_the_source_country_filter(self):
        self.assertEqual(capture_jobs.himalayas_geography(["India"])[0], "india_eligible_remote")
        self.assertEqual(capture_jobs.himalayas_geography([])[0], "india_eligible_remote")
        self.assertEqual(capture_jobs.himalayas_geography(["Worldwide"])[0], "india_eligible_remote")
        self.assertEqual(capture_jobs.himalayas_geography(["United States"])[0], "international_only")

    def test_himalayas_seniority_is_conservative(self):
        self.assertEqual(capture_jobs.himalayas_seniority(["Entry-level"], "Junior Software Engineer")[0], "fresher")
        self.assertEqual(capture_jobs.himalayas_seniority(["Entry-level"], "Senior Engineer")[0], "senior")
        self.assertEqual(capture_jobs.himalayas_seniority(["Mid-level", "Entry-level"], "Developer")[0], "mid")
        self.assertEqual(capture_jobs.himalayas_seniority([], "Junior Developer")[0], "junior")

    def test_himalayas_hides_ai_training_and_keeps_employment_type(self):
        self.assertIn("ai_training=hide", capture_jobs.HIMALAYAS_SEARCH)
        job = {
            "title": "AI/ML Trainee", "companyName": "Acme", "guid": "g1",
            "applicationLink": "https://example.com/job", "seniority": ["Entry-level"],
            "locationRestrictions": ["India"], "employmentType": "Intern",
            "description": "Train models.", "categories": ["ML"], "pubDate": 1765000000,
        }
        with mock.patch.object(capture_jobs, "fetch_json", lambda url: {"jobs": [job]}):
            rows = capture_jobs.himalayas(max_pages=1)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["employment_type"], "Intern")

    def test_himalayas_pagination_stops_only_on_an_empty_page(self):
        def make(n):
            return [{
                "title": "Software Engineer", "companyName": "Acme", "guid": "g",
                "applicationLink": "https://example.com/job", "seniority": ["Entry-level"],
                "locationRestrictions": ["India"], "employmentType": "Full Time",
                "description": "", "categories": [], "pubDate": 1765000000,
            } for _ in range(n)]
        pages = {1: {"jobs": make(20)}, 2: {"jobs": make(3)}, 3: {"jobs": []}}
        calls = []

        def fake(url):
            page = int(url.rsplit("page=", 1)[1])
            calls.append(page)
            return pages.get(page, {"jobs": []})

        with mock.patch.object(capture_jobs, "fetch_json", fake), \
                mock.patch.object(capture_jobs.time, "sleep", lambda _s: None):
            rows = capture_jobs.himalayas(max_pages=5)
        self.assertEqual(calls, [1, 2, 3])
        self.assertEqual(len(rows), 23)

    def test_diverse_pick_covers_each_role_family(self):
        rows = ([{"title": "Software Engineer"}] * 10
                + [{"title": "Machine Learning Engineer"}] * 2
                + [{"title": "Data Analyst"}] * 8)
        picked = capture_jobs.diverse_pick(rows, 9)
        titles = [row["title"] for row in picked]
        self.assertIn("Machine Learning Engineer", titles)
        self.assertIn("Data Analyst", titles)
        self.assertEqual(len(picked), 9)

    def test_synthetic_listings_are_labelled_and_have_no_link(self):
        rows = capture_jobs.synthetic_listings([], "2026-12-14T00:00:00+00:00")
        self.assertEqual(len(rows), 12 * len(capture_jobs.SYNTHETIC_TEMPLATES))
        for row in rows:
            self.assertTrue(row["synthetic"])
            self.assertEqual(row["source"], "Synthetic demo listing")
            self.assertEqual(row["url"], "")
            self.assertIsNone(row["apply_url"])
            self.assertEqual(row["geography"], "india_eligible_remote")
            self.assertIn(row["seniority"], capture_jobs.EARLY_CAREER_SENIORITY)

    def test_quota_buckets_do_not_crowd_out_india(self):
        self.assertIn("india_based", capture_jobs.QUOTAS)
        self.assertGreater(capture_jobs.QUOTAS["india_based"], 0)
        self.assertGreaterEqual(capture_jobs.MAX_TOTAL, sum(capture_jobs.QUOTAS.values()))


if __name__ == "__main__":
    unittest.main()
