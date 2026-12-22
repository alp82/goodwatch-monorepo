"""Sitemap publication boundary: checked output, narrow scope, atomic update."""
import io
import json
from datetime import date
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).parents[1] / "windmill"))
from f.seo import regenerate_sitemaps as worker


class SitemapRegenerationTests(unittest.TestCase):
    def test_diff_updates_adds_deletes_only_generated_files(self):
        prefix = worker.OUTPUT
        files = {prefix + "sitemap.xml": b"same", prefix + "sitemap_new.xml": b"new"}
        existing = {prefix + "sitemap.xml": worker.blob_sha(b"same"),
                    prefix + "sitemap_old.xml": "old", prefix + "keep.txt": "keep",
                    "elsewhere/sitemap.xml": "keep", prefix + "nested/sitemap.xml": "keep"}
        changes = worker.changes_for(files, existing)
        self.assertEqual([c["path"] for c in changes],
                         [prefix + "sitemap_new.xml", prefix + "sitemap_old.xml"])
        self.assertEqual(changes[0]["content"], "new")
        self.assertIsNone(changes[1]["sha"])
        self.assertEqual(worker.changes_for(files, {p: worker.blob_sha(b) for p, b in files.items()}), [])

    def test_out_of_scope_and_empty_output_rejected(self):
        for files in ({}, {"README.md": b"no"}, {worker.OUTPUT + "../sitemap.xml": b"no"}):
            with self.subTest(files=files), self.assertRaises(ValueError):
                worker.changes_for(files, {})

    def run_main(self, dry_run, unchanged=False, failed=False):
        files = {worker.OUTPUT + "sitemap.xml": b"generated"}
        existing = {p: worker.blob_sha(b) for p, b in files.items()} if unchanged else {}
        with (patch.object(worker, "snapshot", return_value=("head", "tree", existing)),
              patch.object(worker, "load_sources"),
              patch.object(worker, "load_previous"),
              patch.object(worker, "generate_and_check", return_value=(1128, files)) as check,
              patch.object(worker, "publish", return_value="commit") as publish,
              patch.object(worker.wmill, "get_variable") as secret):
            if failed:
                check.side_effect = RuntimeError("check failed")
                with self.assertRaisesRegex(RuntimeError, "check failed"):
                    worker.main(dry_run)
                publish.assert_not_called()
            else:
                result = worker.main(dry_run)
                self.assertEqual(result["url_count"], 1128)
                if dry_run or unchanged:
                    publish.assert_not_called()
                    self.assertIsNone(result["commit"])
                else:
                    publish.assert_called_once()
                    self.assertEqual(result["commit"], "commit")
            secret.assert_not_called()

    def test_dry_run_never_publishes_or_reads_token(self):
        self.run_main(True)

    def test_unchanged_live_run_never_publishes_or_reads_token(self):
        self.run_main(False, unchanged=True)

    def test_failed_check_never_publishes(self):
        self.run_main(False, failed=True)

    def test_changed_passing_live_run_publishes(self):
        self.run_main(False)

    def test_single_commit_and_non_force_update(self):
        changes = [{"path": worker.OUTPUT + "sitemap.xml", "content": "xml"}]
        with (patch.object(worker.wmill, "get_variable", return_value="test-secret"),
              patch.object(worker, "request", side_effect=[
                  {"object": {"sha": "head"}}, {"sha": "new-tree"}, {"sha": "new-commit"}, {},
              ]) as api):
            self.assertEqual(worker.publish("head", "tree", changes), "new-commit")
        calls = api.call_args_list
        self.assertEqual(calls[1].args[2], {"base_tree": "tree", "tree": changes})
        self.assertEqual(calls[2].args[2]["parents"], ["head"])
        self.assertIn("(#351)", calls[2].args[2]["message"])
        self.assertEqual(calls[3].args[2], {"sha": "new-commit", "force": False})
        self.assertEqual(len(calls), 4)

    def test_concurrent_main_change_prevents_any_write(self):
        with (patch.object(worker.wmill, "get_variable", return_value="test-secret"),
              patch.object(worker, "request", return_value={"object": {"sha": "new-head"}}) as api,
              self.assertRaisesRegex(RuntimeError, "main changed")):
            worker.publish("head", "tree", [{}])
        api.assert_called_once()

    def unrelated_main_change(self, newer):
        existing = {path: "same" for path in worker.SOURCE_FILES} | {worker.OUTPUT + "sitemap.xml": "old",
                                                                       "README.md": "a"}
        changes = [{"path": worker.OUTPUT + "sitemap.xml", "content": "xml"}]
        with (patch.object(worker.wmill, "get_variable", return_value="test-secret"),
              patch.object(worker, "request", side_effect=[
                  {"object": {"sha": "new-head"}},
                  {"sha": "new-tree", "tree": [{"path": p, "sha": h, "type": "blob"} for p, h in newer(existing).items()]},
                  {"sha": "built-tree"}, {"sha": "new-commit"}, {},
              ]) as api):
            return worker.publish("head", "tree", changes, existing), api.call_args_list

    def test_an_unrelated_main_change_is_built_on(self):
        commit, calls = self.unrelated_main_change(lambda existing: existing | {"README.md": "b"})
        self.assertEqual(commit, "new-commit")
        self.assertEqual(calls[2].args[2]["base_tree"], "new-tree")
        self.assertEqual(calls[3].args[2]["parents"], ["new-head"])
        self.assertEqual(calls[4].args[2], {"sha": "new-commit", "force": False})

    def test_an_unrelated_route_change_is_built_on_and_a_landing_route_change_is_not(self):
        with patch.object(worker, "LANDING_ROUTE_FILES", ["goodwatch-webapp/app/routes/hot.tsx"]):
            commit, _ = self.unrelated_main_change(
                lambda e: e | {"goodwatch-webapp/app/routes/api.start.rolls.ts": "changed"})
            self.assertEqual(commit, "new-commit")
            with self.assertRaisesRegex(RuntimeError, "main changed the sitemap"):
                self.unrelated_main_change(lambda e: e | {"goodwatch-webapp/app/routes/hot.tsx": "changed"})

    def test_a_main_change_to_sources_or_sitemaps_prevents_any_write(self):
        for newer in (lambda e: e | {worker.SOURCE_FILES[0]: "changed"},
                      lambda e: e | {worker.OUTPUT + "sitemap.xml": "changed"},
                      lambda e: e | {worker.OUTPUT + "sitemap_extra.xml": "added"}):
            with self.subTest(), self.assertRaisesRegex(RuntimeError, "main changed the sitemap"):
                self.unrelated_main_change(newer)

    def test_browse_dates_survive_a_slow_site(self):
        generator = type("G", (), {"newest_lastmod": staticmethod(lambda xml: date(2026, 12, 5))})
        with patch.object(worker, "request", side_effect=[TimeoutError("read timed out"), b"<urlset/>"]):
            self.assertEqual(worker.browse_newest(generator, pause=0), date(2026, 12, 5))
        with patch.object(worker, "request", side_effect=TimeoutError("read timed out")):
            self.assertIsNone(worker.browse_newest(generator, pause=0))

    def test_http_error_does_not_expose_response_or_secret(self):
        error = HTTPError("https://api.github.com", 403, "private", {}, io.BytesIO(b"private"))
        with patch.object(worker, "urlopen", side_effect=error), self.assertRaisesRegex(RuntimeError, "HTTP 403") as caught:
            worker.request(worker.API, token="test-secret")
        self.assertTrue(caught.exception.__suppress_context__)
        self.assertNotIn("private", str(caught.exception))

    def test_snapshot_refuses_truncated_tree(self):
        with patch.object(worker, "request", side_effect=[
            {"object": {"sha": "head"}}, {"truncated": True},
        ]), self.assertRaisesRegex(RuntimeError, "truncated"):
            worker.snapshot()

    def test_sources_are_all_pinned_to_one_revision(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(worker, "request", return_value=b"source") as api:
            worker.load_sources(Path(directory), "pinned-sha")
            self.assertEqual(api.call_count, len(worker.SOURCE_FILES))
            for call, path in zip(api.call_args_list, worker.SOURCE_FILES):
                self.assertEqual(call.args[0], f"https://raw.githubusercontent.com/{worker.REPOSITORY}/pinned-sha/{path}")
                self.assertEqual((Path(directory) / path).read_bytes(), b"source")
                self.assertNotIn("token", call.kwargs)

    def test_previous_artifacts_pinned_and_scope_limited(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(worker, "request", return_value=b"xml") as api:
            root = Path(directory)
            existing = {worker.OUTPUT + "sitemap.xml": "sha",
                        worker.OUTPUT + "sitemap_static.xml": "sha",
                        worker.OUTPUT + "nested/sitemap.xml": "sha",
                        worker.OUTPUT + "keep.txt": "sha", "elsewhere/sitemap.xml": "sha"}
            worker.load_previous(root, "pinned-sha", existing)
            self.assertEqual(sorted(p.name for p in (root / "previous-sitemaps").iterdir()),
                             ["sitemap.xml", "sitemap_static.xml"])
            self.assertEqual(api.call_count, 2)
            for call in api.call_args_list:
                self.assertIn("/pinned-sha/" + worker.OUTPUT, call.args[0])
                self.assertNotIn("token", call.kwargs)

    def test_missing_token_never_calls_github(self):
        with (patch.object(worker.wmill, "get_variable", return_value=""),
              patch.object(worker, "request") as api,
              self.assertRaisesRegex(RuntimeError, "Missing secret")):
            worker.publish("head", "tree", [{}])
        api.assert_not_called()

    def test_ref_update_rejection_is_a_failed_job_without_retry(self):
        with (patch.object(worker.wmill, "get_variable", return_value="test-secret"),
              patch.object(worker, "request", side_effect=[
                  {"object": {"sha": "head"}}, {"sha": "new-tree"}, {"sha": "new-commit"},
                  RuntimeError("GitHub request failed: HTTP 422"),
              ]) as api,
              self.assertRaisesRegex(RuntimeError, "HTTP 422")):
            worker.publish("head", "tree", [{}])
        self.assertEqual(api.call_count, 4)

    def test_real_generator_and_checker_fail_closed(self):
        # Exercise the actual repository logic with a fake DB and HTTP responses.
        self.run_real_generator(lambda url: 200, 200)
        self.run_real_generator(lambda url: 404, 404)

    def test_a_visible_change_dates_only_that_page(self):
        first, again = self.run_real_generator(lambda url: 200, 200, replay_changed="hot.tsx")
        static = again[worker.OUTPUT + "sitemap_static.xml"].decode()
        self.assertIn("/hot</loc>\n    <lastmod>2026-10-25</lastmod>", static)
        self.assertEqual(static.count("<lastmod>2026-10-25</lastmod>"), 1)
        self.assertIn("/map</loc>\n    <lastmod>2026-09-01</lastmod>", static)
        # The changed file gets the run's day in the index.
        index = again[worker.OUTPUT + "sitemap.xml"].decode()
        self.assertIn("sitemap_static.xml</loc>\n    <lastmod>2026-10-25</lastmod>", index)
        state = json.loads(again[worker.STATE])
        self.assertEqual(state["urls"]["https://goodwatch.app/hot"]["date"], "2026-10-25")

    def test_no_title_file_is_listed(self):
        # Owner decision Q158: the title cohort stays indexed without a sitemap.
        files = self.run_real_generator(lambda url: 200, 200)
        self.assertEqual(sorted(files), [worker.OUTPUT + "sitemap.xml", worker.OUTPUT + "sitemap_static.xml",
                                         worker.STATE])
        index = files[worker.OUTPUT + "sitemap.xml"].decode()
        self.assertEqual(index.count("<sitemap>"), 2)
        self.assertNotIn("detail", index)

    def test_people_profiles_and_new_pages_are_never_listed(self):
        # The indexable set is small: a member with enough scores, thirty substantive people and the site's pages
        # index are all there, and none of them is listed.
        files = self.run_real_generator(lambda url: 200, 200)
        index = files[worker.OUTPUT + "sitemap.xml"].decode()
        for name in ("sitemap_people.xml", "sitemap_profiles.xml", "sitemap_new.xml"):
            self.assertNotIn(worker.OUTPUT + name, files)
            self.assertNotIn(name, index)

    def test_failing_live_checks_on_a_replay_publish_nothing(self):
        self.run_real_generator(lambda url: 200, 200, replay_status_of=lambda url: 503 if url.endswith("/hot") else 200)

    def test_only_a_gone_or_noindex_new_page_is_left_out(self):
        for reason, left in [
            ("status 404", True), ("status 410", True),
            ("robots meta tag says 'noindex, follow', a sitemap lists pages to index", True),
            ("X-Robots-Tag says 'noindex', a sitemap lists pages to index", True),
            ("robots meta tag says 'none', a sitemap lists pages to index", True),
            ("X-Robots-Tag says 'googlebot: none', a sitemap lists pages to index", True),
            ("X-Robots-Tag says 'NONE', a sitemap lists pages to index", True),
            ("robots meta tag says 'nonexistent', a sitemap lists pages to index", False),
            ("status 503", False), ("status 500", False), ("status 429", False),
            ("no answer (TimeoutError: timed out)", False),
            ("status 302, redirects to https://goodwatch.app/new/us", False),
        ]:
            with self.subTest(reason=reason):
                self.assertEqual(worker.page_left(reason), left)

    def test_without_a_previous_file_a_failing_index_writes_none(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "previous-sitemaps").mkdir()
            generator = Mock()
            generator.create_new_sitemap.side_effect = HTTPError("u", 503, "incomplete", {}, None)
            with patch("builtins.print"):
                self.assertEqual(worker.new_on_services_sitemap(generator, root), {"pages": [], "lastmod": None})
            generator.write_new_sitemap.assert_not_called()

    def run_real_generator(self, status_of, status, replay_status_of=None, replay_changed=None):
        import shutil
        repo = Path(__file__).resolve().parents[2]
        files = None
        for status in (status,):
            with self.subTest(status=status), tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                for name in worker.SOURCE_FILES:
                    target = root / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(repo / name, target)
                # Fixed posts, so the count does not follow the repository's blog.
                (root / worker.BLOG_POSTS).write_text(json.dumps([
                    {"slug": "b-post", "published": "2026-10-01", "updated": "2026-10-12"},
                    {"slug": "a-post", "published": "2026-10-02", "updated": "2026-10-02"},
                ]))
                connection = Mock()
                def execute(sql, *args):
                    if 'FROM doc.user_profile' in sql:
                        # One member with a handle and enough public scores (sitemap_profiles.py).
                        connection.cursor.return_value.fetchall.return_value = [("u1", "amy", 30, 1792713600000, 1792895400000)]
                        return
                    if 'FROM doc.user_setting' in sql:
                        connection.cursor.return_value.fetchall.return_value = []
                        return
                    if 'FROM person_appeared_in' in sql or 'FROM person_worked_on' in sql:
                        connection.cursor.return_value.fetchall.return_value = [
                            (i, j) for i in range(1, 31) for j in (1, 2, 3)]
                        return
                    if 'FROM person WHERE' in sql:
                        connection.cursor.return_value.fetchall.return_value = [(i, f'Person {i}', 100-i) for i in range(1,31)]
                        return
                    count = 700 if 'FROM movie WHERE' in sql else 300
                    connection.cursor.return_value.fetchall.return_value = [
                        (i, "Example", "Example", None, None, 10000-i, i) for i in range(1, count+1)]
                connection.cursor.return_value.execute.side_effect = execute
                original_load = worker.load_module
                generation_day = [date(2026, 10, 18)]

                generators = []
                live = [status_of]
                # The landing pages' route files in the pinned tree (their blob hashes fingerprint them).
                route_blobs = {f"goodwatch-webapp/app/routes/{name}": f"blob-{name}" for name in (
                    "_index.tsx", "$type._index.tsx", "$type.top.tsx", "awards._index.tsx", "discover.($type).tsx",
                    "map.tsx", "hot.tsx", "how-it-works.tsx", "about.tsx", "stats.tsx", "streaming-changes.tsx",
                    "use-with-ai.tsx", "yepwatch.tsx", "community._index.tsx")}
                # Each URL's content version; a replay can change one page's.
                changed = [lambda url: 1]

                def load(name, path):
                    module = original_load(name, path)
                    if name == "sitemap_generator":
                        generators.append(module)
                        history_class = module.SitemapHistory
                        module.SitemapHistory = lambda directory: history_class(directory, today=generation_day[0])
                    if name == "sitemap_checker":
                        # The page fingerprint: the URL's content version (sitemap_fingerprint.py reads it from the page).
                        module.fetch = lambda url: (live[0](url), f'<link rel="canonical" href="{url}">', None,
                                                    (), None,
                                                    f"{url}@{changed[0](url)}" if "/movie/" in url or "/show/" in url
                                                    or "/person/" in url else None)
                        module.fetch_robots = lambda: (module.RobotsRules("User-agent: *\nDisallow: /api/\n"), None)
                        module.MIN_DELAY_SECONDS = 0
                        module.BUSY_PAUSE_SECONDS = 0
                        module.RETRY_COOLDOWNS_SECONDS = (0, 0)
                    return module

                with (patch.object(worker.client, "connect", return_value=connection),
                      patch.object(worker, "commit_day", return_value=lambda path: date(2026, 9, 1)),
                      patch.object(worker, "browse_newest", return_value=date(2026, 10, 17)),
                      patch.object(worker.wmill, "get_variable", return_value="test"),
                      patch.object(worker, "load_module", side_effect=load),
                      patch("builtins.print")):
                    if status == 200:
                        count, files = worker.generate_and_check(root, route_blobs)
                        # Static pages (with the Top lists) and blog pages. Static pages come from the generator's
                        # own list, so a new landing page doesn't make this count stale. The Browse pages are listed by
                        # the site itself (sitemap_browse.xml), so no file here holds them; titles are listed nowhere.
                        generator = generators[-1]
                        static_pages = len(generator.STATIC_ROUTES) + 3
                        self.assertEqual(count, static_pages)
                        index = files[worker.OUTPUT + "sitemap.xml"].decode()
                        self.assertIn("/sitemaps/sitemap_browse.xml</loc>\n    <lastmod>2026-10-17</lastmod>", index)
                        self.assertNotIn("sitemap_categories", index)
                        static = files[worker.OUTPUT + "sitemap_static.xml"].decode()
                        self.assertIn("<loc>https://goodwatch.app/blog</loc>\n    <lastmod>2026-10-12</lastmod>", static)
                        self.assertIn("<loc>https://goodwatch.app/blog/a-post</loc>\n    <lastmod>2026-10-02</lastmod>", static)
                        self.assertIn("<loc>https://goodwatch.app/blog/b-post</loc>\n    <lastmod>2026-10-12</lastmod>", static)
                        # The blog URLs keep their own dates; a landing page without state gets its route file's
                        # last commit day.
                        self.assertEqual(static.count("<lastmod>"), 3 + len(generator.STATIC_ROUTES))
                        self.assertIn("<loc>https://goodwatch.app/hot</loc>\n    <lastmod>2026-09-01</lastmod>", static)
                        self.assertLess(static.index("/use-with-ai<"), static.index("/blog<"))
                        self.assertLess(static.index("/blog/a-post<"), static.index("/blog/b-post<"))
                        self.assertEqual(len(files), 3)
                        self.assertIn(worker.STATE, files)
                        # Replay from the exact generated artifacts: history and cohort
                        # state must preserve every byte on an unchanged rerun.
                        previous = root / "previous-sitemaps"
                        previous.mkdir()
                        for path, content in files.items():
                            (previous / Path(path).name).write_bytes(content)
                        shutil.rmtree(root / worker.OUTPUT)
                        generation_day[0] = date(2026, 10, 25)
                        if replay_changed:
                            route_blobs = {**route_blobs,
                                           f"goodwatch-webapp/app/routes/{replay_changed}": "blob-changed"}
                        if replay_status_of:
                            live[0] = replay_status_of
                            with self.assertRaisesRegex(RuntimeError, "Sitemap check failed"):
                                worker.generate_and_check(root, route_blobs)
                            return files
                        again_count, again = worker.generate_and_check(root, route_blobs)
                        self.assertEqual(again_count, count)
                        if replay_changed:
                            return files, again
                        # Unchanged content keeps every date, so the files are the same bytes.
                        self.assertEqual(again, files)
                    else:
                        with self.assertRaisesRegex(RuntimeError, "Sitemap check failed"):
                            worker.generate_and_check(root, route_blobs)
                self.assertEqual(connection.close.call_count, 2 if status == 200 else 1)
                self.assertEqual(connection.cursor.return_value.close.call_count, 2 if status == 200 else 1)
        return files


if __name__ == "__main__":
    unittest.main()
