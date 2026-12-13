# /// script
# requires-python = ">=3.11"
# dependencies = ["google-auth", "requests", "python-dotenv"]
# ///
"""Archive skip-rule observations and inspect fetched URLs with read-only GSC."""

import argparse
import fcntl
import ipaddress
import json
import os
import socket
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

DAY = timedelta(days=1)
DOMAIN = "goodwatch.app"
LIMIT = 1500  # Leave room for the fixed samples, retries and manual inspections.
REPORTS = Path(__file__).resolve().parents[2] / "docs/research/discovery-search"


def write(path, data):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n")
    tmp.replace(path)


def family(agent):
    agent = agent.lower()
    if "bingbot" in agent:
        return "bingbot"
    if "googlebot-image" in agent:
        return "googlebot-image"
    if "googlebot" in agent:
        return "googlebot-smartphone" if "mobile" in agent else "googlebot-desktop"
    return "unknown"


def page_type(path):
    parts = path.strip("/").split("/")
    if parts[0] in ("trope", "tropes") or parts[-1] == "tropes":
        return "trope"
    if parts[0] in ("movie", "show", "tv") and len(parts) > 1:
        return "title"
    if parts[0] == "person" and len(parts) > 1:
        return "person"
    if parts[0] in ("movies", "shows", "tv-shows", "discover", "map"):
        return "hub"
    return "other"


def identity(ip):
    try:
        name = socket.gethostbyaddr(ip)[0].lower().rstrip(".")
        if name.endswith((".googlebot.com", ".google.com")):
            owner = "googlebot"
        elif name.endswith(".search.msn.com"):
            owner = "bingbot"
        else:
            return None
        if any(
            ipaddress.ip_address(addr[4][0]) == ipaddress.ip_address(ip)
            for addr in socket.getaddrinfo(name + ".", None)
        ):
            return owner
    except OSError:
        pass
    return None


def archive(root, windows):
    cache = {}
    for start, end, rows in windows:
        day = start[:10]
        with ThreadPoolExecutor(10) as pool:
            missing = sorted({row["clientIP"] for row in rows} - cache.keys())
            cache.update(zip(missing, pool.map(identity, missing)))
        events = []
        for row in rows:
            bot = family(row["userAgent"])
            ip = row["clientIP"]
            path = row["clientRequestPath"]
            events.append(
                {
                    "date": day,
                    "timestamp": row["datetime"],
                    "path": path,
                    "host": row["clientRequestHTTPHost"],
                    "family": bot,
                    "status": row.get("edgeResponseStatus"),
                    "clientIP": ip,
                    "category": row["verifiedBotCategory"],
                    "type": page_type(path),
                    "verified": cache[ip] == bot.split("-")[0],
                }
            )
        destination = root / f"{day}.json"
        # A rolling backfill must never trim a previously collected day.
        if destination.exists():
            previous = json.loads(destination.read_text())
            if previous["start"] < start:
                events = [
                    e
                    for e in previous["events"]
                    if datetime.fromisoformat(e["timestamp"])
                    < datetime.fromisoformat(start)
                ] + events
                start = previous["start"]
        write(destination, {"start": start, "end": end, "events": events})
        print(
            day,
            len(events),
            "matches,",
            sum(not e["verified"] for e in events),
            "unverified",
        )


def inspect(root, urls, day):
    import gsc

    snapshot = root / f"inspection-{day}.json"
    states = json.loads(snapshot.read_text()) if snapshot.exists() else {}
    pending = sorted(
        urls - states.keys(),
        key=lambda url: (not url.startswith("https://goodwatch.app/"), url),
    )
    with ThreadPoolExecutor(8) as pool:
        while pending:
            today = datetime.now(ZoneInfo("America/Los_Angeles")).date()
            ledger = root / f"quota-{today}.json"
            used = json.loads(ledger.read_text()) if ledger.exists() else 0
            batch = pending[: min(8, max(0, LIMIT - used))]
            if not batch:
                break
            write(ledger, used + len(batch))
            jobs = {}
            for url in batch:
                jobs[pool.submit(gsc.inspect_url, url)] = url
                time.sleep(0.15)
            for job in as_completed(jobs):
                result = job.result()["inspectionResult"]["indexStatusResult"]
                states[jobs[job]] = result.get("coverageState") or result.get(
                    "verdict", "Unknown"
                )
                write(snapshot, states)
            del pending[: len(batch)]
    return {url: states[url] for url in urls if url in states}


def weekly(root, end):
    events = []
    for offset in range(1, 8):
        start = end - offset * DAY
        data = json.loads((root / f"{start.date()}.json").read_text())
        if (
            datetime.fromisoformat(data["start"]) != start
            or datetime.fromisoformat(data["end"]) != start + DAY
        ):
            raise ValueError("Incomplete day")
        events.extend(
            e
            for e in data["events"]
            if e["verified"] and e["family"].startswith("googlebot")
        )
    urls = {f"https://{e['host']}{e['path']}" for e in events}
    day = str((end - DAY).date())
    print(day, len(events), "Google fetches,", len(urls), "distinct URLs", flush=True)
    states = inspect(root, urls, day)
    return events, states


def cloudflare(token):
    import requests

    session = requests.Session()
    session.headers["Authorization"] = "Bearer " + token.read_text().strip()

    def api(path, body=None):
        response = session.request(
            "POST" if body else "GET",
            "https://api.cloudflare.com/client/v4" + path,
            json=body,
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("errors"):
            raise RuntimeError("Cloudflare rejected the request")
        return data

    (zone,) = api("/zones?name=" + DOMAIN)["result"]
    rules = api(
        f"/zones/{zone['id']}/rulesets/phases/http_request_firewall_custom/entrypoint"
    )["result"]["rules"]
    (rule,) = [
        r
        for r in rules
        if r["action"] == "skip"
        and r.get("enabled", True)
        and r.get("logging", {}).get("enabled")
        and "Googlebot and Bingbot" in r["description"]
    ]

    def read(start, end):
        query = f'''{{ viewer {{ zones(filter:{{zoneTag:"{zone["id"]}"}}) {{
          firewallEventsAdaptive(limit:10000 orderBy:[datetime_ASC]
            filter:{{datetime_geq:"{start.isoformat()}",datetime_lt:"{end.isoformat()}",ruleId:"{rule["id"]}"}}) {{
              datetime clientRequestPath clientRequestHTTPHost userAgent clientIP
              verifiedBotCategory edgeResponseStatus
          }} }} }} }}'''
        rows = api("/graphql", {"query": query})["data"]["viewer"]["zones"][0][
            "firewallEventsAdaptive"
        ]
        if len(rows) < 10000:
            return rows
        seconds = int((end - start).total_seconds())
        if seconds <= 1:
            raise RuntimeError("Too many matches within one second")
        mid = start + timedelta(seconds=seconds // 2)
        return read(start, mid) + read(mid, end)

    return read


def windows(start, end, read):
    while start < end:
        stop = min(end, (start + DAY).replace(hour=0, minute=0, second=0))
        yield start.isoformat(), stop.isoformat(), read(start, stop)
        start = stop


def public_page(url):
    import hashlib
    import re

    # Keep arbitrary request paths (including profile handles) out of Git.
    if re.fullmatch(
        r"https://goodwatch\.app/(?:|(?:movie|show|person)/[0-9]+(?:-[a-z0-9-]+)?(?:/tropes)?|(?:movies|shows|tv-shows|discover|map)(?:/[a-z0-9-]+)*)",
        url,
    ):
        return url
    return "private-" + hashlib.sha256(url.encode()).hexdigest()[:16]


def report(root, end):
    events, states = weekly(root, end)
    day = str((end - DAY).date())
    earlier = sorted(
        p for p in root.glob("inspection-*.json") if p.name < f"inspection-{day}.json"
    )
    previous = json.loads(earlier[-1].read_text()) if earlier else {}
    common = states.keys() & previous.keys()
    changes = [
        {"page": public_page(url), "before": previous[url], "after": states[url]}
        for url in sorted(common)
        if states[url] != previous[url]
    ]
    summary = {
        "first_day_utc": str((end - 7 * DAY).date()),
        "last_day_utc": day,
        "verified_google_fetches": len(events),
        "by_family": Counter(e["family"] for e in events),
        "distinct_urls": len({(e["host"], e["path"]) for e in events}),
        "inspected": len(states),
        "coverage": Counter(states.values()),
        "main_site_coverage": Counter(
            v for k, v in states.items() if k.startswith("https://goodwatch.app/")
        ),
        "compared": len(common),
        "changes": changes,
    }
    summary["previous_window_end"] = (
        earlier[-1].stem.removeprefix("inspection-") if earlier else None
    )
    summary["not_inspected"] = summary["distinct_urls"] - len(states)
    summary["main_site_fetches"] = sum(e["host"] == DOMAIN for e in events)
    summary["by_page_type"] = Counter(e["type"] for e in events)
    summary["page_coverage"] = Counter(
        state
        for url, state in states.items()
        if url.startswith(f"https://{DOMAIN}/")
        and page_type(url.split(DOMAIN, 1)[1]) != "other"
    )
    write(REPORTS / f"googlebot-index-{day}.json", summary)
    print(json.dumps(summary["coverage"]))


def totals(root):
    print("UTC date,bot,title,person,hub,trope,other,verified,unverified")
    for path in sorted(root.glob("????-??-??.json")):
        data = json.loads(path.read_text())
        for bot in ("googlebot", "bingbot", "unknown"):
            rows = [e for e in data["events"] if e["family"].startswith(bot)]
            if not rows and bot == "unknown":
                continue
            counts = Counter(e["type"] for e in rows if e["verified"])
            print(
                path.stem,
                bot,
                *(counts[k] for k in ("title", "person", "hub", "trope", "other")),
                sum(counts.values()),
                len(rows) - sum(counts.values()),
                sep=",",
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["daily", "backfill", "weekly", "totals"])
    parser.add_argument(
        "--root", type=Path, required=True, help="Private archive outside the checkout"
    )
    parser.add_argument("--token", type=Path, help="Cloudflare token file")
    args = parser.parse_args()
    root = args.root.resolve()
    if root.is_relative_to(Path(__file__).resolve().parents[2]):
        parser.error("Use a private archive outside the repository")
    os.umask(0o077)
    root.mkdir(parents=True, exist_ok=True)
    now = datetime.now(UTC).replace(microsecond=0)
    midnight = now.replace(hour=0, minute=0, second=0)
    with (root / ".lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.mode == "totals":
            totals(root)
            return
        if args.mode == "weekly":
            report(root, midnight)
            return
        if not args.token:
            parser.error("--token is required for collection")
        read = cloudflare(args.token)
        if args.mode == "backfill":
            archive(root, windows(now - 31 * DAY + timedelta(seconds=15), now, read))
            return
        # Recover missed timer runs and replace the partial current-day snapshot.
        start = midnight - DAY
        for offset in range(2, 31):
            candidate = midnight - offset * DAY
            file = root / f"{candidate.date()}.json"
            if (
                not file.exists()
                or datetime.fromisoformat(json.loads(file.read_text())["end"])
                < candidate + DAY
            ):
                start = candidate
        archive(root, windows(start, midnight, read))
        # Sunday after the Saturday fixed sample. Catch up after machine downtime.
        sunday = midnight - (midnight.weekday() + 1) % 7 * DAY
        summary = REPORTS / f"googlebot-index-{(sunday - DAY).date()}.json"
        if not summary.exists() or json.loads(summary.read_text())["not_inspected"]:
            report(root, sunday)


if __name__ == "__main__":
    main()
