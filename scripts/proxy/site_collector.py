"""Private host collector. Only bounded aggregates leave the host; no raw log export.

Run once per minute with a root-owned JSON config (instance, endpoint, token,
cloudflare_ranges). The token may run only f/monitoring/site_ingest. No listener.
"""
from __future__ import annotations

import ipaddress
import json
import math
from pathlib import Path
import re
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from urllib.request import HTTPRedirectHandler, Request, build_opener

LIMIT = 100000
METRICS = re.compile(r'^goodwatch_(?:activated_navigation_total\{outcome="(?:served|unavailable)"\}|overload_admission_total\{eligibility="(?:eligible|exempt)",outcome="(?:pass|canonical-reserve|shed)"\}|filter_(?:admission_total\{outcome="(?:admitted|rejected)"\}|pressure|active|cache\{kind="(?:entries|bytes|flights|waiters)"\}|result_total\{result="(?:aborted|busy|timeout|private|hit|stale|coalesced|miss)"\})|process_(?:resident_memory_bytes|heap_used_bytes|uptime_seconds|event_loop_delay_seconds\{quantile="(?:0.5|0.99|max)"\})|edge_client_address_unknown_total\{kind="(?:health|metrics|static|data|document|other)"\}|edge_client_address_total\{outcome="(?:cloudflare|unkeyed|invalid|direct|unknown)"\})$')


def metrics(text):
    result = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) != 2 or not METRICS.fullmatch(parts[0]):
            continue
        value = float(parts[1])
        if not math.isfinite(value) or value < 0:
            raise ValueError('Invalid metric')
        result[parts[0]] = value
    if len(result) > 160:
        raise ValueError('Too many metric series')
    return result


def family(path):
    path = path.split('?', 1)[0]
    if path == '/':
        return 'home'
    if re.fullmatch(r'/(?:movie|show|person)/[^/]+', path):
        return 'person' if path.startswith('/person/') else 'title'
    if path == '/robots.txt':
        return 'robots'
    if path.startswith('/sitemap'):
        return 'sitemap'
    if re.match(r'^/(?:movies|shows|all|discover)(?:/|$)', path):
        return 'browse'
    return None


def summarize_logs(lines, now, cloudflare_ranges):
    networks = [ipaddress.ip_network(value) for value in cloudflare_ranges]
    window = {'documents': 0, 'unavailable': 0, 'seconds': 300, 'member_documents': 0, 'member_unavailable': 0,
              'proxy_refused': 0, 'origin_refused': 0, 'origin_errors': 0,
              'successes': 0, 'redirects': 0, 'crawler_limited': 0}
    evidence = {'successes': {}, 'denials': {}, 'errors': {}}
    count = 0
    recognized = 0
    covers_boundary = False
    invalid = 0
    for line in lines:
        count += 1
        if count > LIMIT:
            break
        row = None
        try:
            row = json.loads(line)
            if row.get('RequestHost') != 'goodwatch.app':
                continue
            # Proxy hosts include Python3.8: its ISO parser rejects Traefik nanoseconds.
            stamp = re.sub(r'\.(\d+)(?=[+-]|$)', lambda match: '.' + (match.group(1) + '000000')[:6], row['StartUTC'].replace('Z', '+00:00'))
            at = datetime.fromisoformat(stamp)
            if at <= now - timedelta(minutes=5):
                covers_boundary = True
            if not now - timedelta(minutes=5) <= at <= now:
                continue
            path = row.get('RequestPath', '')
            kind = family(path)
            if not kind or row.get('RequestMethod') not in {'GET', 'HEAD'}:
                continue
            status = int(row['DownstreamStatus'])
            recognized += 1
            # Loader calls are work but not the document alarm's denominator.
            from urllib.parse import parse_qs, urlsplit
            if '_data' not in parse_qs(urlsplit(path).query, keep_blank_values=True):
                refused = status in {429, 503}
                source = 'proxy_refused' if row.get('OriginDuration', 0) == 0 else 'origin_refused'
                window[source] += int(refused)
                window['origin_errors'] += int(status >= 500 and not refused)
                if row.get('RouterName') == 'gw-webapp-crawler-https@file':
                    window['crawler_limited'] += int(status == 429)
                    continue
                window['documents'] += 1
                window['successes'] += int(200 <= status < 300)
                window['redirects'] += int(300 <= status < 400)
                # Deliberate filter429 is a separate outcome, not a site outage.
                unavailable = status >= 500 or (status == 429 and '?' not in path)
                window['unavailable'] += int(unavailable)
                if row.get('RouterName') == 'gw-webapp-member-https@file':
                    window['member_documents'] += 1
                    window['member_unavailable'] += int(unavailable)
            if row.get('RouterName') != 'gw-webapp-verified-search-https@file':
                continue
            try:
                peer = ipaddress.ip_address(row['ClientHost'])
            except (KeyError, ValueError, TypeError):
                # Missing identity is unknown crawler evidence; the document outcome remains valid.
                continue
            if not any(peer in network for network in networks):
                continue
            ua = row.get('request_User-Agent', '').lower()
            bot = 'google' if 'googlebot' in ua else 'bing' if 'bingbot' in ua else None
            if not bot or '?' in path:
                continue
            key = kind if kind in {'robots', 'sitemap'} else bot + ':' + kind
            if status == 200:
                evidence['successes'][key] = at.isoformat()
            elif status in {401, 403, 429}:
                evidence['denials'][key] = at.isoformat()
            elif status >= 500:
                errors = evidence['errors'].setdefault(key, [])
                if len(errors) < 100:
                    errors.append(at.isoformat())
        except (ValueError, KeyError, TypeError):
            if isinstance(row, dict) and row.get('RequestHost') == 'goodwatch.app':
                invalid += 1
            continue
    # A saturated tail is never complete evidence.
    return window, evidence, (count < LIMIT or covers_boundary) and recognized > 0 and invalid == 0


def command(args, timeout=15):
    return subprocess.check_output(args, timeout=timeout, stderr=subprocess.DEVNULL, text=True)


def collect(config, now):
    ids = command(['docker', 'ps', '-q']).split()
    containers = json.loads(command(['docker', 'inspect'] + ids)) if ids else []
    apps = [item for item in containers if any('goodwatch-webapp' in (net.get('Aliases') or [])
            for net in item['NetworkSettings']['Networks'].values())]
    if len(apps) != 1:
        raise RuntimeError('Expected one serving page instance')
    app = apps[0]
    address = next(net['IPAddress'] for net in app['NetworkSettings']['Networks'].values()
                   if 'goodwatch-webapp' in (net.get('Aliases') or []))
    with build_opener(NoRedirect()).open('http://' + address + ':9464/metrics', timeout=5) as response:
        data = response.read(2_000_001)
    if len(data) > 2_000_000:
        raise RuntimeError('Metric response too large')
    sample = {'instance': config['instance'], 'observed_at': now.isoformat(),
              'started_at': app['State']['StartedAt'], 'metrics': metrics(data.decode())}
    if config['instance'] == 'page-a':
        # Stream to bound collector memory even under a flood.
        proxy = json.loads(command(['docker', 'inspect', 'coolify-proxy']))[0]
        files = [arg.split('=', 1)[1] for arg in proxy['Args'] if arg.lower().startswith('--accesslog.filepath=')]
        log_command = (['docker', 'exec', 'coolify-proxy', 'tail', '-n', str(LIMIT), files[0]] if files else
                       ['docker', 'logs', '--since', '5m', '--tail', str(LIMIT), 'coolify-proxy'])
        proc = subprocess.Popen(log_command, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True)
        try:
            import threading
            timer = threading.Timer(20, proc.kill)
            timer.start()
            window, evidence, complete = summarize_logs(proc.stdout, now, config['cloudflare_ranges'])
            proc.wait(timeout=2)
            sample.update(proxy=window, crawler=evidence,
                          proxy_complete=complete and proc.returncode == 0)
        finally:
            timer.cancel()
            if proc.poll() is None:
                proc.kill()
            proc.wait()
            proc.stdout.close()
    return sample


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def main(path):
    config = json.loads(Path(path).read_text())
    from urllib.parse import urlsplit
    endpoint = urlsplit(config['endpoint'])
    if (endpoint.scheme != 'https' or endpoint.hostname != 'windmill.goodwatch.app'
            or endpoint.port not in {None, 443} or endpoint.username or endpoint.password
            or endpoint.query or endpoint.fragment
            or endpoint.path != '/api/w/goodwatch/jobs/run/p/f/monitoring/site_ingest'):
        raise ValueError('Untrusted telemetry destination')
    sample = collect(config, datetime.now(timezone.utc))
    request = Request(config['endpoint'], method='POST',
                      data=json.dumps({'sample': sample}).encode(),
                      headers={'Authorization': 'Bearer ' + config['token'],
                               'Content-Type': 'application/json'})
    with build_opener(NoRedirect()).open(request, timeout=10) as response:
        if response.status not in {200, 201, 202}:
            raise RuntimeError('Telemetry not accepted')
    print(json.dumps({'instance': config['instance'], 'submitted': True}))


if __name__ == '__main__':
    try:
        main(sys.argv[1])
    except Exception as error:
        # Exception messages could contain private endpoints or raw responses.
        print('Site collection failed: ' + type(error).__name__, file=sys.stderr)
        raise SystemExit(1)
