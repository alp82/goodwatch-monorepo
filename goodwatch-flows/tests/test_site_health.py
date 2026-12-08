from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).parents[1] / 'windmill'))
from f.monitoring.site_health import assess_site

NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)

class SiteHealthTests(unittest.TestCase):
    def test_missing_is_unknown(self):
        self.assertEqual(assess_site({}, NOW)['crawler'], 'unknown')

    def test_verified_denial_beats_success(self):
        evidence = {'observed_at': NOW.isoformat(), 'edge_complete': True,
                    'verified_successes': ['google:home','google:title','bing:home','bing:title','robots','sitemap']}
        self.assertEqual(assess_site({'crawler': evidence}, NOW)['crawler'], 'pass')
        evidence['verified_denials'] = 1
        self.assertEqual(assess_site({'crawler': evidence}, NOW)['crawler'], 'fail')
        evidence['observed_at'] = '2026-12-01T00:00:00+00:00'
        self.assertEqual(assess_site({'crawler': evidence}, NOW)['crawler'], 'unknown')

    def test_missing_availability_never_resolves(self):
        evidence = {'observed_at': NOW.isoformat(), 'edge_complete': True,
                    'verified_successes': ['google:home','google:title','bing:home','bing:title','robots','sitemap']}
        self.assertEqual(assess_site({'crawler': evidence}, NOW)['status'], 'unknown')
        evidence['persistent_verified_errors'] = 1
        self.assertEqual(assess_site({'crawler': evidence}, NOW)['crawler'], 'fail')

    def test_availability_denominators(self):
        self.assertIn('site_urgent', assess_site({'origin': {'documents': 100, 'unavailable': 11, 'member_documents': 100, 'member_unavailable': 11, 'seconds': 300}}, NOW)['causes'])
        self.assertNotIn('site_unavailable', assess_site({'edge': {'documents': 99, 'unavailable': 99, 'seconds': 300}}, NOW)['causes'])
        self.assertNotIn('site_unavailable', assess_site({'shed': {'eligible': 100, 'rejected': 3, 'seconds': 120}}, NOW)['causes'])

    def test_flood_does_not_set_visitor_severity(self):
        seen = {'origin': {'documents': 1955, 'unavailable': 757, 'seconds': 300},
                'navigation': {'documents': 765, 'unavailable': 6, 'seconds': 300}}
        self.assertNotIn('site_unavailable', assess_site(seen, NOW)['causes'])
        seen['navigation']['unavailable'] = 20
        causes = assess_site(seen, NOW)['causes']
        self.assertIn('site_unavailable', causes)
        self.assertNotIn('site_urgent', causes)
        seen['navigation']['unavailable'] = 77
        self.assertIn('site_urgent', assess_site(seen, NOW)['causes'])

    def test_synthetic_probes_do_not_warm_an_experiment_cohort_url(self):
        import csv
        from f.monitoring.site_check import PROBES, CONFIRMATION_PROBES
        manifest = Path(__file__).parents[2] / 'docs/research/discovery-search/sitewide-experiment-sample.csv'
        with manifest.open() as source:
            cohort = {row['url'] for row in csv.DictReader(source)}
        self.assertTrue(set(PROBES + CONFIRMATION_PROBES).isdisjoint(cohort))
