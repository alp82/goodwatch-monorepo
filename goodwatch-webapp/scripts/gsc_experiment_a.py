# /// script
# dependencies = ["google-auth", "requests", "python-dotenv"]
# ///
"""Read exactly the frozen ten Experiment A URLs; no indexing requests.

Run from the repo root: uv run goodwatch-webapp/scripts/gsc_experiment_a.py
Use --phase baseline before deployment, otherwise the default is weekly.
GSC_KEY_FILE is configured exactly as for gsc.py. Existing 50-URL job is untouched.
"""
import argparse
import csv
import datetime
import json
import os
import re
import time
import urllib.parse

from gsc_sample import RECORD_DIR, INSPECTION_FIELDS, append_rows, traffic_window, with_one_retry

SAMPLE = os.path.join(RECORD_DIR, "sitewide-experiment-sample.csv")
RECORD = os.path.join(RECORD_DIR, "sitewide-experiment-record.csv")
TRAFFIC = os.path.join(RECORD_DIR, "sitewide-experiment-traffic.jsonl")
COLUMNS = ["run_date", "observed_at", "phase", "pair", "arm", "url", "eligibility", "change_date", "change_version", *INSPECTION_FIELDS]


def read_cohort(path=SAMPLE):
    with open(path, newline="") as file:
        cohort = list(csv.DictReader(file))
    assert len(cohort) == len({row["url"] for row in cohort}) == 10, "Need exactly ten distinct URLs"
    assert {row["arm"] for row in cohort} == {"test", "control"}
    for pair in {row["pair"] for row in cohort}:
        rows = [row for row in cohort if row["pair"] == pair]
        assert len(rows) == 2 and {row["arm"] for row in rows} == {"test", "control"}
    assert sum(row["arm"] == "test" for row in cohort) == 5
    assert all(re.fullmatch(r"https://goodwatch\.app/(movie|show)/[0-9]+-[a-z0-9-]+", row["url"]) for row in cohort)
    return cohort


def fetch_queries(gsc, url, start, end):
    rows = []
    while True:
        body = {"startDate": start.isoformat(), "endDate": end.isoformat(), "dimensions": ["query"],
                "dimensionFilterGroups": [{"filters": [{"dimension": "page", "operator": "equals", "expression": url}]}],
                "rowLimit": 25000, "startRow": len(rows), "dataState": "final", "type": "web"}
        site = urllib.parse.quote(gsc.SITE, safe="")
        batch = with_one_retry(lambda: gsc.request("POST", f"{gsc.BASE}/sites/{site}/searchAnalytics/query", body)).get("rows", [])
        rows.extend(batch)
        if len(batch) < 25000:
            return rows


def main():
    import gsc

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=["baseline", "weekly"], default="weekly")
    args = parser.parse_args()
    now = datetime.datetime.now(datetime.timezone.utc)
    date = now.date()
    if os.path.exists(RECORD):
        with open(RECORD, newline="") as file:
            if any(row["run_date"] == date.isoformat() for row in csv.DictReader(file)):
                raise SystemExit("Already recorded today; do not overwrite or duplicate readings")
    cohort = read_cohort()
    start, end = traffic_window(date)
    inspections, traffic = [], []
    for row in cohort:
        result = with_one_retry(lambda: gsc.request("POST", gsc.INSPECT, {"inspectionUrl": row["url"], "siteUrl": gsc.SITE}))
        state = result.get("inspectionResult", {}).get("indexStatusResult", {})
        inspections.append({"run_date": date.isoformat(), "observed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                            "phase": args.phase, **row, **{field: state.get(field, "") for field in INSPECTION_FIELDS}})
        queries = fetch_queries(gsc, row["url"], start, end)
        traffic.append({"run_date": date.isoformat(), "phase": args.phase, "arm": row["arm"], "url": row["url"],
                        "startDate": start.isoformat(), "endDate": end.isoformat(), "queries": queries})
        print(row["arm"], row["url"], state.get("coverageState", "No coverage returned"))
        time.sleep(0.5)
    # Fetch all ten successfully before appending. No partial API runs are recorded.
    append_rows(RECORD, COLUMNS, inspections)
    with open(TRAFFIC, "a") as file:
        for row in traffic:
            file.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"Recorded {date}: 10 inspections and ten URL-filtered query readings ({start} to {end}).")


if __name__ == "__main__":
    main()
