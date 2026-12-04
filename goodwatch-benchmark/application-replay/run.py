#!/usr/bin/env python3
"""Run the full application against disposable local services, then remove them."""

import argparse
import json
from pathlib import Path
import subprocess
import sys
from fixture import Fixture, HERE
from exercise import phase, summarize


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog-fixture", required=True, type=Path)
    parser.add_argument("--schema-fixture", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--flood-seconds", default=130, type=int)
    parser.add_argument("--recovery-seconds", default=840, type=int)
    parser.add_argument("--cache-outage", action="store_true")
    parser.add_argument(
        "--pressure-mode-off",
        action="store_true",
        help="Exercise the kill switch; hard caps remain active",
    )
    args = parser.parse_args()
    if not 120 <= args.flood_seconds <= 600 or not 0 <= args.recovery_seconds <= 1200:
        parser.error("Flood must run120–600seconds; recovery0–1200seconds")
    fixture = Fixture(
        args.output, args.catalog_fixture, args.schema_fixture, args.pressure_mode_off
    )
    try:
        resources = fixture.start()
        print("Disposable application fixture ready", flush=True)
        subprocess.run(
            [
                "node",
                str(HERE / "contracts.mjs"),
                str(fixture.save()),
                str(fixture.output / "members.json"),
                str(fixture.output / "contracts.json"),
            ],
            check=True,
        )
        print("Real application contracts passed", flush=True)
        for name, seconds in [
            ("baseline", 30),
            ("flood", args.flood_seconds),
            ("recovery", args.recovery_seconds),
        ]:
            if seconds:
                report = phase(
                    resources,
                    fixture.output,
                    name,
                    seconds,
                    outage=args.cache_outage and name == "flood",
                )
                print(json.dumps({"phase": name, **report}), flush=True)
        report = summarize(resources, fixture.output)
        print(json.dumps(report), flush=True)
        assert report["proxy"]["requests_per_minute"] >= 10000, (
            "Replay did not reach acceptance rate"
        )
        assert (
            report["proxy"]["clients"].get("load", 0) / report["proxy"]["seconds"] * 60
            >= 10000
        ), "Hostile replay did not reach acceptance rate"
        assert report["proxy"]["search_statuses"] == {"200": args.flood_seconds * 20}, (
            "Search crawler fixture failed"
        )
        assert set(report["proxy"]["search_routes"]) == {
            "gw-webapp-verified-search-https-fixture-http@file"
        }, "Crawler fixture bypassed reserved pool"
        assert all(
            row["canonical_failures"] == 0
            and row["privacy_assertion_failures"] == 0
            and row["readiness_failures"] == 0
            for row in report["phases"].values()
        ), "Application acceptance failed"
        assert report["phases"]["baseline"]["http_failures"] == 0, (
            "Healthy navigation failed"
        )
        assert report["db_sample_errors"] == 0, "Fixture database monitoring failed"
        assert all(
            row["auth_unavailable"] == 0
            for name, row in report["phases"].items()
            if not args.cache_outage or name != "flood"
        ), "Healthy member authentication failed"
        for instance in report["instances"]:
            assert not instance["oom_killed"] and instance["rss_max"] < 2 * 1024**3, (
                "Fixture application exceeded memory ceiling"
            )
            assert (
                instance["active_max"] <= 4
                and instance["entries_max"] <= 128
                and instance["cache_bytes_max"] <= 16_000_000
            )
            assert instance["flights_max"] <= 4 and instance["waiters_max"] <= 256, (
                "Unbounded filter work"
            )
            if args.pressure_mode_off:
                assert instance["pressure_max"] == 0, (
                    "Kill switch did not disable automatic mode"
                )
            elif args.recovery_seconds >= 780:
                assert (
                    instance["pressure_max"] == 1 and instance["pressure_final"] == 0
                ), "Pressure mode did not enter/recover"
    finally:
        fixture.close()
        print("Owned local fixture services removed", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Application replay failed: " + type(error).__name__, file=sys.stderr)
        raise SystemExit(1)
