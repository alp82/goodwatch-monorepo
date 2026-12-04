import json
import secrets
import unittest
from verified_search import HEADER, overlay, predicate, transform_rules


class VerifiedSearchTests(unittest.TestCase):
    def test_authentication_scope_and_header_stripping(self):
        secret = secrets.token_hex(32)
        config = overlay(secret)['http']
        router = config['routers']['gw-webapp-verified-search-https']
        self.assertIn(secret, router['rule'])
        self.assertNotIn('User-Agent', router['rule'])
        self.assertIn('Path(`/movies`)', router['rule'])
        self.assertNotIn('PathPrefix(`/movies`)', router['rule'])
        self.assertEqual(router['priority'], 1080)
        self.assertEqual(config['middlewares']['gw-verified-search-in-flight']['inFlightReq']['amount'], 16)
        self.assertEqual(config['middlewares']['gw-verified-search-strip']['headers']['customRequestHeaders'][HEADER], '')

    def test_nonverified_and_filter_requests_lose_client_supplied_proof(self):
        rules = transform_rules(secrets.token_hex(32))
        self.assertEqual(rules[0]['expression'], 'not ' + rules[1]['expression'])
        self.assertIn('cf.client.bot', predicate())
        self.assertIn('http.request.uri.query eq ""', predicate())
        self.assertIn('http.request.method in {"GET" "HEAD"}', predicate())
        self.assertEqual(rules[0]['action_parameters']['headers'][HEADER.lower()]['operation'], 'remove')
        self.assertEqual(rules[1]['action_parameters']['headers'][HEADER.lower()]['operation'], 'set')

    def test_no_secret_interpolation_or_unbounded_capacity(self):
        for secret in ['x', '` || Host(`bad`)']:
            with self.assertRaises(ValueError):
                overlay(secret)
        with self.assertRaises(ValueError):
            overlay(secrets.token_hex(32), 1000)

    def test_cli_writes_private_output_and_refuses_checkout_destination(self):
        import os
        from pathlib import Path
        import subprocess
        import sys
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            secret = Path(directory) / 'credential'
            secret.write_text(secrets.token_hex(32))
            output = Path(directory) / 'routes.yaml'
            command = [sys.executable, str(Path(__file__).with_name('verified_search.py')),
                       '--secret-file', str(secret), '--output']
            subprocess.run(command + [str(output)], check=True, capture_output=True)
            self.assertEqual(os.stat(output).st_mode & 0o777, 0o600)
            self.assertIn('http', json.loads(output.read_text()))
            forbidden = Path(__file__).with_name('must-not-create.yaml')
            result = subprocess.run(command + [str(forbidden)], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(forbidden.exists())
