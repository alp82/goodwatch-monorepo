"""Isolated real Traefik v2 test; localhost fixture HTTP only, no databases or dotenv."""
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import socket
import ssl
import subprocess
import tempfile
from threading import Condition, Event, Thread
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from verified_search import HEADER, overlay


class ReservedPoolIntegration(unittest.TestCase):
    def test_anonymous_saturation_does_not_consume_verified_pool(self):
        released = Event()
        condition = Condition()
        active = 0

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                nonlocal active
                if self.path.endswith('/hold'):
                    with condition:
                        active += 1
                        condition.notify_all()
                    released.wait(20)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({'proofPresent': HEADER in self.headers}).encode())

            def do_HEAD(self):
                self.send_response(200)
                self.end_headers()

            def log_message(self, *_):
                pass

        backend = ThreadingHTTPServer(('localhost', 0), Handler)
        worker = Thread(target=backend.serve_forever, daemon=True)
        worker.start()
        with socket.socket() as sock:
            sock.bind(('localhost', 0))
            port = sock.getsockname()[1]
        name = 'gw-verified-test-' + secrets.token_hex(5)
        secret = secrets.token_hex(32)
        config = overlay(secret, capacity=2)
        config['http']['routers']['gw-webapp-verified-search-https']['tls'] = {}
        config['http']['routers']['anonymous'] = dict(
            entryPoints=['https'], rule='Host(`goodwatch.app`)', priority=1000,
            middlewares=['anonymous-cap'], service='gw-webapp', tls={})
        config['http']['middlewares'].update({
            'anonymous-cap': {'inFlightReq': {'amount': 4, 'sourceCriterion': {'requestHost': True}}},
            'gw-webapp-retry': {'retry': {'attempts': 2}}})
        config['http']['services'] = {'gw-webapp': {'loadBalancer': {
            'servers': [{'url': f'http://localhost:{backend.server_port}'}]}}}
        context = ssl._create_unverified_context()

        def fetch(path, headers=None, method='GET'):
            request = Request(f'https://localhost:{port}{path}', headers={'Host': 'goodwatch.app', **(headers or {})}, method=method)
            try:
                with urlopen(request, timeout=15, context=context) as response:
                    return response.status, {} if method == 'HEAD' else json.load(response)
            except HTTPError as error:
                status = error.code
                error.close()
                return status, {}

        with tempfile.TemporaryDirectory() as directory:
            config_path = Path(directory) / 'routes.yaml'
            config_path.write_text(json.dumps(config))
            config_path.chmod(0o600)
            try:
                subprocess.run(['docker', 'run', '-d', '--name', name, '--network', 'host',
                                '-v', f'{directory}:/dynamic:ro', 'traefik:v2.10.7',
                                f'--entrypoints.https.address=localhost:{port}',
                                '--providers.file.directory=/dynamic', '--providers.file.watch=true'],
                               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
                for _ in range(100):
                    try:
                        if fetch('/robots.txt')[0] == 200:
                            break
                    except (URLError, OSError):
                        pass
                    time.sleep(.1)
                else:
                    self.fail('Isolated proxy did not become ready')
                with ThreadPoolExecutor(max_workers=20) as pool:
                    holds = [pool.submit(fetch, '/hold') for _ in range(4)]
                    with condition:
                        self.assertTrue(condition.wait_for(lambda: active == 4, timeout=10))
                    for agent in ['Chrome', 'Googlebot/2.1', 'bingbot/2.0']:
                        self.assertEqual(fetch('/movie/fixture', {'User-Agent': agent})[0], 429)
                        self.assertEqual(fetch('/movie/fixture', {'User-Agent': agent, HEADER: 'forged'})[0], 429)
                    for path in ['/movie/fixture', '/show/fixture', '/person/fixture', '/movies', '/shows/top', '/all', '/robots.txt', '/sitemaps/sitemap.xml']:
                        status, data = fetch(path, {HEADER: secret})
                        self.assertEqual(status, 200, path)
                        self.assertEqual(data, {'proofPresent': False})
                    self.assertEqual(fetch('/movie/fixture', {HEADER: secret}, method='HEAD')[0], 200)
                    self.assertEqual(fetch('/api/search', {HEADER: secret})[0], 429)
                    self.assertEqual(fetch('/movies-other', {HEADER: secret})[0], 429)
                    self.assertEqual(fetch('/movie/fixture', {HEADER: secret}, method='POST')[0], 429)
                    verified_holds = [pool.submit(fetch, '/movie/hold', {HEADER: secret}) for _ in range(2)]
                    with condition:
                        self.assertTrue(condition.wait_for(lambda: active == 6, timeout=10))
                    self.assertEqual(fetch('/movie/fixture', {HEADER: secret})[0], 429)
                    released.set()
                    for future in holds + verified_holds:
                        self.assertEqual(future.result()[0], 200)
            finally:
                released.set()
                subprocess.run(['docker', 'rm', '-f', name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                backend.shutdown()
                backend.server_close()
                worker.join(timeout=3)
