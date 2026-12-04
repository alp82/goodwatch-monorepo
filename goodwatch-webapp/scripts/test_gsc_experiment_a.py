"""Offline safety checks: python3 -m unittest test_gsc_experiment_a."""
import datetime
import unittest
from unittest.mock import Mock
from gsc_experiment_a import read_cohort, fetch_queries


class ExperimentTest(unittest.TestCase):
    def test_frozen_pairs_have_five_test_and_five_control(self):
        rows = read_cohort()
        self.assertEqual(len(rows), 10)
        self.assertEqual(rows[0]["url"], "https://goodwatch.app/show/108978-reacher")
        self.assertEqual(rows[-1]["url"], "https://goodwatch.app/movie/863-toy-story-2")

    def test_queries_are_read_only_and_filter_exact_url(self):
        gsc = Mock(SITE="sc-domain:goodwatch.app", BASE="https://example.test")
        gsc.request.return_value = {"rows": [{"keys": ["movies like interstellar"], "impressions": 2}]}
        url = "https://goodwatch.app/movie/157336-interstellar"
        rows = fetch_queries(gsc, url, datetime.date(2026, 12, 1), datetime.date(2026, 12, 7))
        self.assertEqual(rows[0]["impressions"], 2)
        method, endpoint, body = gsc.request.call_args.args
        self.assertEqual(method, "POST")
        self.assertTrue(endpoint.endswith("/searchAnalytics/query"))
        self.assertEqual(body["dimensionFilterGroups"][0]["filters"][0],
                         {"dimension": "page", "operator": "equals", "expression": url})
        self.assertEqual(body["dataState"], "final")


if __name__ == "__main__":
    unittest.main()
