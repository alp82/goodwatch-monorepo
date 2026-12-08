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

    def test_shedding_checks_more_public_routes_and_anonymous_errors_require_evidence(self):
        from f.monitoring.site_check import build_report, needs_confirmation
        seen = {'shed': {'seconds': 120, 'eligible': 100, 'rejected': 3},
                'telemetry_fresh': True, 'availability_complete': True, 'canonical_failures': 0}
        self.assertTrue(needs_confirmation(seen))
        self.assertEqual(build_report(seen, [False] * 4, False, NOW)['status'], 'healthy')
        seen['origin'] = {'documents': 100, 'unavailable': 4, 'seconds': 300}
        result = build_report(seen, [False] * 4, False, NOW)
        self.assertTrue(result['unconfirmed_document_errors'])
        self.assertEqual((result['status'], result['causes']), ('unknown', []))
        seen['confirmation_failures'] = 1
        self.assertEqual(build_report(seen, [False, False, True, False], False, NOW)['causes'], ['site_urgent'])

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

    def test_completed_observations_survive_delivery_lease_contention(self):
        from types import SimpleNamespace
        from unittest.mock import patch
        from f.monitoring import site_check
        resources = {}
        def request(method, path, **kwargs):
            if method == 'GET':
                value = resources.get(path.removeprefix('resources/get/'))
                return {'value': value} if value is not None else None
            data = kwargs['json']
            key = data.get('path') or path.removeprefix('resources/update_value/')
            resources[key] = data['value']
        class BusyStore:
            def initialize(self):
                pass
            def acquire(self):
                return False
        with patch.dict(sys.modules, {'wmill': SimpleNamespace(), 'f.monitoring.store': SimpleNamespace(MonitoringStore=BusyStore)}), patch.object(site_check, 'resource_api', return_value=request), patch.object(site_check, 'probe', return_value=True), patch.object(site_check, 'observation', return_value={}), patch.object(site_check, 'build_report', side_effect=lambda *args: {**report(['site_unavailable']), 'path': 'f/monitoring/site_health', 'observed_at': args[-1].isoformat()}), patch.object(site_check, 'datetime') as clock:
            clock.now.return_value = NOW
            first = site_check.main(notify=False)
            clock.now.return_value = NOW + timedelta(minutes=1)
            second = site_check.main(notify=False)
        self.assertEqual(first['status'], 'unknown')
        self.assertEqual(second['status'], 'unhealthy')
        self.assertEqual(second['causes'], ['site_unavailable'])
        self.assertEqual(second['notification'], 'lease_busy_retry_next_minute')
        self.assertEqual(resources['f/monitoring/site_availability_stability']['stability']['bad'], {'site_unavailable': 2})

    def test_sustained_incident_is_retained_when_healthy_before_delivery_lock(self):
        from types import SimpleNamespace
        from unittest.mock import patch
        from f.monitoring import site_check
        resources, ledger = {}, {}
        attempts = iter([False, False, True, True, True])
        def request(method, path, **kwargs):
            if method == 'GET':
                value = resources.get(path.removeprefix('resources/get/'))
                return {'value': value} if value is not None else None
            data = kwargs['json']
            resources[data.get('path') or path.removeprefix('resources/update_value/')] = data['value']
        class Store:
            def initialize(self):
                pass
            def acquire(self):
                return next(attempts)
            def release(self):
                pass
            def assert_owner(self):
                pass
            def get(self, key):
                return ledger.get(key)
            def put(self, key, kind, path, payload):
                ledger[key] = payload
        reports = iter([report(['site_unavailable']), report(['site_unavailable']), report(), report(), report()])
        def build(*args):
            return {**next(reports), 'path': 'f/monitoring/site_health', 'observed_at': args[-1].isoformat()}
        with patch.dict(sys.modules, {'wmill': SimpleNamespace(), 'f.monitoring.store': SimpleNamespace(MonitoringStore=Store)}), patch.object(site_check, 'resource_api', return_value=request), patch.object(site_check, 'probe', return_value=True), patch.object(site_check, 'observation', return_value={}), patch.object(site_check, 'build_report', side_effect=build), patch.object(site_check, 'datetime') as clock:
            for minute in range(3):
                clock.now.return_value = NOW + timedelta(minutes=minute)
                result = site_check.main(notify=False)
        incident = ledger['pipeline:f/monitoring/site_health']['incident']
        self.assertTrue(incident['active'])
        self.assertEqual(incident['pending_notification']['causes'], ['site_unavailable'])
        self.assertEqual(result['status'], 'unknown')
        self.assertEqual(result['delivery_observed_at'], (NOW + timedelta(minutes=1)).isoformat())
        self.assertIsNotNone(resources['f/monitoring/site_availability_stability']['pending'])
        # Simulate confirmed Discord delivery in the durable ledger. The next
        # check acknowledges the retained observation; the third healthy check
        # may then resolve normally without opening another incident.
        incident.update(last_notified_at=NOW.isoformat(), announced_causes=['site_unavailable'], pending_notification=None)
        with patch.dict(sys.modules, {'wmill': SimpleNamespace(), 'f.monitoring.store': SimpleNamespace(MonitoringStore=Store)}), patch.object(site_check, 'resource_api', return_value=request), patch.object(site_check, 'probe', return_value=True), patch.object(site_check, 'observation', return_value={}), patch.object(site_check, 'build_report', side_effect=build), patch.object(site_check, 'datetime') as clock:
            for minute in (3, 4):
                clock.now.return_value = NOW + timedelta(minutes=minute)
                result = site_check.main(notify=False)
        self.assertIsNone(resources['f/monitoring/site_availability_stability']['pending'])
        self.assertEqual(result['status'], 'healthy')
        self.assertFalse(ledger['pipeline:f/monitoring/site_health']['incident']['active'])
