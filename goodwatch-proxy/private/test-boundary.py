#!/usr/bin/env python3
"""Exercise the real Traefik boundary against a harmless mock, with no Docker socket.

Requires Docker and PyYAML. Uses the production Traefik version. No production calls.
"""
import json
import pathlib
import ssl
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid

import yaml


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def request(port, path, method="GET", tls=True):
    url = f"{'https' if tls else 'http'}://127.0.0.1:{port}{path}"
    req = urllib.request.Request(url, method=method, headers={"Host": "coolify.goodwatch.app"})
    try:
        with urllib.request.urlopen(req, context=ssl._create_unverified_context(), timeout=3) as response:
            return response.status, response.read().decode()
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode()


def main():
    prefix = "gw-boundary-test-" + uuid.uuid4().hex[:8]
    network, mock, proxy = prefix, prefix + "-mock", prefix + "-proxy"
    try:
        with tempfile.TemporaryDirectory(prefix=prefix) as directory:
            path = pathlib.Path(directory)
            config = yaml.safe_load(pathlib.Path(__file__).with_name("coolify-public-boundary.yaml").read_text())
            for router in config["http"]["routers"].values():
                if "tls" in router:
                    router["tls"] = {}  # Local generated certificate; production uses ACME.
            config["http"]["services"] = {"coolify": {"loadBalancer": {"servers": [{"url": f"http://{mock}:8080"}]}}}
            # Simulate Coolify regenerating its unrestricted dashboard and realtime routes.
            for name, rule in {
                "generated-dashboard": "Host(`coolify.goodwatch.app`)",
                "generated-terminal": "Host(`coolify.goodwatch.app`) && PathPrefix(`/terminal/ws`)",
                "generated-realtime": "Host(`coolify.goodwatch.app`) && PathPrefix(`/app`)",
            }.items():
                config["http"]["routers"][name] = {"entryPoints": ["https"], "rule": rule, "service": "coolify", "tls": {}}
            (path / "dynamic.yaml").write_text(yaml.safe_dump(config))
            (path / "Caddyfile").write_text('http://:8080 {\n respond "mock deployment receiver" 200\n}\n')
            docker("network", "create", network)
            docker("run", "-d", "--name", mock, "--network", network,
                   "-v", f"{path}/Caddyfile:/etc/caddy/Caddyfile:ro", "caddy:2.11.7")
            docker("run", "-d", "--name", proxy, "--network", network,
                   "-p", "127.0.0.1::8443", "-p", "127.0.0.1::8080",
                   "-v", f"{path}/dynamic.yaml:/etc/traefik/dynamic.yaml:ro", "traefik:v3.1.7",
                   "--providers.file.filename=/etc/traefik/dynamic.yaml",
                   "--entrypoints.https.address=:8443", "--entrypoints.http.address=:8080")
            ports = json.loads(docker("inspect", proxy))[0]["NetworkSettings"]["Ports"]
            https = ports["8443/tcp"][0]["HostPort"]
            http = ports["8080/tcp"][0]["HostPort"]
            for attempt in range(30):
                try:
                    if request(https, "/")[0] == 403:
                        break
                except (OSError, urllib.error.URLError):
                    pass
                time.sleep(0.2)
            else:
                raise AssertionError(docker("logs", proxy))
            cases = [
                ("GET", "/", 403), ("GET", "/login", 403),
                ("POST", "/api/v1/deploy", 403), ("GET", "/terminal/ws", 403),
                ("GET", "/app/test", 403), ("POST", "/apps/test", 403),
                ("POST", "/webhooks/payments/stripe", 403),
                ("GET", "/webhooks/source/github/install", 403),
                ("POST", "/webhooks/source/github/install", 403),
                ("GET", "/webhooks/source/github/events/manual", 403),
                ("POST", "/webhooks/source/github/events/manual/extra", 403),
                ("POST", "/webhooks/source/unknown/events", 403),
            ]
            for provider in ["github", "gitlab", "bitbucket", "gitea"]:
                for suffix in ["", "/manual"]:
                    cases.append(("POST", f"/webhooks/source/{provider}/events{suffix}", 200))
            for method, url, expected in cases:
                status, body = request(https, url, method)
                assert status == expected, (method, url, expected, status, body)
                if expected == 200:
                    assert body == "mock deployment receiver"
            assert request(http, "/", tls=False)[0] == 403
            assert request(http, "/webhooks/source/github/events/manual", "POST", tls=False)[0] == 403
            print(f"PASS: {len(cases) + 2} public boundary cases; generated dashboard routes remain blocked")
    finally:
        for name in [proxy, mock]:
            subprocess.run(["docker", "rm", "-f", name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        subprocess.run(["docker", "network", "rm", network], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
