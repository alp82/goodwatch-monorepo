"""Site availability and authenticated crawler evidence. Inputs contain aggregates only.

Collectors must establish identity at trusted ingress; a user-agent is never evidence.
Absent/stale edge coverage is unknown even when origin successes exist.
"""
from datetime import datetime, timedelta, timezone


def document_share(window, prefix=''):
    documents = window.get(prefix + 'documents', 0)
    if documents < 100 or window.get('seconds') != 300:
        return 0
    return window.get(prefix + 'unavailable', 0) / documents


def assess_site(observation, now):
    causes = []
    origin = observation.get('origin', {})
    navigation = observation.get('navigation', {})
    broad = max(document_share(origin), document_share(observation.get('edge', {})))
    share = max(document_share(origin, 'member_'), document_share(navigation))
    # A busy scraper can produce real 503s on the anonymous router. Keep those
    # diagnostic until a visitor signal in the same window corroborates impact.
    confirmed = ((origin.get('seconds') == 300 and origin.get('member_unavailable', 0) > 0)
                 or (navigation.get('seconds') == 300 and navigation.get('unavailable', 0) > 0)
                 or observation.get('canonical_failures', 0) > 0 or observation.get('confirmation_failures', 0) > 0)
    if confirmed:
        share = max(share, broad)
    unconfirmed = broad > .02 and not confirmed
    if share > .02:
        causes.append('site_unavailable')
    if share > .10:
        causes.append('site_urgent')
    if observation.get('canonical_failures', 0) >= 2:
        causes.append('site_urgent')
    evidence = observation.get('crawler', {})
    fresh = False
    try:
        at = datetime.fromisoformat(evidence['observed_at'])
        fresh = now - timedelta(hours=24) <= at <= now
    except (KeyError, ValueError, TypeError):
        pass
    denied = fresh and (evidence.get('verified_denials', 0) > 0 or evidence.get('persistent_verified_errors', 0) > 0)
    if denied:
        causes.append('crawler_denied')
    required = {'google:home', 'google:title', 'bing:home', 'bing:title', 'robots', 'sitemap'}
    crawler = ('fail' if denied else 'pass' if fresh
               and evidence.get('edge_complete') is True
               and required <= set(evidence.get('verified_successes', [])) else 'unknown')
    if crawler == 'unknown':
        causes.append('crawler_evidence_missing')
    return {'path': 'f/monitoring/site_health',
            'status': 'unhealthy' if causes else 'healthy' if observation.get('availability_complete') is True and not unconfirmed else 'unknown',
            'unconfirmed_document_errors': unconfirmed,
            'crawler': crawler, 'causes': sorted(set(causes)),
            'observed_at': now.isoformat()}


def main(observation: dict, notify: bool = True):
    """Run from the private telemetry collector, every minute and on crawler denials.

    Reuses the existing durable incident and Discord retry path. No new destination.
    Raw logs/addresses must never be supplied to this script.
    """
    import wmill
    from f.monitoring.store import MonitoringStore
    from f.monitoring.incidents import record_incident
    now = datetime.now(timezone.utc)
    report = assess_site(observation, now)
    store = MonitoringStore()
    store.initialize()
    if not store.acquire():
        raise RuntimeError('Site monitor lease busy')
    try:
        webhook = wmill.get_variable('f/monitoring/discord_webhook_url') if notify else None
        report['notification'] = record_incident(store, report, now, webhook)
    finally:
        store.release()
    return report
