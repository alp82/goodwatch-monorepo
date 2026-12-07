# extra_requirements:
# wmill
"""Independent cookie-free probes plus both instances' aggregate telemetry."""
from datetime import datetime, timezone
import os
from urllib.request import HTTPRedirectHandler, Request, build_opener
from f.monitoring.site_samples import observation, resource_api
from f.monitoring.site_health import assess_site, document_share
from f.monitoring.site_alert_policy import stabilize

PROBES = ('https://goodwatch.app/', 'https://goodwatch.app/movie/581526-deliver-us-from-evil')

# Only exercise the person and discovery routes when incoming telemetry warrants it.
CONFIRMATION_PROBES = ('https://goodwatch.app/person/31-tom-hanks', 'https://goodwatch.app/discover')


def needs_confirmation(seen):
    shed = seen.get('shed', {})
    return (document_share(seen.get('origin', {})) > .02
            or (shed.get('seconds') == 120 and shed.get('eligible', 0) >= 100
                and shed.get('rejected', 0) / shed['eligible'] > .02))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def probe(url):
    try:
        request = Request(url, headers={'User-Agent': 'GoodWatch-Availability/1.0', 'Accept': 'text/html'})
        with build_opener(NoRedirect()).open(request, timeout=8) as response:
            return response.status == 200 and 'text/html' in response.headers.get('Content-Type', '') and b'<html' in response.read(65536).lower()
    except Exception:
        return False


def build_report(seen, failed, daily_crawler, now):
    report = assess_site(seen, now)
    if daily_crawler:
        report['path'] = 'f/monitoring/site_crawlers'
        report['causes'] = [cause for cause in report['causes'] if cause.startswith('crawler_')]
        report['status'] = 'unhealthy' if report['causes'] else 'healthy'
    else:
        report['causes'] = [cause for cause in report['causes'] if cause != 'crawler_evidence_missing']
        if not seen['telemetry_fresh']:
            report['causes'].append('site_telemetry_missing')
        report['status'] = 'unhealthy' if report['causes'] else 'unknown' if any(failed) or report['unconfirmed_document_errors'] or not seen['availability_complete'] else 'healthy'
    report['observation'] = seen
    if not daily_crawler:
        report['probe_failures'] = failed
        if any(failed):
            report['causes'] = sorted(set(report['causes'] + ['site_urgent']))
            report['status'] = 'unhealthy'
    return report



def persist_stability(request, report, now, daily_crawler):
    # This script has concurrency_limit=1. Observations must survive contention
    # on the separate global Discord delivery lease, without touching its ledger.
    path = 'f/monitoring/site_' + ('crawler' if daily_crawler else 'availability') + '_stability'
    old = request('GET', 'resources/get/' + path)
    report = stabilize(old['value'] if old else None, report, now, daily_crawler)
    pending = old['value'].get('pending') if old else None
    if report['status'] == 'unhealthy':
        if pending:
            pending = {**pending, 'causes': sorted(set(pending['causes']) | set(report['causes']))}
        else:
            pending = {key: report[key] for key in ('path', 'status', 'causes', 'latest_job_id', 'observed_at')}
    value = {'stability': report['stability'], 'pending': pending}
    if old:
        request('POST', 'resources/update_value/' + path, json={'value': value})
    else:
        request('POST', 'resources/create', json={'path': path, 'value': value, 'resource_type': 'state'})
    return report, path, value


def main(daily_crawler: bool = False, notify: bool = True):
    import wmill
    from f.monitoring.store import MonitoringStore
    from f.monitoring.incidents import record_incident
    now = datetime.now(timezone.utc)
    request = resource_api()
    states = []
    for instance in ('page_a', 'page_b'):
        state = request('GET', 'resources/get/f/monitoring/site_' + instance + '_state')
        states.append(state['value'] if state else {})
    failed = [not probe(url) for url in PROBES]
    failures = sum(failed)
    seen = observation(states, now, failures)
    if not daily_crawler and needs_confirmation(seen):
        failed.extend(not probe(url) for url in CONFIRMATION_PROBES)
        seen['confirmation_failures'] = sum(failed[len(PROBES):])
    report = build_report(seen, failed, daily_crawler, now)
    report['latest_job_id'] = os.environ.get('WM_JOB_ID')
    report, state_path, stability = persist_stability(request, report, now, daily_crawler)
    store = MonitoringStore()
    store.initialize()
    # Share the existing global lease and Discord backoff; never race delivery.
    if not store.acquire():
        if daily_crawler:
            # The daily schedule retries this failure rather than silently losing a day.
            raise RuntimeError('Daily crawler monitor lease busy; retry scheduled')
        return {**report, 'notification': 'lease_busy_retry_next_minute'}
    try:
        webhook = wmill.get_variable('f/monitoring/discord_webhook_url') if notify else None
        pending = stability.get('pending')
        delivery_report = pending or report
        report['notification'] = record_incident(store, delivery_report, now, webhook)
        if pending:
            report['delivery_observed_at'] = pending['observed_at']
            incident = (store.get('pipeline:' + report['path']) or {}).get('incident', {})
            if incident.get('last_notified_at') and set(pending['causes']).issubset(incident.get('announced_causes', [])):
                stability['pending'] = None
                request('POST', 'resources/update_value/' + state_path, json={'value': stability})
    finally:
        store.release()
    return report
