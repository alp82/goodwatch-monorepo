"""Bounded aggregate telemetry; no addresses, URLs, cookies, or raw logs."""
from datetime import datetime, timedelta, timezone
import math
import re

SERIES = re.compile(r'^goodwatch_(?:activated_navigation_total\{outcome="(?:served|unavailable)"\}|overload_admission_total\{eligibility="(?:eligible|exempt)",outcome="(?:pass|canonical-reserve|shed)"\}|filter_(?:admission_total\{outcome="(?:admitted|rejected)"\}|pressure|active|cache\{kind="(?:entries|bytes|flights|waiters)"\}|result_total\{result="(?:aborted|busy|timeout|private|hit|stale|coalesced|miss)"\})|process_(?:resident_memory_bytes|heap_used_bytes|uptime_seconds|event_loop_delay_seconds\{quantile="(?:0.5|0.99|max)"\})|edge_client_address_unknown_total\{kind="(?:health|metrics|static|data|document|other)"\}|edge_client_address_total\{outcome="(?:cloudflare|unkeyed|invalid|direct|unknown)"\})$')
EVIDENCE_KEYS = {'robots', 'sitemap'} | {bot + ':' + page for bot in ('google', 'bing') for page in ('home', 'title', 'person', 'browse')}
REQUIRED_PROXY_KEYS = {'documents', 'unavailable', 'seconds', 'proxy_refused', 'origin_refused', 'origin_errors', 'successes', 'redirects'}
OPTIONAL_REQUIRED_PROXY_KEYS = {'crawler_limited', 'member_documents', 'member_unavailable'}


def navigation_window(history):
    latest = history[-1]
    for prior in reversed(history[:-1]):
        age = (timestamp(latest['observed_at']) - timestamp(prior['observed_at'])).total_seconds()
        if not 275 <= age <= 325 or latest['started_at'] != prior['started_at']:
            continue
        deltas = []
        for outcome in ('served', 'unavailable'):
            key = 'goodwatch_activated_navigation_total{outcome="' + outcome + '"}'
            if key not in latest['metrics'] or key not in prior['metrics']:
                return None
            deltas.append(latest['metrics'][key] - prior['metrics'][key])
        if min(deltas) >= 0:
            return {'documents': sum(deltas), 'unavailable': deltas[1]}
    return None


def timestamp(value):
    at = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if at.tzinfo is None:
        raise ValueError('Timezone required')
    return at


def validate(sample, now):
    if not isinstance(sample, dict) or set(sample) - {'instance', 'observed_at', 'started_at', 'metrics', 'proxy', 'crawler', 'proxy_complete'}:
        raise ValueError('Invalid sample fields')
    if sample['instance'] not in {'page-a', 'page-b'}:
        raise ValueError('Unknown instance')
    at = timestamp(sample['observed_at'])
    if not now - timedelta(minutes=3) <= at <= now + timedelta(seconds=15):
        raise ValueError('Stale sample')
    timestamp(sample['started_at'])
    readings = sample['metrics']
    if not isinstance(readings, dict) or not 1 <= len(readings) <= 160:
        raise ValueError('Invalid metric count')
    for key, value in readings.items():
        if not SERIES.fullmatch(key) or not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value) or not 0 <= value <= 10**18:
            raise ValueError('Invalid metric')
    if sample['instance'] == 'page-b' and set(sample) & {'proxy', 'crawler', 'proxy_complete'}:
        raise ValueError('Proxy telemetry belongs to primary')
    if 'proxy' in sample:
        if (set(sample['proxy']) - REQUIRED_PROXY_KEYS - OPTIONAL_PROXY_KEYS or REQUIRED_PROXY_KEYS - set(sample['proxy'])
                or sample['proxy']['seconds'] != 300 or type(sample['proxy_complete']) is not bool):
            raise ValueError('Invalid proxy window')
        if any(type(value) is not int or not 0 <= value <= 100000 for value in sample['proxy'].values()):
            raise ValueError('Invalid proxy counts')
    if 'crawler' in sample:
        if set(sample['crawler']) != {'successes', 'denials', 'errors'}:
            raise ValueError('Invalid crawler fields')
        for kind, entries in sample['crawler'].items():
            if not isinstance(entries, dict) or set(entries) - EVIDENCE_KEYS:
                raise ValueError('Invalid crawler evidence')
            for value in entries.values():
                times = value if kind == 'errors' else [value]
                if not isinstance(times, list) or len(times) > 100:
                    raise ValueError('Invalid crawler timestamps')
                for stamp in times:
                    if not at - timedelta(minutes=6) <= timestamp(stamp) <= at:
                        raise ValueError('Stale crawler evidence')
    return sample


def merge(previous, sample, now):
    sample = validate(sample, now)
    previous = previous or {}
    history = previous.get('history', [])
    if history and timestamp(sample['observed_at']) <= timestamp(history[-1]['observed_at']):
        return previous
    # Keep seven snapshots; five-minute proxy windows are snapshots, never summed.
    history = [item for item in history if timestamp(item['observed_at']) >= now - timedelta(minutes=7)]
    result = {'history': (history + [sample])[-7:], 'crawler': {}}
    for kind in ('successes', 'denials', 'errors'):
        entries = dict(previous.get('crawler', {}).get(kind, {}))
        for key, value in sample.get('crawler', {}).get(kind, {}).items():
            if kind == 'errors':
                value = sorted(set(entries.get(key, []) + value))[-100:]
            entries[key] = value
        if kind == 'errors':
            entries = {key: [stamp for stamp in values if timestamp(stamp) >= now - timedelta(hours=24)] for key, values in entries.items()}
            entries = {key: values for key, values in entries.items() if values}
        else:
            entries = {key: value for key, value in entries.items() if timestamp(value) >= now - timedelta(hours=24)}
        result['crawler'][kind] = entries
    return result


def observation(states, now, canonical_failures):
    result = {'canonical_failures': canonical_failures, 'availability_complete': False}
    fresh = []
    navigation = []
    eligible = rejected = 0
    shed_complete = True
    for state in states:
        history = state.get('history', [])
        if not history or not now - timedelta(seconds=150) <= timestamp(history[-1]['observed_at']) <= now + timedelta(seconds=15):
            shed_complete = False
            continue
        latest = history[-1]
        fresh.append(latest)
        window = navigation_window(history)
        if window is not None:
            navigation.append(window)
        candidates = [item for item in history[:-1] if 105 <= (timestamp(latest['observed_at']) - timestamp(item['observed_at'])).total_seconds() <= 150 and item['started_at'] == latest['started_at']]
        if not candidates:
            shed_complete = False
            continue
        before = candidates[-1]
        deltas = {}
        for key in set(before['metrics']) | set(latest['metrics']):
            if key.startswith('goodwatch_overload_admission_total{eligibility="eligible",'):
                delta = latest['metrics'].get(key, 0) - before['metrics'].get(key, 0)
                if delta < 0:
                    shed_complete = False
                deltas[key] = max(0, delta)
        if not deltas:
            shed_complete = False
        eligible += sum(deltas.values())
        rejected += sum(value for key, value in deltas.items() if 'outcome="shed"' in key)
    if len(navigation) == 2:
        result['navigation'] = {key: sum(item[key] for item in navigation) for key in ('documents', 'unavailable')}
        result['navigation']['seconds'] = 300
    if len(fresh) == 2 and shed_complete:
        result['shed'] = {'eligible': eligible, 'rejected': rejected, 'seconds': 120}
    primary = next((item for item in fresh if item['instance'] == 'page-a'), {})
    result['telemetry_fresh'] = len(fresh) == 2 and primary.get('proxy_complete') is True
    if primary.get('proxy_complete'):
        result['origin'] = primary['proxy']
    result['availability_complete'] = len(fresh) == 2 and shed_complete and primary.get('proxy_complete') is True
    evidence = states[0].get('crawler', {})
    # Attested origin requests prove successes/denials, but cannot prove edge completeness.
    result['crawler'] = {'observed_at': now.isoformat(), 'edge_complete': False,
                         'verified_successes': [key for key, at in evidence.get('successes', {}).items() if timestamp(at) >= now - timedelta(hours=24)],
                         'verified_denials': sum(timestamp(at) >= now - timedelta(hours=24) for at in evidence.get('denials', {}).values()),
                         'persistent_verified_errors': sum(len([at for at in values if timestamp(at) >= now - timedelta(hours=24)]) >= 2 for values in evidence.get('errors', {}).values())}
    result['instances'] = [{key: item[key] for key in ('instance', 'observed_at', 'metrics')} for item in fresh]
    return result


def resource_api():
    import wmill
    client = wmill.Windmill(workspace='goodwatch').client

    def request(method, path, **kwargs):
        response = client.request(method, '/w/goodwatch/' + path, timeout=10, **kwargs)
        if response.status_code == 404 and method == 'GET':
            return None
        if response.status_code not in {200, 201}:
            raise RuntimeError('Site telemetry resource API failed')
        return response.json() if method == 'GET' else True
    return request


def main():
    pass
