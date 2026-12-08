from copy import deepcopy
from datetime import datetime, timedelta, timezone
import importlib.util
import ipaddress
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parents[1] / 'windmill'))
from f.monitoring.site_samples import merge, observation, resource_api, validate

spec = importlib.util.spec_from_file_location('site_collector', Path(__file__).parents[2] / 'scripts/proxy/site_collector.py')
collector = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collector)
NOW = datetime(2026, 12, 4, tzinfo=timezone.utc)
PASS = 'goodwatch_overload_admission_total{eligibility="eligible",outcome="pass"}'
SHED = 'goodwatch_overload_admission_total{eligibility="eligible",outcome="shed"}'


def sample(instance='page-a', at=NOW, passed=100, shed=0):
    value = {'instance': instance, 'observed_at': at.isoformat(),
             'started_at': (NOW - timedelta(hours=1)).isoformat(),
             'metrics': {PASS: passed, SHED: shed}}
    if instance == 'page-a':
        value.update(proxy={'seconds': 300, 'documents': 100, 'unavailable': 0,
                            'proxy_refused': 0, 'origin_refused': 0,
                            'origin_errors': 0, 'successes': 100, 'redirects': 0},
                     proxy_complete=True,
                     crawler={'successes': {}, 'denials': {}, 'errors': {}})
    return value


class SiteSamplesTests(unittest.TestCase):
    def test_denominator_sums_both_instances_without_overlapping_proxy_windows(self):
        states = []
        for instance in ('page-a', 'page-b'):
            state = merge({}, sample(instance, NOW - timedelta(seconds=120)), NOW)
            states.append(merge(state, sample(instance, passed=200, shed=5), NOW))
        seen = observation(states, NOW, 0)
        self.assertTrue(seen['availability_complete'])
        self.assertEqual(seen['shed'], {'eligible': 210, 'rejected': 10, 'seconds': 120})
        self.assertEqual(seen['origin']['documents'], 100)
        self.assertFalse(seen['crawler']['edge_complete'])

    def test_restart_stale_and_truncated_data_never_mean_healthy(self):
        state = merge({}, sample(at=NOW - timedelta(seconds=120)), NOW)
        fresh = sample()
        fresh['started_at'] = NOW.isoformat()
        state = merge(state, fresh, NOW)
        for states in ([state, {}], [state, state]):
            self.assertFalse(observation(states, NOW, 0)['availability_complete'])
        self.assertFalse(observation([state, {}], NOW + timedelta(minutes=3), 0)['availability_complete'])
        fresh['proxy_complete'] = False
        state = merge({}, fresh, NOW)
        self.assertNotIn('origin', observation([state, {}], NOW, 0))

    def test_fresh_restart_is_unknown_without_a_false_stale_collector_alarm(self):
        states = [merge({}, sample(instance), NOW) for instance in ('page-a', 'page-b')]
        seen = observation(states, NOW, 0)
        self.assertTrue(seen['telemetry_fresh'])
        self.assertFalse(seen['availability_complete'])

    def test_schema_rejects_raw_data_and_nonfinite_or_unbounded_inputs(self):
        for field, value in [('address', 'private'), ('metrics', {'unknown': 1}), ('metrics', {'goodwatch_filter_pressure{user="handle"}': 1}), ('metrics', {PASS: float('nan')}), ('instance', 'other')]:
            bad = sample()
            bad[field] = value
            with self.assertRaises((ValueError, KeyError)):
                validate(bad, NOW)

    def test_history_is_bounded_and_late_delivery_does_not_replace_new_data(self):
        state = {}
        for minute in range(10):
            at = NOW + timedelta(minutes=minute)
            state = merge(state, sample(at=at), at)
        self.assertEqual(len(state['history']), 7)
        self.assertEqual(merge(state, sample(at=at - timedelta(minutes=1)), at), state)

    def test_real_attested_router_requires_trusted_peer_and_ua_alone_cannot_prove_identity(self):
        peer = str(ipaddress.ip_address(0x7f000001))
        ranges = [peer + '/32']
        row = {'RequestHost': 'goodwatch.app', 'StartUTC': NOW.isoformat(), 'RequestPath': '/movie/fixture',
               'RequestMethod': 'GET', 'DownstreamStatus': 429, 'OriginDuration': 0,
               'RouterName': 'gw-webapp-https@file', 'ClientHost': peer,
               'request_User-Agent': 'Googlebot'}
        window, evidence, complete = collector.summarize_logs([json.dumps(row)], NOW, ranges)
        self.assertTrue(complete)
        self.assertEqual(window['proxy_refused'], 1)
        self.assertEqual(evidence['denials'], {})
        row['RouterName'] = 'gw-webapp-verified-search-https@file'
        _, evidence, _ = collector.summarize_logs([json.dumps(row)], NOW, [])
        self.assertEqual(evidence['denials'], {})
        _, evidence, _ = collector.summarize_logs([json.dumps(row)], NOW, ranges)
        self.assertEqual(set(evidence['denials']), {'google:title'})

    def test_truncation_and_loader_errors_do_not_become_complete_document_evidence(self):
        row = {'RequestHost': 'goodwatch.app', 'StartUTC': NOW.isoformat(), 'RequestPath': '/movies/top?_data=route',
               'RequestMethod': 'GET', 'DownstreamStatus': 503}
        previous = collector.LIMIT
        try:
            collector.LIMIT = 2
            window, _, complete = collector.summarize_logs([json.dumps(row)] * 2, NOW, [])
        finally:
            collector.LIMIT = previous
        self.assertFalse(complete)
        self.assertEqual(window['documents'], 0)

    def test_other_hosts_blank_data_queries_and_filter_limits_cannot_hide_or_create_outages(self):
        base = {'RequestHost': 'goodwatch.app', 'StartUTC': NOW.isoformat(),
                'RequestMethod': 'GET', 'DownstreamStatus': 429,
                'RequestPath': '/movies/top?genres=Drama'}
        foreign = {**base, 'RequestHost': 'other.invalid', 'RequestPath': '/'}
        blank_data = {**base, 'RequestPath': '/movies/top?_data='}
        canonical = {**base, 'RequestPath': '/show/fixture'}
        window, _, complete = collector.summarize_logs(map(json.dumps, [base, foreign, blank_data, canonical]), NOW, [])
        self.assertTrue(complete)
        self.assertEqual(window['documents'], 2)
        self.assertEqual(window['unavailable'], 1)
        named = {**canonical, 'RouterName': 'gw-webapp-crawler-https@file'}
        window, _, _ = collector.summarize_logs([json.dumps(named)], NOW, [])
        self.assertEqual(window['unavailable'], 0)
        self.assertEqual(window['crawler_limited'], 1)
        for rows in ([], ['plain log'], [json.dumps(foreign)]):
            self.assertFalse(collector.summarize_logs(rows, NOW, [])[2])
        invalid = {**canonical, 'StartUTC': 'unreadable'}
        self.assertFalse(collector.summarize_logs(map(json.dumps, [canonical, invalid]), NOW, [])[2])

    def test_named_crawler_failures_do_not_page_or_dilute_visitor_failures(self):
        from f.monitoring.site_health import assess_site
        base = {'RequestHost': 'goodwatch.app', 'StartUTC': NOW.isoformat(),
                'RequestMethod': 'GET', 'RequestPath': '/person/fixture'}
        def rows(router, status, count):
            return [json.dumps(dict(base, RouterName=router, DownstreamStatus=status))] * count
        traffic = rows('gw-webapp-https@file', 200, 100)
        crawler = 'gw-webapp-crawler-https@file'
        traffic += rows(crawler, 503, 60) + rows(crawler, 200, 400)
        window, _, _ = collector.summarize_logs(traffic, NOW, [])
        self.assertNotIn('site_unavailable', assess_site({'origin': window}, NOW)['causes'])
        traffic += rows('gw-webapp-https@file', 503, 3)
        window, _, _ = collector.summarize_logs(traffic, NOW, [])
        self.assertTrue(assess_site({'origin': window}, NOW)['unconfirmed_document_errors'])
        self.assertNotIn('site_unavailable', assess_site({'origin': window}, NOW)['causes'])
        base['RequestPath'] = '/discover?q=fixture'
        traffic += rows('gw-webapp-member-https@file', 503, 1)
        window, _, _ = collector.summarize_logs(traffic, NOW, [])
        self.assertNotIn('site_unavailable', assess_site({'origin': window}, NOW)['causes'])

    def test_activated_navigation_uses_both_instances_across_a_full_window(self):
        from f.monitoring.site_health import assess_site
        states = []
        for instance in ('page-a', 'page-b'):
            history = []
            for minutes, passed, errors in ((5, 400, 0), (2, 430, 1), (0, 450, 2)):
                row = sample(instance, NOW - timedelta(minutes=minutes))
                for outcome, value in (('served', passed), ('unavailable', errors)):
                    row['metrics']['goodwatch_activated_navigation_total{outcome="' + outcome + '"}'] = value
                history.append(validate(row, NOW - timedelta(minutes=minutes)))
            states.append({'history': history})
        seen = observation(states, NOW, 0)
        self.assertEqual(seen['navigation'], {'documents': 104, 'unavailable': 4, 'seconds': 300})
        self.assertIn('site_unavailable', assess_site(seen, NOW)['causes'])
        states[0]['history'][0]['started_at'] = (NOW - timedelta(days=1)).isoformat()
        self.assertNotIn('navigation', observation(states, NOW, 0))

    def test_nanosecond_proxy_timestamps_are_truncated_for_old_host_python(self):
        row = {'RequestHost': 'goodwatch.app', 'StartUTC': NOW.isoformat().replace('+00:00', '.123456789Z'),
               'RequestPath': '/show/fixture', 'RequestMethod': 'GET', 'DownstreamStatus': 200}
        window, _, complete = collector.summarize_logs([json.dumps(row)], NOW + timedelta(seconds=1), [])
        self.assertTrue(complete)
        self.assertEqual(window['successes'], 1)
        # RFC3339Nano also trims trailing zeroes, producing fractions of any length.
        row['StartUTC'] = NOW.isoformat().replace('+00:00', '.12345Z')
        self.assertTrue(collector.summarize_logs([json.dumps(row)], NOW + timedelta(seconds=1), [])[2])

    def test_crawler_denials_survive_overlapping_windows_then_expire(self):
        value = sample()
        value['crawler']['denials']['google:title'] = NOW.isoformat()
        state = merge({}, value, NOW)
        state = merge(state, sample(at=NOW + timedelta(minutes=1)), NOW + timedelta(minutes=1))
        self.assertEqual(observation([state, {}], NOW + timedelta(minutes=1), 0)['crawler']['verified_denials'], 1)
        state = merge(state, sample(at=NOW + timedelta(hours=25)), NOW + timedelta(hours=25))
        self.assertEqual(state['crawler']['denials'], {})

    def test_missing_resource_is_allowed_only_for_reads(self):
        client = SimpleNamespace(request=lambda *args, **kwargs: SimpleNamespace(status_code=404))
        with patch.dict(sys.modules, {'wmill': SimpleNamespace(Windmill=lambda **kwargs: SimpleNamespace(client=client))}):
            request = resource_api()
            self.assertIsNone(request('GET', 'resources/get/missing'))
            with self.assertRaises(RuntimeError):
                request('POST', 'resources/update_value/missing', json={'value': {}})

    def test_credentials_cannot_be_submitted_to_insecure_or_different_destinations(self):
        for endpoint in ('http://windmill.goodwatch.app/api/w/goodwatch/jobs/run/p/f/monitoring/site_ingest', 'https://other.invalid/api/w/goodwatch/jobs/run/p/f/monitoring/site_ingest'):
            with tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / 'config.json'
                path.write_text(json.dumps({'endpoint': endpoint}))
                with patch.object(collector, 'collect') as collect:
                    with self.assertRaises(ValueError):
                        collector.main(path)
                    collect.assert_not_called()
