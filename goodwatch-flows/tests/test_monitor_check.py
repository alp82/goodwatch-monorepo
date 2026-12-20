"""Public checker orchestration against bounded API and durable ledger fixtures."""

import copy
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).parents[1] / "windmill"))
from f.monitoring.check import poll
from f.monitoring.store import COLLECTION_LEASE, DELIVERY_LEASE

NOW = datetime(2026, 9, 11, 12, tzinfo=timezone.utc)
PIPELINE = "f/tmdb_web/tmdb_init_providers"
SCHEDULE = {
    "path": PIPELINE,
    "script_path": PIPELINE,
    "schedule": "0 0 0 * * * *",
    "timezone": "UTC",
    "enabled": True,
}


class MemoryStore:
    def __init__(self) -> None:
        self.values = {}
        self.ledger = {}
        self.released = False
        self.reads = []

    def initialize(self) -> None:
        pass

    def acquire(self, lease=None) -> bool:
        return True

    def assert_owner(self) -> None:
        pass

    def release(self) -> None:
        self.released = True

    def get(self, key):
        return copy.deepcopy(self.values.get(key))

    def put(self, key, kind, pipeline, value):
        self.values[key] = copy.deepcopy(value)

    def jobs(self, pipeline):
        self.reads.append(("all", pipeline, len(self.ledger.get(pipeline, {}))))
        return copy.deepcopy(self.ledger.get(pipeline, {}))

    def recent_jobs(self, pipeline, boundary, keys):
        rows = {
            identity: copy.deepcopy(job)
            for identity, job in self.ledger.get(pipeline, {}).items()
            if identity >= boundary or identity in keys
        }
        self.reads.append(("recent", pipeline, len(rows)))
        return rows

    def save_jobs(self, pipeline, jobs):
        self.ledger.setdefault(pipeline, {}).update(
            {job["id"]: copy.deepcopy(job) for job in jobs}
        )


class Api:
    def __init__(self, identifiers=None, jobs=None, schedules=None):
        self.identifiers = identifiers or []
        self.executions = jobs or {}
        self.schedules = schedules or [SCHEDULE]
        self.calls = []

    def __call__(self, path):
        self.calls.append(path)
        if path == "schedules/list":
            return self.schedules
        if path.startswith("jobs/queue/list"):
            return []
        if path.startswith("jobs/list_filtered_uuids"):
            return self.identifiers
        if path.startswith("jobs_u/get_root_job_id/"):
            return path.rsplit("/", 1)[-1]
        if path.startswith("jobs_u/get/"):
            return self.executions[path.rsplit("/", 1)[-1]]
        raise AssertionError(path)


class LeaseStore(MemoryStore):
    """Records which leases are held when the check reads and writes."""

    def __init__(self, busy=None) -> None:
        super().__init__()
        self.busy = busy or {}
        self.held = set()
        self.writes = {}

    def acquire(self, lease=DELIVERY_LEASE) -> bool:
        if self.busy.get(lease, 0) > 0:
            self.busy[lease] -= 1
            return False
        self.held.add(lease)
        return True

    def release(self) -> None:
        super().release()
        self.held.clear()

    def put(self, key, kind, pipeline, value):
        self.writes[key] = set(self.held)
        super().put(key, kind, pipeline, value)


class MonitorLeaseTests(unittest.TestCase):
    def test_shared_lease_is_free_while_collecting(self) -> None:
        store = LeaseStore()
        held = []

        def cluster(_store, _remaining):
            held.append(set(store.held))
            return {"complete": False}

        result = poll(Api(), store, NOW, notify=False, cluster_collector=cluster)
        self.assertEqual(result["status"], "completed")
        self.assertEqual(held, [{COLLECTION_LEASE}])
        self.assertEqual(store.writes["crate-cluster-progress"], {COLLECTION_LEASE})
        both = {COLLECTION_LEASE, DELIVERY_LEASE}
        self.assertEqual(store.writes["pipeline:" + PIPELINE], both)
        self.assertEqual(store.writes["latest-report"], both)
        self.assertEqual(store.held, set())

    def test_waits_for_another_monitor_to_finish_sending(self) -> None:
        store = LeaseStore({DELIVERY_LEASE: 2})
        waits = []
        result = poll(Api(), store, NOW, notify=False, sleep=waits.append)
        self.assertEqual(result["status"], "completed")
        self.assertEqual(len(waits), 2)

    def test_fails_visibly_when_the_shared_lease_stays_busy(self) -> None:
        store = LeaseStore({DELIVERY_LEASE: 1000})
        waits = []
        with self.assertRaisesRegex(RuntimeError, "delivery lease busy"):
            poll(Api(), store, NOW, notify=False, sleep=waits.append)
        self.assertEqual(sum(waits), 30)
        self.assertNotIn("latest-report", store.writes)
        self.assertEqual(store.held, set())


class MonitorCheckTests(unittest.TestCase):
    def test_tracked_running_execution_completes_outside_incremental_inventory(
        self,
    ) -> None:
        store = MemoryStore()
        store.ledger[PIPELINE] = {
            "old": {
                "id": "old",
                "parent_resolved": True,
                "parent_job": None,
                "running": True,
                "started_at": "2026-09-09T20:00:00Z",
            }
        }
        api = Api(
            jobs={
                "old": {
                    "id": "old",
                    "success": True,
                    "running": False,
                    "started_at": "2026-09-09T20:00:00Z",
                    "completed_at": "2026-09-11T11:00:00Z",
                    "result": {"inserted": 4},
                }
            }
        )
        result = poll(api, store, NOW, notify=False)
        report = result["pipelines"][0]
        self.assertEqual(report["outcomes"]["useful"], 1)
        self.assertFalse(store.ledger[PIPELINE]["old"]["running"])
        self.assertTrue(store.released)
        self.assertIn("jobs_u/get/old", api.calls)

    def test_bounded_history_is_unknown_without_false_root_counts(
        self,
    ) -> None:
        jobs = {
            name: {
                "id": name,
                "success": True,
                "started_at": "2026-09-11T00:00:00Z",
                "duration_ms": 1000,
                "result": {"processed": 2},
            }
            for name in ["a", "b", "c"]
        }
        result = poll(
            Api(["a", "b", "c"], jobs),
            MemoryStore(),
            NOW,
            notify=False,
            max_resolutions=1,
        )
        report = result["pipelines"][0]
        self.assertEqual(report["root_count"], 1)
        self.assertEqual(report["inventory_candidate_count"], 3)
        self.assertEqual(report["uninspected_count"], 2)
        self.assertEqual(report["status"], "unknown")
        self.assertEqual(result["resolved_this_poll"], 1)

    def test_api_inventory_failure_does_not_claim_workflow_failure_from_infrastructure(
        self,
    ) -> None:
        base = Api()

        def api(path):
            if path.startswith("jobs/list_filtered_uuids"):
                raise RuntimeError("unavailable")
            return base(path)

        result = poll(api, MemoryStore(), NOW, notify=False)
        self.assertEqual(result["infrastructure"]["windmill_api"], "degraded")
        self.assertEqual(result["pipelines"][0]["status"], "unknown")
        self.assertEqual(result["pipelines"][0]["causes"], [])

    def test_lease_overlap_does_not_call_api(self) -> None:
        store = MemoryStore()
        store.acquire = lambda lease: False
        api = Api()
        self.assertEqual(poll(api, store, NOW)["status"], "overlap")
        self.assertEqual(api.calls, [])

    def test_all_daily_schedules_are_reported_even_without_resolution_budget(
        self,
    ) -> None:
        from f.monitoring.check import DAILY_PATHS

        schedules = [
            {**SCHEDULE, "path": path, "script_path": path}
            for path in DAILY_PATHS
        ]
        result = poll(
            Api(["uninspected"], schedules=schedules),
            MemoryStore(),
            NOW,
            notify=False,
            max_resolutions=0,
        )
        self.assertEqual(len(result["pipelines"]), len(DAILY_PATHS))
        self.assertEqual(result["daily_paths_missing"], [])
        self.assertTrue(
            all(
                report["status"] == "unknown" for report in result["pipelines"]
            )
        )

    def test_schedule_api_outage_records_infrastructure_without_recovering_incidents(
        self,
    ) -> None:
        store = MemoryStore()

        def unavailable(path):
            raise RuntimeError("unavailable")

        result = poll(unavailable, store, NOW, notify=False)
        self.assertEqual(result["status"], "infrastructure_failure")
        self.assertEqual(
            result["infrastructure"]["windmill_api"], "unavailable"
        )
        self.assertIn("latest-check-failure", store.values)
        self.assertNotIn("pipeline:" + PIPELINE, store.values)
        self.assertTrue(store.released)

    def test_backlog_reports_persist_independent_progress_and_group_incidents(
        self,
    ) -> None:
        from datetime import timedelta

        store = MemoryStore()
        country = {
            "complete": True,
            "overdue_country_count": 12,
            "overdue_title_count": 4,
            "oldest_due_at": "2026-09-11T08:00:00Z",
        }
        publication = {
            "complete": True,
            "overdue_title_count": 0,
            "outstanding_demand": 0,
        }

        def collect(ledger, jobs, now, remaining_seconds):
            self.assertIs(ledger, store)
            self.assertLessEqual(remaining_seconds, 60)
            return {"country": country, "publication": publication}

        first = poll(
            Api(), store, NOW, notify=False, backlog_collector=collect, clock=lambda: 0
        )
        second = poll(
            Api(),
            store,
            NOW + timedelta(hours=1),
            notify=False,
            backlog_collector=collect,
            clock=lambda: 0,
        )
        self.assertEqual(len(second["pipelines"]), 4)
        self.assertEqual(
            second["backlog_status_counts"], {"unhealthy": 1, "healthy": 1}
        )
        self.assertIn("backlog-progress", store.values)
        self.assertTrue(
            store.values["pipeline:f/monitoring/country_backlog"]["incident"][
                "active"
            ]
        )
        self.assertIn(PIPELINE, second["daily_paths_present"])

    def test_backlog_collection_failure_reports_unknown_without_false_recovery(
        self,
    ) -> None:
        store = MemoryStore()

        def unavailable(*args):
            raise RuntimeError("sensitive upstream details must not escape")

        result = poll(
            Api(), store, NOW, notify=False, backlog_collector=unavailable
        )
        self.assertEqual(result["infrastructure"]["backlogs"], "degraded")
        self.assertEqual(result["backlog_status_counts"], {"unknown": 2})
        self.assertNotIn("sensitive", str(result))

    def test_workflow_collection_reserves_budget_for_backlog_queries(
        self,
    ) -> None:
        elapsed = [0.0]
        base = Api(["uninspected"])

        def api(path):
            elapsed[0] += 10
            return base(path)

        admitted = []

        def collect(store, jobs, now, remaining_seconds):
            admitted.append(remaining_seconds)
            return {
                "country": {
                    "complete": True,
                    "overdue_country_count": 0,
                    "overdue_title_count": 0,
                },
                "publication": {"complete": True, "overdue_title_count": 0},
            }

        result = poll(
            api,
            MemoryStore(),
            NOW,
            notify=False,
            backlog_collector=collect,
            budget_seconds=100,
            clock=lambda: elapsed[0],
        )
        self.assertEqual(result["resolved_this_poll"], 0)
        self.assertEqual(admitted, [60])
        self.assertEqual(result["backlog_status_counts"], {"healthy": 2})

    def test_legacy_completed_observation_is_refreshed_for_new_evidence(
        self,
    ) -> None:
        store = MemoryStore()
        store.ledger[PIPELINE] = {
            "old": {
                "id": "old",
                "parent_resolved": True,
                "parent_job": None,
                "success": True,
                "running": False,
                "started_at": "2026-09-11T00:00:00Z",
                "completed_at": "2026-09-11T00:01:00Z",
            }
        }
        api = Api(
            jobs={
                "old": {
                    "id": "old",
                    "success": True,
                    "started_at": "2026-09-11T00:00:00Z",
                    "duration_ms": 60000,
                    "result": {"processed": 2},
                }
            }
        )
        poll(api, store, NOW, notify=False)
        self.assertIn("jobs_u/get/old", api.calls)
        self.assertEqual(
            store.ledger[PIPELINE]["old"]["observation_version"], 2
        )

    def test_inflight_source_success_uses_snapshot_completion_for_progress_and_recovery(
        self,
    ) -> None:
        from datetime import timedelta

        elapsed = [1000.0]
        store = MemoryStore()
        earlier = NOW - timedelta(hours=1)
        store.values["backlog-progress"] = {
            "country": {
                "last_progress_at": earlier.isoformat(),
                "count": 12,
                "pending_count": 12,
                "oldest_due_at": "2026-09-11T08:00:00Z",
                "last_success_at": earlier.isoformat(),
                "observation_complete": True,
            }
        }
        store.values["pipeline:f/monitoring/country_backlog"] = {
            "incident": {
                "active": True,
                "opened_at": earlier.isoformat(),
                "causes": ["country_backlog_stalled"],
                "pending_notification": None,
                "last_notified_at": earlier.isoformat(),
            }
        }

        def collect(ledger, jobs, now, remaining_seconds):
            elapsed[0] += 120
            return {
                "country": {
                    "complete": True,
                    "overdue_country_count": 12,
                    "overdue_title_count": 4,
                    "oldest_due_at": "2026-09-11T08:00:00Z",
                    "last_success_at": (
                        NOW + timedelta(seconds=90)
                    ).isoformat(),
                },
                "publication": {"complete": True, "overdue_title_count": 0},
            }

        result = poll(
            Api(),
            store,
            NOW,
            notify=False,
            backlog_collector=collect,
            clock=lambda: elapsed[0],
        )
        completed = (NOW + timedelta(seconds=120)).isoformat()
        country = next(
            report
            for report in result["pipelines"]
            if report["path"] == "f/monitoring/country_backlog"
        )
        self.assertEqual(country["status"], "healthy")
        self.assertTrue(country["progress_observed"])
        self.assertEqual(country["observed_at"], completed)
        self.assertEqual(result["backlog_observed_at"], completed)
        self.assertEqual(
            store.values["backlog-progress"]["country"]["last_observed_at"],
            completed,
        )
        self.assertEqual(
            store.values["pipeline:f/monitoring/country_backlog"]["incident"][
                "recovered_at"
            ],
            completed,
        )

    def test_crate_cluster_reports_persist_progress_and_open_incidents(
        self,
    ) -> None:
        from f.monitoring.cluster_health import shard_summaries

        store = MemoryStore()
        rows = [
            {
                "schema_name": "doc",
                "table_name": "movie",
                "id": 8,
                "primary": True,
                "node": "crate-02",
                "routing_state": "STARTED",
                "local_checkpoint": 74_002_505,
                "global_checkpoint": 68_595_116,
                "translog_bytes": 7_200_000_000,
            },
        ]

        def cluster(ledger, remaining_seconds):
            self.assertIs(ledger, store)
            self.assertGreater(remaining_seconds, 0)
            return {
                "complete": True,
                "shards": shard_summaries(rows),
                "nodes": [
                    {"name": "crate-03", "total_bytes": 100, "available_bytes": 60}
                ],
                "watermarks": {"low": "85%"},
            }

        result = poll(
            Api(),
            store,
            NOW,
            notify=False,
            cluster_collector=cluster,
            clock=lambda: 0,
        )
        self.assertEqual(result["infrastructure"]["crate_cluster"], "ok")
        self.assertEqual(
            result["cluster_status_counts"], {"unhealthy": 1, "healthy": 1}
        )
        self.assertIn("doc.movie#8", store.values["crate-cluster-progress"])
        self.assertFalse(
            store.values["pipeline:f/monitoring/crate_shards"]["incident"][
                "active"
            ]
        )
        self.assertFalse(
            store.values["pipeline:f/monitoring/crate_disk"]["incident"][
                "active"
            ]
        )

    def test_crate_cluster_collection_failure_is_unknown(self) -> None:
        store = MemoryStore()

        def unavailable(*args):
            raise RuntimeError("sensitive upstream details must not escape")

        result = poll(
            Api(), store, NOW, notify=False, cluster_collector=unavailable
        )
        self.assertEqual(result["infrastructure"]["crate_cluster"], "degraded")
        self.assertEqual(result["cluster_status_counts"], {"unknown": 2})
        self.assertNotIn("sensitive", str(result))


AWAITED = "f/tmdb_api/tmdb_fetch_details_from_api/awaited"
AWAITED_NOW = datetime(2026, 10, 14, 10, 20, tzinfo=timezone.utc)


class HourlyAwaitedListJobTests(unittest.TestCase):
    """The list of titles members wait for is stored every hour (docs/awaited-title-rechecks.md)."""

    def report(self, runs: dict) -> dict:
        """The checker's report at 10:20 UTC for the list job's runs, given by the hour they ran."""
        jobs = {}
        for hour, run in runs.items():
            jobs[f"run-{hour:02d}"] = {
                "id": f"run-{hour:02d}",
                "scheduled_for": f"2026-10-14T{hour:02d}:00:00Z",
                "started_at": f"2026-10-14T{hour:02d}:00:01Z",
                **run,
            }
        schedule = {
            "path": AWAITED,
            "script_path": AWAITED,
            "schedule": "0 0 * * * *",
            "timezone": "Europe/Berlin",
            "enabled": True,
        }
        result = poll(
            Api(list(jobs), jobs, [schedule]),
            MemoryStore(),
            AWAITED_NOW,
            notify=False,
        )
        return result["pipelines"][0]

    def stored(self) -> dict:
        return {
            "success": True,
            "duration_ms": 2000,
            "result": {"listed": 1110, "added": 0, "removed": 0},
        }

    def failed(self) -> dict:
        return {
            "success": False,
            "duration_ms": 2000,
            "result": {"error": {"name": "TimeoutError"}},
        }

    def test_hourly_runs_that_store_the_list_are_healthy(self) -> None:
        report = self.report({hour: self.stored() for hour in range(11)})

        self.assertEqual(report["status"], "healthy")
        self.assertEqual(report["outcomes"], {"useful": 11})

    def test_one_failed_run_is_left_to_the_next_hour(self) -> None:
        runs = {hour: self.stored() for hour in range(10)}
        runs[10] = self.failed()

        report = self.report(runs)

        self.assertEqual(report["status"], "healthy")
        self.assertEqual(report["causes"], [])

    def test_three_failed_runs_in_a_row_are_reported(self) -> None:
        runs = {hour: self.stored() for hour in range(8)}
        runs.update({hour: self.failed() for hour in (8, 9, 10)})

        report = self.report(runs)

        self.assertEqual(report["status"], "unhealthy")
        self.assertIn("consecutive_failures", report["causes"])

    def test_a_run_that_hangs_is_reported_before_the_next_hour(self) -> None:
        # The script's own timeout is 2 minutes.
        runs = {hour: self.stored() for hour in range(10)}
        runs[10] = {"running": True}

        report = self.report(runs)

        self.assertIn("excessive_runtime", report["causes"])


CRAWL = "f/priority/crawl_all"
EPISODES = "f/sync/copy/tmdb_episodes"
STARVATION_NOW = datetime(2026, 10, 16, 12, tzinfo=timezone.utc)


def every_five_minutes(path: str) -> dict:
    return {"path": path, "script_path": path, "schedule": "0 */5 * * * *",
            "timezone": "UTC", "enabled": True}


def execution(identity: str, minutes_ago: int, success: bool = True) -> dict:
    started = datetime.fromtimestamp(
        STARVATION_NOW.timestamp() - minutes_ago * 60, timezone.utc
    )
    return {
        "id": identity,
        "parent_job": None,
        "success": success,
        "started_at": started.isoformat(),
        "duration_ms": 1000,
        "result": {"inserted": 1} if success else {"error": "failed"},
    }


class StarvationTests(unittest.TestCase):
    """Old rows that never finish refreshing can't crowd out recent runs."""

    def setUp(self) -> None:
        self.store = MemoryStore()
        self.jobs = {}
        # 300 crawl runs whose only descendant is gone, so they stay incomplete.
        self.crawls = [f"crawl-{n:04d}" for n in range(300)]
        for n, identity in enumerate(self.crawls):
            self.jobs[identity] = {
                **execution(identity, 2000 - n),
                "flow_status": {"modules": [{"job": "gone-" + identity}]},
            }
            self.store.ledger.setdefault(CRAWL, {})[identity] = {
                **execution(identity, 2000 - n), "observation_version": 2,
                "parent_resolved": True, "evidence_incomplete": True,
                "unresolved_descendants": ["gone-" + identity],
            }
        # The episode sync's 3 newest of 20 runs failed; none is in the ledger.
        self.episodes = [f"ep-{n:04d}" for n in range(20)]
        for n, identity in enumerate(self.episodes):
            self.jobs[identity] = execution(identity, 100 - n * 5, n < 17)
        self.api = Api(
            jobs=self.jobs,
            schedules=[every_five_minutes(CRAWL), every_five_minutes(EPISODES)],
        )

    def call(self, path):
        if path.startswith("jobs/list_filtered_uuids"):
            schedule = parse_qs(urlsplit(path).query)["schedule_path"][0]
            return self.episodes if schedule == EPISODES else self.crawls
        if path.startswith("jobs_u/get/gone-"):
            raise FileNotFoundError(path)
        return self.api(path)

    def poll(self, max_resolutions: int) -> dict:
        self.api.calls = []
        return poll(self.call, self.store, STARVATION_NOW, notify=False,
                    max_resolutions=max_resolutions)

    def resolved(self, prefix: str) -> list[str]:
        return [
            call.rsplit("/", 1)[-1] for call in self.api.calls
            if call.startswith("jobs_u/get/" + prefix)
        ]

    def test_newest_runs_resolve_before_old_incomplete_rows(self) -> None:
        result = self.poll(max_resolutions=8)

        self.assertEqual(
            set(self.resolved("ep-")), {"ep-0017", "ep-0018", "ep-0019"}
        )
        # 6 of the 8 go to each schedule's 3 newest runs, 2 to old rows.
        crawls = self.resolved("crawl-")
        self.assertLessEqual({"crawl-0299", "crawl-0298", "crawl-0297"}, set(crawls))
        self.assertEqual(len(crawls), 5)
        episodes = next(r for r in result["pipelines"] if r["path"] == EPISODES)
        self.assertIn("consecutive_failures", episodes["causes"])

    def test_old_incomplete_rows_are_refreshed_a_limited_number_per_poll(
        self,
    ) -> None:
        result = self.poll(max_resolutions=800)

        # The 3 newest crawls, then 40 old rows; every episode run is resolved.
        self.assertEqual(len(self.resolved("crawl-")), 3 + 40)
        self.assertEqual(len(self.resolved("ep-")), 20)
        self.assertEqual(result["resolution_candidates"]["stale_refresh"], 297)
        refreshed = [
            job for job in self.store.ledger[CRAWL].values()
            if job.get("refreshed_at")
        ]
        self.assertEqual(len(refreshed), 43)

    def test_old_rows_rotate_least_recently_refreshed_first(self) -> None:
        self.poll(max_resolutions=800)
        newest = {"crawl-0299", "crawl-0298", "crawl-0297"}
        first = set(self.resolved("crawl-")) - newest
        self.poll(max_resolutions=800)
        second = set(self.resolved("crawl-")) - newest

        self.assertEqual(len(second), 40)
        self.assertFalse(first & second)

    def test_a_row_still_marked_running_is_refreshed_first(self) -> None:
        self.store.ledger[CRAWL]["crawl-0001"].update(running=True, success=None)

        self.poll(max_resolutions=1)

        self.assertEqual(self.resolved(""), ["crawl-0001"])

    def test_a_job_windmill_no_longer_has_waits_with_the_old_rows(self) -> None:
        self.store.ledger[CRAWL]["crawl-0000-deleted"] = {
            "id": "crawl-0000-deleted", "observation_version": 2, "parent_resolved": False,
            "lookup_error": "job_unavailable",
        }

        result = self.poll(max_resolutions=6)

        self.assertNotIn("crawl-0000-deleted", self.resolved(""))
        self.assertEqual(result["resolution_candidates"]["in_flight"], 0)
        self.assertEqual(result["resolution_candidates"]["stale_refresh"], 298)


if __name__ == "__main__":
    unittest.main()
