# extra_requirements:
# wmill
"""Independent cookie-free probes plus both instances' aggregate telemetry."""
from datetime import datetime, timezone
import os
from urllib.request import HTTPRedirectHandler, Request, build_opener
from f.monitoring.site_samples import observation, resource_api
from f.monitoring.site_health import assess_site
from f.monitoring.site_alert_policy import stabilize

PROBES = ('https://goodwatch.app/', 'https://goodwatch.app/movie/238-the-godfather')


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
        report['status'] = 'unhealthy' if report['causes'] else 'unknown' if any(failed) or not seen['availability_complete'] else 'healthy'
    report['observation'] = seen
    if not daily_crawler:
        report['probe_failures'] = failed
        if any(failed):
            report['causes'] = sorted(set(report['causes'] + ['site_urgent']))
            report['status'] = 'unhealthy'
    return report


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
    report = build_report(seen, failed, daily_crawler, now)
    report['latest_job_id'] = os.environ.get('WM_JOB_ID')
    store = MonitoringStore()
    store.initialize()
    # Share the existing global lease and Discord backoff; never race delivery.
    if not store.acquire():
        if daily_crawler:
            # The daily schedule retries this failure rather than silently losing a day.
            raise RuntimeError('Daily crawler monitor lease busy; retry scheduled')
        return {**report, 'notification': 'lease_busy_retry_next_minute'}
    try:
        previous = store.get('pipeline:' + report['path']) or {}
        previous_report = previous.get('report', {})
        report = stabilize(previous_report, report, now, daily_crawler)
        webhook = wmill.get_variable('f/monitoring/discord_webhook_url') if notify else None
        report['notification'] = record_incident(store, report, now, webhook)
    finally:
        store.release()
    return report
