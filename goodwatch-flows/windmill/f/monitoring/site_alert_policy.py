"""Sustain availability incidents and recoveries; keep expected edge gaps diagnostic."""
from f.monitoring.site_samples import timestamp


def stabilize(previous, report, now, daily=False):
    report = dict(report)
    previous = previous or {}
    state = previous.get('stability', {})
    same_day = False
    try:
        gap = (now - timestamp(state['observed_at'])).total_seconds()
        fresh = 0 < gap <= (36 * 3600 if daily else 150)
        same_day = daily and timestamp(state['observed_at']).date() == now.date()
    except (KeyError, ValueError, TypeError):
        fresh = False
    counts = state.get('bad', {}) if fresh else {}
    causes = set(report['causes'])
    if daily and report['crawler'] == 'unknown':
        evidence = report['observation']['crawler']
        successes = set(evidence.get('verified_successes', []))
        origin_seen = all(any(key in successes for key in (bot + ':home', bot + ':title')) for bot in ('google', 'bing'))
        if origin_seen and evidence.get('edge_complete') is not True:
            causes.discard('crawler_evidence_missing')
            report['coverage_limitation'] = 'origin_access_observed_edge_incomplete'
        report['status'] = 'unhealthy' if causes else 'unknown'
    bad = {cause: min(2, counts.get(cause, 0) + (0 if same_day and cause in counts else 1)) for cause in causes}
    held = sorted(cause for cause, count in bad.items() if count >= 2 or cause == 'crawler_denied')
    good = 0
    if report['status'] == 'healthy' and not causes:
        prior_good = state.get('good', 0) if fresh else 0
        good = min(3, prior_good + (0 if same_day and prior_good else 1))
    report['observed_causes'] = sorted(causes)
    report['causes'] = held
    report['status'] = 'unhealthy' if held else 'healthy' if good >= 3 else 'unknown'
    report['stability'] = {'observed_at': now.isoformat(), 'bad': bad, 'good': good}
    return report


def main():
    pass
