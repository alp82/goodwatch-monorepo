"""Disposable Docker fixture: real app, CrateDB, Redis, native auth and Traefik.

Inputs are private public-catalog exports and schema-only member tables. Never
loads a production environment file or connects to an external database.
"""

from __future__ import annotations
import importlib.util
import ipaddress
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time
from urllib.request import Request, urlopen

REPO = Path(__file__).resolve().parents[2]
APP = REPO / "goodwatch-webapp"
HERE = Path(__file__).resolve().parent
PUBLIC_TABLES = set(
    "movie show person person_appeared_in person_worked_on movie_series season streaming_availability streaming_service media_image media_video genre country language age_certification trope trope_catalog trope_catalog_page translation availability_history catalog_correction".split()
)
MEMBER_TABLES = set(
    "user_setting user_score user_wishlist user_watch_log user_watch_state user_favorite user_skipped user_not_interested user_profile user_account".split()
)


class Fixture:
    def __init__(self, output, catalog, schemas=None, pressure_mode_off=False):
        self.output = Path(output).resolve()
        if self.output.is_relative_to(REPO):
            raise ValueError("Private fixture output must be outside the repository")
        if (self.output / "resources.json").exists():
            raise ValueError(
                "Use a fresh output directory; existing fixtures are preserved"
            )
        self.output.mkdir(parents=True, exist_ok=True)
        os.chmod(self.output, 0o700)
        self.catalog_file = Path(catalog).resolve()
        self.catalog = self.read_export(self.catalog_file)
        self.extra = self.read_export(Path(schemas).resolve()) if schemas else {}
        self.name = "gw-application-replay-" + secrets.token_hex(4)
        self.resources = {
            "network": self.name,
            "crate": self.name + "-db",
            "redis": self.name + "-redis",
            "apps": [],
            "pressure_mode_off": pressure_mode_off,
        }
        self.owned = []
        self.network_created = False
        self.docker_host = None

    @staticmethod
    def read_export(path):
        if path.stat().st_size > 50_000_000:
            raise ValueError("Fixture input exceeds50MB")
        data = json.loads(path.read_text())
        if not isinstance(data, dict) or set(data) - PUBLIC_TABLES - MEMBER_TABLES:
            raise ValueError(
                "Only allowlisted catalog or empty member schemas may be imported"
            )
        for name, table in data.items():
            if len(table["rows"]) > 1000 or name in MEMBER_TABLES and table["rows"]:
                raise ValueError(
                    "Member records cannot be imported; catalog seed is bounded"
                )
            if not table["ddl"].startswith(
                'CREATE TABLE IF NOT EXISTS "doc"."' + name + '"'
            ):
                raise ValueError("Unexpected fixture table definition")
        return data

    def docker(self, *args):
        return subprocess.check_output(
            [
                "docker",
                *(["--host", self.docker_host] if self.docker_host else []),
                *args,
            ],
            env={
                key: value
                for key, value in os.environ.items()
                if key != "DOCKER_CONTEXT"
            },
            text=True,
            stderr=subprocess.PIPE,
        ).strip()

    def inspect(self, name):
        return json.loads(self.docker("inspect", name))[0]

    def save(self):
        path = self.output / "resources.json"
        path.write_text(json.dumps(self.resources))
        path.chmod(0o600)
        return path

    def container(
        self, suffix, image, command=(), env=None, mounts=(), aliases=(), limits=()
    ):
        name = self.name + "-" + suffix
        args = [
            "run",
            "-d",
            "--name",
            name,
            "--label",
            "goodwatch.application-replay=" + self.name,
            "--network",
            self.name,
            *limits,
        ]
        for alias in aliases:
            args += ["--network-alias", alias]
        for key, value in (env or {}).items():
            args += ["-e", key + "=" + str(value)]
        for source, target, mode in mounts:
            args += ["-v", str(source) + ":" + str(target) + ":" + mode]
        # Track the chosen name before creation so a failed start is cleaned too.
        self.owned.append(name)
        self.docker(*args, image, *command)
        return name

    def address(self, name):
        return self.inspect(name)["NetworkSettings"]["Networks"][self.name]["IPAddress"]

    def sql(self, stmt, args=None, bulk=None):
        body = {"stmt": stmt}
        if args is not None:
            body["args"] = args
        if bulk is not None:
            body["bulk_args"] = bulk
        request = Request(
            self.resources["crate_url"],
            method="POST",
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urlopen(request, timeout=60) as response:
            result = json.load(response)
        if any(
            row.get("error") or row.get("error_message")
            for row in result.get("results", [])
        ):
            raise RuntimeError("Fixture database bulk write failed")
        return result

    def create_network(self):
        endpoint = json.loads(self.docker("context", "inspect"))[0]["Endpoints"][
            "docker"
        ]["Host"]
        if (
            not endpoint.startswith("unix://")
            or os.environ.get("DOCKER_HOST", endpoint) != endpoint
        ):
            raise ValueError("Local Docker socket required")
        self.docker_host = endpoint
        self.resources["docker_host"] = endpoint
        used = []
        for ident in self.docker("network", "ls", "-q").split():
            network = json.loads(self.docker("network", "inspect", ident))[0]
            used += [
                ipaddress.ip_network(item["Subnet"])
                for item in network["IPAM"].get("Config", []) or []
                if item.get("Subnet")
            ]
        base = 0x0AF00000
        candidates = [
            ipaddress.ip_network((base + index * 256, 24)) for index in range(256)
        ]
        subnet = next(
            value
            for value in candidates
            if not any(value.overlaps(other) for other in used if other.version == 4)
        )
        self.docker(
            "network",
            "create",
            "--internal",
            "--subnet",
            str(subnet),
            "--label",
            "goodwatch.application-replay=" + self.name,
            self.name,
        )
        self.network_created = True

    def build(self):
        build = self.output / "build"
        env = {"PATH": os.environ["PATH"], "NODE_ENV": "production"}
        result = subprocess.check_output(
            ["node", str(HERE / "prepare-build.mjs"), str(APP), str(build)],
            env=env,
            text=True,
        )
        config = result.strip().splitlines()[-1]
        with (self.output / "build.log").open("w") as log:
            subprocess.run(
                [
                    "node",
                    str(APP / "node_modules/@remix-run/dev/dist/cli.js"),
                    "vite:build",
                    "--config",
                    config,
                ],
                cwd=APP,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                check=True,
            )
        self.resources["build"] = str(build)

    def databases(self):
        self.container(
            "db",
            "crate:6.4.6",
            [
                "-Cdiscovery.type=single-node",
                "-Ccluster.name=" + self.name,
                "-Cnode.name=fixture",
                "-Cnetwork.host=0.0.0.0",
            ],
            env={"CRATE_HEAP_SIZE": "1g"},
            aliases=["fixture-db"],
            limits=["--memory", "3g", "--tmpfs", "/data:rw,size=2g,mode=777"],
        )
        self.resources["crate_url"] = (
            "http://" + self.address(self.resources["crate"]) + ":4200/_sql"
        )
        deadline = time.monotonic() + 120
        while True:
            try:
                if self.sql("SELECT name FROM sys.cluster")["rows"][0][0] == self.name:
                    break
            except Exception:
                if time.monotonic() > deadline:
                    raise RuntimeError("Fixture database did not start") from None
                time.sleep(1)
        self.container(
            "redis",
            "redis:7.2",
            ["redis-server", "--save", "", "--appendonly", "no"],
            aliases=["fixture-redis"],
            limits=["--tmpfs", "/data:rw,size=64m,mode=777"],
        )
        self.resources["redis_address"] = self.address(self.resources["redis"])
        cache = self.container(
            "cache",
            "redis:7.2",
            [
                "redis-server",
                "--cluster-enabled",
                "yes",
                "--cluster-config-file",
                "nodes.conf",
                "--save",
                "",
                "--appendonly",
                "no",
            ],
            aliases=["fixture-cluster"],
            limits=["--tmpfs", "/data:rw,size=64m,mode=777"],
        )
        deadline = time.monotonic() + 15
        while True:
            try:
                self.docker(
                    "exec", cache, "redis-cli", "cluster", "addslotsrange", "0", "16383"
                )
                break
            except subprocess.CalledProcessError:
                if time.monotonic() > deadline:
                    raise
                time.sleep(0.2)
        address = self.address(cache)
        self.docker(
            "exec", cache, "redis-cli", "CONFIG", "SET", "cluster-announce-ip", address
        )
        self.resources["cache"] = {"name": cache, "address": address}

    def seed(self):
        for name, table in {**self.catalog, **self.extra}.items():
            ddl = re.sub(
                r"CLUSTERED(?: BY \([^)]*\))? INTO \d+ SHARDS",
                "CLUSTERED INTO1 SHARDS",
                table["ddl"],
            ).replace("INTO1", "INTO 1")
            ddl = re.sub(
                r'("?number_of_replicas"?\s*=\s*)\x27[^\x27]*\x27', r"\g<1>'0'", ddl
            )
            self.sql(ddl)
            generated = set(
                re.findall(r'^\s*"([^"\n]+)"[^\n]*GENERATED ALWAYS', ddl, re.M)
            )
            columns = [
                (index, column)
                for index, column in enumerate(table["cols"])
                if column not in generated
            ]
            rows = [[row[index] for index, _ in columns] for row in table["rows"]]
            statement = (
                'INSERT INTO "'
                + name
                + '" ('
                + ",".join('"' + column + '"' for _, column in columns)
                + ") VALUES ("
                + ",".join("?" for _ in columns)
                + ")"
            )
            for offset in range(0, len(rows), 100):
                self.sql(statement, bulk=rows[offset : offset + 100])
            self.sql('REFRESH TABLE "' + name + '"')
        for kind in ("movie", "show"):
            table = self.catalog[kind]
            source = [dict(zip(table["cols"], row)) for row in table["rows"]]
            columns = [
                "tmdb_id",
                "title",
                "poster_path",
                "backdrop_path",
                "tagline",
                "goodwatch_overall_score_normalized_percent",
                "goodwatch_overall_score_voting_count",
                "runtime" if kind == "movie" else "episode_runtime",
                "release_date" if kind == "movie" else "first_air_date",
            ]
            statement = (
                'INSERT INTO "'
                + kind
                + '" ('
                + ",".join('"' + column + '"' for column in columns)
                + ") VALUES ("
                + ",".join("?" for _ in columns)
                + ")"
            )
            for offset in range(0, 120000, 500):
                rows = []
                for index in range(offset, offset + 500):
                    row = {
                        **source[index % len(source)],
                        "tmdb_id": 900000000 + index,
                        "title": "Fixture title " + str(index),
                    }
                    rows.append([row.get(column) for column in columns])
                self.sql(statement, bulk=rows)
            self.sql('REFRESH TABLE "' + kind + '"')

    def helper(self, name, *args):
        build = Path(self.resources["build"])
        target = build / (name + ".mjs")
        subprocess.run(
            [
                str(APP / "node_modules/.bin/esbuild"),
                str(HERE / (name + ".mjs")),
                "--bundle",
                "--platform=node",
                "--format=esm",
                "--packages=external",
                "--alias:~=" + str(APP / "app"),
                "--outfile=" + str(target),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
        )
        with (self.output / (name + ".log")).open("w") as log:
            subprocess.run(
                ["node", str(target), *map(str, args)],
                env={"PATH": os.environ["PATH"]},
                stdout=log,
                stderr=subprocess.STDOUT,
                check=True,
                timeout=120,
            )

    def auth(self):
        self.resources["auth"] = {
            "secret": secrets.token_hex(32),
            "encryptionSecret": secrets.token_hex(32),
            "keys": {"active": "fixture", "keys": {"fixture": secrets.token_hex(32)}},
        }
        self.save()
        self.helper(
            "seed-snapshot",
            self.catalog_file,
            "redis://" + self.resources["redis_address"] + ":6379",
        )
        self.helper("seed-auth", self.save(), self.output / "members.json")

    def applications(self):
        auth = self.resources["auth"]
        env = {
            "NODE_ENV": "production",
            "WEBAPP_ROLE": "page",
            "PORT": "3000",
            "METRICS_PORT": "9464",
            "SOURCE_COMMIT": "isolated-replay",
            "CRATE_HOSTS": "fixture-db",
            "CRATE_PORT": "4200",
            "CRATE_USER": "crate",
            "TITLE_SNAPSHOT_REDIS_URL": "redis://fixture-redis:6379",
            "SUPABASE_URL": "https://fixture.invalid",
            "SUPABASE_ANON_KEY": "fixture-public-key",
            "BETTER_AUTH_ENABLED": "true",
            "BETTER_AUTH_URL": "http://fixture.invalid",
            "BETTER_AUTH_SECRET": auth["secret"],
            "AUTH_CRATEDB_ORIGINS": "http://fixture-db:4200",
            "AUTH_CRATEDB_USERNAME": "crate",
            "AUTH_CRATEDB_PASSWORD": "fixture-password",
            "AUTH_CRATEDB_ENCRYPTION_SECRET": auth["encryptionSecret"],
            "AUTH_CRATEDB_ENCRYPTION_KEYS": json.dumps(auth["keys"]),
            "AUTH_SMTP_USER": "fixture-user",
            "AUTH_SMTP_PASSWORD": "fixture-password",
            "AUTH_GOOGLE_CLIENT_ID": "fixture-client",
            "AUTH_GOOGLE_CLIENT_SECRET": "fixture-secret",
            "AUTH_TRUSTED_IP_HEADER": "x-real-ip",
            "MCP_RESOURCE_URL": "https://fixture.invalid/mcp",
            "REDIS_HOST": "fixture-cluster",
            "REDIS_HOST2": "fixture-cluster",
            "REDIS_HOST3": "fixture-cluster",
            "REDIS_PORT": "6379",
        }
        if self.resources["pressure_mode_off"]:
            env["FILTER_PRESSURE_MODE"] = "off"
        build = Path(self.resources["build"])
        for index in range(2):
            name = self.container(
                "app-" + str(index),
                "node:24.23.0-bookworm-slim",
                [
                    "node",
                    str(APP / "node_modules/@remix-run/serve/dist/cli.js"),
                    str(build / "server/index.js"),
                ],
                env=env,
                mounts=[
                    (build, build, "ro"),
                    (APP / "node_modules", APP / "node_modules", "ro"),
                ],
                limits=[
                    "--read-only",
                    "--tmpfs",
                    "/tmp:rw,size=256m",
                    "--memory",
                    "2g",
                    "--cpus",
                    "2",
                    "--workdir",
                    str(APP),
                ],
            )
            address = self.address(name)
            self.resources["apps"].append(
                {
                    "name": name,
                    "url": "http://" + address + ":3000",
                    "metrics": "http://" + address + ":9464/metrics",
                }
            )
        self.save()

    def member_state(self):
        path = self.output / "members.json"
        members = json.loads(path.read_text())
        for index, member in enumerate(members):
            endpoint = self.resources["apps"][index]["url"]
            deadline = time.monotonic() + 60
            while True:
                try:
                    with urlopen(endpoint + "/health/ready", timeout=3) as response:
                        if response.status == 200:
                            break
                except Exception:
                    if time.monotonic() > deadline:
                        raise RuntimeError("Fixture app did not become ready") from None
                    time.sleep(0.5)
            request = Request(
                endpoint + "/api/update-scores",
                method="POST",
                headers={
                    "Cookie": member["cookie"],
                    "Content-Type": "application/json",
                },
                data=json.dumps(
                    {
                        "tmdb_id": 157336,
                        "media_type": "movie",
                        "score": [9, 2][index],
                        "review": "Fixture-only review " + str(index),
                    }
                ).encode(),
            )
            with urlopen(request, timeout=15) as response:
                if json.load(response).get("status") != "success":
                    raise RuntimeError("Fixture member write failed")
            member["expected_score"] = [9, 2][index]
        path.write_text(json.dumps(members))
        path.chmod(0o600)

    def proxy(self):
        import yaml

        spec = importlib.util.spec_from_file_location(
            "verified_search", REPO / "scripts/proxy/verified_search.py"
        )
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        proof = secrets.token_hex(32)
        base = yaml.safe_load(
            (REPO / "goodwatch-proxy/traefik/goodwatch-balance.yaml").read_text()
        )
        overlay = module.overlay(proof)
        for section, values in overlay["http"].items():
            base["http"].setdefault(section, {}).update(values)
        mirrors = {}
        for key, router in list(base["http"]["routers"].items()):
            if router.get("entryPoints") == ["https"]:
                router["tls"] = {}
                copy = json.loads(json.dumps(router))
                copy.pop("tls", None)
                copy["entryPoints"] = ["http"]
                mirrors[key + "-fixture-http"] = copy
            elif key == "gw-webapp-http":
                del base["http"]["routers"][key]
        base["http"]["routers"].update(mirrors)
        for service in base["http"]["services"].values():
            service["loadBalancer"]["servers"] = [
                {"url": app["url"]} for app in self.resources["apps"]
            ]
        base["http"]["middlewares"]["gw-webapp-www-to-apex"] = {
            "redirectRegex": {
                "regex": "^http://www[.]",
                "replacement": "http://",
                "permanent": True,
            }
        }
        path = self.output / "proxy.yaml"
        path.write_text(yaml.safe_dump(base))
        path.chmod(0o600)
        name = self.container(
            "proxy",
            "traefik:v2.10.7",
            [
                "--providers.file.filename=/fixture/proxy.yaml",
                "--entrypoints.https.address=:8443",
                "--entrypoints.http.address=:8080",
                "--accesslog=true",
                "--accesslog.format=json",
                "--accesslog.fields.headers.defaultmode=drop",
                "--accesslog.fields.headers.names.User-Agent=keep",
                "--log.level=ERROR",
            ],
            aliases=["fixture-proxy", "goodwatch.app"],
            mounts=[(path, "/fixture/proxy.yaml", "ro")],
            limits=["--read-only", "--tmpfs", "/tmp:rw,size=32m"],
        )
        self.resources["proxy"] = {
            "name": name,
            "url": "http://" + self.address(name) + ":8080",
            "proof": proof,
        }
        self.save()
        deadline = time.monotonic() + 60
        while True:
            try:
                request = Request(
                    self.resources["proxy"]["url"] + "/health/ready",
                    headers={"Host": "goodwatch.app"},
                )
                with urlopen(request, timeout=3) as response:
                    if response.status == 200:
                        break
            except Exception:
                if time.monotonic() > deadline:
                    raise RuntimeError("Fixture proxy did not become ready") from None
                time.sleep(0.5)

    def start(self):
        self.build()
        self.create_network()
        self.databases()
        self.seed()
        self.auth()
        self.applications()
        self.member_state()
        self.proxy()
        table = self.catalog["person"]
        self.resources["personId"] = table["rows"][0][table["cols"].index("tmdb_id")]
        self.save()
        return self.resources

    def close(self):
        errors = []
        for name in reversed(self.owned):
            try:
                # A failed docker run may never have created its chosen name.
                if (
                    name
                    not in self.docker(
                        "ps", "-a", "--format", "{{.Names}}"
                    ).splitlines()
                ):
                    continue
                info = self.inspect(name)
                if (
                    info["Config"]["Labels"].get("goodwatch.application-replay")
                    != self.name
                ):
                    raise RuntimeError("Refusing to delete unowned container")
                self.docker("stop", "-t", "3", name)
                self.docker("rm", "-v", name)
            except Exception as error:
                errors.append(type(error).__name__)
        if self.network_created:
            try:
                info = json.loads(self.docker("network", "inspect", self.name))[0]
                if info["Labels"].get("goodwatch.application-replay") != self.name:
                    raise RuntimeError("Refusing to delete unowned network")
                self.docker("network", "rm", self.name)
            except Exception as error:
                errors.append(type(error).__name__)
        if errors:
            raise RuntimeError("Fixture cleanup incomplete: " + ", ".join(errors))
