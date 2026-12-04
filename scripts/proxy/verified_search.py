"""Render a private Traefik overlay and narrowly owned Cloudflare header rules.

Only rendered output contains a credential. Never write it into a checkout.
"""
import argparse
import json
import os
from pathlib import Path
import re

HEADER = 'GW-Verified-Search'
HOST = 'goodwatch.app'
EXACT = ['/', '/movies', '/shows', '/all', '/robots.txt', '/sitemap.xml']
PREFIXES = ['/movie/', '/show/', '/person/', '/movies/', '/shows/', '/all/', '/sitemaps/']
REFS = ['gw_verified_search_strip', 'gw_verified_search_set']


def predicate():
    paths = [f'http.request.uri.path eq "{p}"' for p in EXACT]
    paths += [f'starts_with(http.request.uri.path, "{p}")' for p in PREFIXES]
    return (f'(http.host eq "{HOST}" and cf.client.bot and '
            '(lower(http.user_agent) contains "googlebot" or lower(http.user_agent) contains "bingbot") '
            'and http.request.method in {"GET" "HEAD"} and http.request.uri.query eq "" and ('
            + ' or '.join(paths) + '))')


def check_secret(secret):
    if not re.fullmatch(r'[0-9a-f]{64}', secret):
        raise ValueError('Expected a privately generated 256-bit hex credential')


def transform_rules(secret):
    check_secret(secret)
    return [dict(ref=REFS[0], description='GoodWatch: remove untrusted search admission proof',
                 expression='not ' + predicate(), action='rewrite', enabled=True,
                 action_parameters={'headers': {HEADER.lower(): {'operation': 'remove'}}}),
            dict(ref=REFS[1], description='GoodWatch: attest verified canonical Google and Bing fetches',
                 expression=predicate(), action='rewrite', enabled=True,
                 action_parameters={'headers': {HEADER.lower(): {'operation': 'set', 'value': secret}}})]


def overlay(secret, capacity=16):
    check_secret(secret)
    if not 1 <= capacity <= 64:
        raise ValueError('Capacity must remain bounded')
    paths = [f'Path(`{p}`)' for p in EXACT] + [f'PathPrefix(`{p}`)' for p in PREFIXES]
    rule = (f'Host(`{HOST}`) && Headers(`{HEADER}`, `{secret}`) && '
            '(Method(`GET`) || Method(`HEAD`)) && (' + ' || '.join(paths) + ')')
    return {'http': {
        'routers': {'gw-webapp-verified-search-https': {
            'entryPoints': ['https'], 'rule': rule, 'priority': 1080,
            'middlewares': ['gw-verified-search-strip', 'gw-verified-search-in-flight', 'gw-webapp-retry'],
            'service': 'gw-webapp', 'tls': {'certResolver': 'letsencrypt'}}},
        'middlewares': {
            'gw-verified-search-strip': {'headers': {'customRequestHeaders': {HEADER: ''}}},
            'gw-verified-search-in-flight': {'inFlightReq': {'amount': capacity, 'sourceCriterion': {'requestHost': True}}}}}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--secret-file', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    checkout = Path(__file__).resolve().parents[2]
    output = args.output.resolve()
    if output.is_relative_to(checkout):
        raise ValueError('Credential-bearing output must stay outside the checkout')
    secret = args.secret_file.read_text().strip()
    # JSON is a YAML subset accepted by the file provider. Keep parsing/deployment dependency-free.
    output.parent.mkdir(parents=True, exist_ok=True)
    with os.fdopen(os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as stream:
        json.dump(overlay(secret), stream, indent=2)
        stream.write('\n')


if __name__ == '__main__':
    main()
