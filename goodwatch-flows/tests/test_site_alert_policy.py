from datetime import datetime, timedelta, timezone
from copy import deepcopy
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).parents[1] / 'windmill'))
from f.monitoring.site_alert_policy import stabilize

NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)


def report(causes=(), status=None):
    return {'status': status or ('unhealthy' if causes else 'healthy'),
            'causes': list(causes), 'crawler': 'unknown',
            'observation': {'crawler': {'edge_complete': False, 'verified_successes': []}}}


class SiteAlertPolicyTests(unittest.TestCase):
    def test_threshold_oscillation_never_opens_and_recovery_needs_three_checks(self):
        state = None
        for minute, causes in enumerate([['site_unavailable'], [], ['site_unavailable'], []]):
            state = stabilize(state, report(causes), NOW + timedelta(minutes=minute))
            self.assertEqual(state['status'], 'unknown')
        state = stabilize(state, report(['site_unavailable']), NOW + timedelta(minutes=4))
        state = stabilize(state, report(['site_unavailable']), NOW + timedelta(minutes=5))
        self.assertEqual(state['status'], 'unhealthy')
        for minute in (6, 7):
            state = stabilize(state, report(), NOW + timedelta(minutes=minute))
            self.assertEqual(state['status'], 'unknown')
        self.assertEqual(stabilize(state, report(), NOW + timedelta(minutes=8))['status'], 'healthy')

    def test_missing_data_and_time_gaps_cannot_count_as_recovery(self):
        state = stabilize({}, report(), NOW)
        state = stabilize(state, report(), NOW + timedelta(minutes=1))
        state = stabilize(state, report(status='unknown'), NOW + timedelta(minutes=2))
        self.assertEqual(state['stability']['good'], 0)
        state = stabilize(state, report(), NOW + timedelta(minutes=10))
        self.assertEqual(state['status'], 'unknown')
        self.assertEqual(state['stability']['good'], 1)

    def test_verified_denial_alerts_immediately_despite_origin_success(self):
        value = report(['crawler_denied'])
        value['observation']['crawler']['verified_successes'] = ['google:home','bing:title']
        self.assertEqual(stabilize({}, value, NOW)['status'], 'unhealthy')

    def test_expected_free_plan_edge_gap_is_unknown_without_action_needed(self):
        value = report(['crawler_evidence_missing'])
        value['observation']['crawler']['verified_successes'] = ['google:home','bing:title']
        state = None
        for day in range(5):
            state = stabilize(state, value, NOW + timedelta(days=day), daily=True)
            self.assertEqual(state['status'], 'unknown')
            self.assertEqual(state['causes'], [])
            self.assertEqual(state['coverage_limitation'], 'origin_access_observed_edge_incomplete')

    def test_missing_verified_origin_evidence_requires_two_daily_checks(self):
        value = report(['crawler_evidence_missing'])
        state = stabilize({}, value, NOW, daily=True)
        self.assertEqual(state['status'], 'unknown')
        state = stabilize(state, value, NOW + timedelta(hours=1), daily=True)
        self.assertEqual(state['status'], 'unknown')
        state = stabilize(state, value, NOW + timedelta(days=1), daily=True)
        self.assertEqual(state['causes'], ['crawler_evidence_missing'])
        self.assertEqual(state['status'], 'unhealthy')

    def test_a_new_problem_does_not_inherit_a_different_causes_streak(self):
        state = stabilize({}, report(['site_unavailable']), NOW)
        state = stabilize(state, report(['site_telemetry_missing']), NOW + timedelta(minutes=1))
        self.assertEqual(state['causes'], [])

    def test_one_failed_canonical_probe_alerts_on_second_check_without_double_debounce(self):
        from f.monitoring.site_check import build_report
        seen = {'canonical_failures': 1, 'telemetry_fresh': True, 'availability_complete': True,
                'crawler': {'observed_at': NOW.isoformat(), 'edge_complete': False}}
        first = build_report(seen, [False, True], False, NOW)
        state = stabilize({}, first, NOW)
        self.assertEqual(state['status'], 'unknown')
        second = build_report(seen, [False, True], False, NOW + timedelta(minutes=1))
        self.assertEqual(stabilize(state, second, NOW + timedelta(minutes=1))['status'], 'unhealthy')

    def test_durable_delivery_does_not_flap_or_repeat_a_daily_unknown(self):
        from f.monitoring.incidents import record_incident
        class Store:
            rows = {}
            def get(self, key): return deepcopy(self.rows.get(key))
            def put(self, key, kind, pipeline, value): self.rows[key] = deepcopy(value)
            def assert_owner(self): pass
        store, sent, state = Store(), [], None
        def deliver(url, notice):
            sent.append(notice['kind'])
            return {'delivered': True, 'message_id': 'fixture', 'error_code': None, 'retry_after_seconds': 0}
        causes = [['site_unavailable'], [], ['site_unavailable'], [],
                  ['site_unavailable'], ['site_unavailable'], [], [], []]
        for minute, value in enumerate(causes):
            at = NOW + timedelta(minutes=minute)
            state = stabilize(state, {**report(value), 'path': 'f/monitoring/site_health'}, at)
            record_incident(store, state, at, 'fixture-webhook', deliver)
        self.assertEqual(sent, ['incident', 'recovery'])
