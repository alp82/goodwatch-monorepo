"""Exercise an owned fixture; aggregate outputs stay in its private directory."""

from __future__ import annotations
import collections
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import time
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent


def docker(resources, *args):
    return subprocess.check_output(
        ["docker", "--host", resources["docker_host"], *args],
        text=True,
        stderr=subprocess.PIPE,
    ).strip()


def phase(resources, output, name, seconds, outage=False, clients=8, rate=25):
    output = Path(output)
    results = output / "results"
    results.mkdir(exist_ok=True)
    members = json.loads((output / "members.json").read_text())
    config = {
        "isolated": True,
        "target": resources["proxy"]["url"],
        "seconds": seconds,
        "members": members,
        "paths": [
            "/",
            "/movies/top",
            "/movie/157336-interstellar",
            "/person/" + str(resources["personId"]),
            "/movies/top?_data=routes%2F%24type.top&with=genre%3Adrama",
        ],
        "output": str(results / (name + "-probes.json")),
    }
    path = output / (name + "-probe-config.json")
    path.write_text(json.dumps(config))
    path.chmod(0o600)
    probe = subprocess.Popen(
        ["node", str(HERE / "probe-client.mjs"), str(path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    workers = []
    paused = resumed = False
    began, wall_start = time.monotonic(), time.time()
    samples = []
    try:
        if name == "flood":
            for index in range(clients):
                config = {
                    "isolated": True,
                    "target": "http://goodwatch.app:8080",
                    "worker": index,
                    "rate": rate,
                    "seconds": seconds,
                    "proof": resources["proxy"]["proof"],
                    "memberCookie": members[index % len(members)]["cookie"],
                    "output": "/out/worker-" + str(index) + ".json",
                }
                path = output / ("client-" + str(index) + ".json")
                path.write_text(json.dumps(config))
                path.chmod(0o600)
                name_in_docker = resources["network"] + "-client-" + str(index)
                args = [
                    "docker",
                    "--host",
                    resources["docker_host"],
                    "run",
                    "--rm",
                    "--name",
                    name_in_docker,
                    "--label",
                    "goodwatch.application-replay=" + resources["network"],
                    "--network",
                    resources["network"],
                    "--read-only",
                    "--tmpfs",
                    "/tmp:rw,size=32m",
                    "--memory",
                    "256m",
                    "--cpus",
                    "1",
                    "-v",
                    str(HERE / "load-client.mjs") + ":/fixture/client.mjs:ro",
                    "-v",
                    str(path) + ":/fixture/config.json:ro",
                    "-v",
                    str(results) + ":/out",
                    "node:24.23.0-bookworm-slim",
                    "node",
                    "/fixture/client.mjs",
                    "/fixture/config.json",
                ]
                workers.append(
                    (
                        name_in_docker,
                        subprocess.Popen(
                            args,
                            stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE,
                            text=True,
                        ),
                    )
                )
        while (
            time.monotonic() - began < seconds
            or probe.poll() is None
            or any(process.poll() is None for _, process in workers)
        ):
            elapsed = time.monotonic() - began
            if outage and elapsed >= 60 and not paused:
                docker(resources, "pause", resources["cache"]["name"])
                paused = True
            if paused and elapsed >= 90 and not resumed:
                docker(resources, "unpause", resources["cache"]["name"])
                resumed = True
            sample = {"elapsed": elapsed, "instances": []}
            for app in resources["apps"]:
                item = {}
                try:
                    with urlopen(app["metrics"], timeout=3) as response:
                        item["metrics"] = response.read(2_000_000).decode()
                    with urlopen(app["url"] + "/health/ready", timeout=3) as response:
                        item["ready"] = response.status
                except Exception as error:
                    item["error"] = type(error).__name__
                sample["instances"].append(item)
            request = Request(
                resources["crate_url"],
                method="POST",
                data=json.dumps(
                    {
                        "stmt": "SELECT count(*) FROM sys.jobs WHERE stmt NOT LIKE 'SELECT count(*) FROM sys.jobs%'"
                    }
                ).encode(),
                headers={"Content-Type": "application/json"},
            )
            try:
                with urlopen(request, timeout=3) as response:
                    sample["db_active"] = json.load(response)["rows"][0][0]
            except Exception as error:
                sample["db_error"] = type(error).__name__
            samples.append(sample)
            if elapsed > seconds + 30:
                raise RuntimeError("Replay exceeded bounded drain")
            time.sleep(2)
        stdout, stderr = probe.communicate()
        (output / (name + "-probe.log")).write_text(stdout + stderr)
        if probe.returncode:
            raise RuntimeError("Healthy probe client failed")
        for index, (_, process) in enumerate(workers):
            stdout, stderr = process.communicate()
            (output / (name + "-worker-" + str(index) + ".log")).write_text(
                stdout + stderr
            )
            if process.returncode:
                raise RuntimeError("Flood client failed")
        timing = {
            "started_epoch": wall_start,
            "ended_epoch": time.time(),
            "cache_outage": paused,
            "cache_resumed": resumed,
        }
        (output / (name + "-metrics.json")).write_text(json.dumps(samples))
        (output / (name + "-timing.json")).write_text(json.dumps(timing))
        return {"seconds": round(time.monotonic() - began, 3), "samples": len(samples)}
    finally:
        cleanup_errors = []
        if paused and not resumed:
            try:
                docker(resources, "unpause", resources["cache"]["name"])
            except Exception as error:
                cleanup_errors.append(type(error).__name__)
        for container, process in workers:
            if process.poll() is None:
                try:
                    info = json.loads(docker(resources, "inspect", container))[0]
                    if (
                        info["Config"]["Labels"].get("goodwatch.application-replay")
                        != resources["network"]
                    ):
                        raise RuntimeError("Refusing to stop unowned client")
                    docker(resources, "stop", "-t", "1", container)
                    process.communicate(timeout=10)
                except Exception as error:
                    cleanup_errors.append(type(error).__name__)
        if probe.poll() is None:
            probe.terminate()
            probe.communicate(timeout=10)
        if cleanup_errors:
            raise RuntimeError(
                "Replay cleanup incomplete: " + ", ".join(cleanup_errors)
            )


def summarize(resources, output):
    output = Path(output)
    workers = [
        json.loads(path.read_text())
        for path in (output / "results").glob("worker-*.json")
    ]
    result = {
        "issued": sum(row["issued"] for row in workers),
        "workers": len(workers),
        "phases": {},
        "instances": [],
        "db_active_sample_max": 0,
        "db_sample_errors": 0,
    }
    histories = []
    for name in ("baseline", "flood", "recovery"):
        path = output / "results" / (name + "-probes.json")
        if not path.exists():
            continue
        probes = json.loads(path.read_text())
        samples = json.loads((output / (name + "-metrics.json")).read_text())
        histories += samples
        result["db_active_sample_max"] = max(
            result["db_active_sample_max"],
            max((sample.get("db_active", 0) for sample in samples), default=0),
        )
        result["db_sample_errors"] += sum("db_error" in sample for sample in samples)
        result["phases"][name] = {
            "probes": len(probes),
            "http_failures": sum(row["status"] != 200 for row in probes),
            "canonical_failures": sum(
                row["status"] != 200 and "_data=" not in row["path"] for row in probes
            ),
            "privacy_assertion_failures": sum(not row["privacy"] for row in probes),
            "auth_unavailable": sum(
                row.get("auth_available") is False for row in probes
            ),
            "readiness_failures": sum(
                item.get("ready") != 200
                for sample in samples
                for item in sample["instances"]
            ),
        }
    for index in range(2):
        series = collections.defaultdict(list)
        for sample in histories:
            for line in sample["instances"][index].get("metrics", "").splitlines():
                if line.startswith("#"):
                    continue
                key, _, value = line.partition(" ")
                try:
                    series[key].append(float(value))
                except ValueError:
                    pass

        def maximum(key):
            if key not in series:
                raise RuntimeError("Missing replay metric: " + key)
            return max(series[key])

        result["instances"].append(
            {
                "pressure_max": maximum("goodwatch_filter_pressure"),
                "pressure_final": series.get("goodwatch_filter_pressure", [None])[-1],
                "active_max": maximum("goodwatch_filter_active"),
                "entries_max": maximum('goodwatch_filter_cache{kind="entries"}'),
                "cache_bytes_max": maximum('goodwatch_filter_cache{kind="bytes"}'),
                "flights_max": maximum('goodwatch_filter_cache{kind="flights"}'),
                "waiters_max": maximum('goodwatch_filter_cache{kind="waiters"}'),
                "rss_max": maximum("goodwatch_process_resident_memory_bytes"),
                "oom_killed": json.loads(
                    docker(resources, "inspect", resources["apps"][index]["name"])
                )[0]["State"]["OOMKilled"],
            }
        )
    timing = json.loads((output / "flood-timing.json").read_text())

    def stamp(value):
        return datetime.fromtimestamp(value, timezone.utc).isoformat()

    raw = docker(
        resources,
        "logs",
        "--since",
        stamp(timing["started_epoch"]),
        "--until",
        stamp(timing["ended_epoch"]),
        resources["proxy"]["name"],
    )
    (output / "proxy-flood.jsonl").write_text(raw)
    classes = collections.Counter()
    routes = collections.Counter()
    search_statuses = collections.Counter()
    for line in raw.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if "DownstreamStatus" not in row:
            continue
        agent = row.get("request_User-Agent", "")
        kind = (
            "load"
            if agent.startswith("Fixture-load/")
            else "search_fixture"
            if agent in {"Googlebot", "bingbot"}
            else "healthy"
        )
        classes[kind] += 1
        if kind == "search_fixture":
            routes[row.get("RouterName", "unmatched")] += 1
            search_statuses[str(row["DownstreamStatus"])] += 1
    elapsed = timing["ended_epoch"] - timing["started_epoch"]
    result["proxy"] = {
        "requests": sum(classes.values()),
        "clients": dict(classes),
        "search_routes": dict(routes),
        "search_statuses": dict(search_statuses),
        "seconds": round(elapsed, 3),
        "requests_per_minute": round(sum(classes.values()) / elapsed * 60, 2),
    }
    (output / "summary.json").write_text(json.dumps(result, indent=2))
    return result
