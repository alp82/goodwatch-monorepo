import ast
from collections import Counter
from datetime import datetime, timezone
import json
from fnmatch import fnmatch
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "goodwatch-webapp"
SHIPPED = WEB / "server-data/trope-index.jsonl.gz"
sys.path.insert(0, str(ROOT / "goodwatch-flows/windmill"))

from f.sync.copy import trope_index as job
from f.sync.copy import trope_index_format as fmt

NOW = datetime(2026, 12, 1, tzinfo=timezone.utc)
URL = job.TV_TROPES + "ChekhovsGun"
MOVIE = fmt.MOVIE + 603
SHOW = fmt.SHOW + 1396


class MemoryRedis:
    def __init__(self):
        self.keys = {}
        self.ttls = {}
        self.corrupt_artifacts = False

    def get(self, key):
        value = self.keys.get(key)
        return b"corrupt" if value and self.corrupt_artifacts and ":artifact:" in key else value

    def set(self, key, value, nx=False, ex=None):
        if nx and key in self.keys:
            return False
        self.keys[key] = value.encode() if isinstance(value, str) else value
        self.ttls[key] = ex
        return True

    def delete(self, key):
        self.ttls.pop(key, None)
        return self.keys.pop(key, None) is not None

    def eval(self, script, count, *args):
        lock = args[0]
        if self.get(lock) != args[count].encode():
            return 0
        if script == job.UNLOCK:
            return self.delete(lock)
        assert script == job.SWITCH and count == 3
        self.set(args[2], args[4], ex=args[5])
        return self.set(args[1], args[4])

    def scan_iter(self, match, count):
        return iter([key for key in self.keys if fnmatch(key, match)])


class FixtureCrate:
    def __init__(self):
        self.health = "GREEN"
        self.heads = {603: "Subverted at first.", 1396: None}
        self.updates = {603, 1396}
        self.opening = "A description explains the use of something seen early in the story, when it matters later."
        self.fingerprint = "hash"
        self.calls = []

    @property
    def doc(self):
        # "description" links to a directory page in another case, "story" to the trope itself, "early" to a work.
        links = [[2, 13, job.TV_TROPES + "other"], [55, 60, job.TV_TROPES + "ChekhovsGun"],
                 [41, 46, "https://tvtropes.org/pmwiki/pmwiki.php/Film/Early"]]
        return json.dumps({"blocks": [{"kind": "p", "links": links, "text": self.opening}],
                           "source": "crawl", "v": 1}, sort_keys=True)

    def select(self, sql, args):
        self.calls.append((sql, args))
        assert not any(isinstance(arg, list) and not arg for arg in args), args
        if sql == job.HEALTH_SQL:
            return [(self.health,)]
        def media(id):
            return "show" if id == 1396 else "movie"

        if sql == job.MEMBERS_SQL:
            _, urls, after, limit = args
            if URL not in urls:
                return []
            return [(URL, id, media(id), "Gun", id in self.updates)
                    for id in sorted(self.heads) if id > after][:limit]
        if sql == job.HEAD_PAGE_SQL:
            urls, after, limit = args
            if URL not in urls:
                return []
            return [(URL, id, media(id), "Gun", self.heads[id])
                    for id in sorted(self.heads) if id > after][:limit]
        if sql.startswith(job.HEADS_SQL.split("{}")[0]):
            return [(URL, id, kind, "Gun", self.heads[id])
                    for url, kind, ids in zip(args[:-1:3], args[1:-1:3], args[2:-1:3])
                    for id in ids if url == URL and media(id) == kind][:args[-1]]
        if sql == job.CATALOG_SQL:
            return [(URL, self.fingerprint)] if URL in args[0] else []
        if sql == job.DESCRIPTIONS_SQL:
            assert URL in args[0]
            return [(URL, self.fingerprint, self.opening[:job.DESCRIPTION_CHARS + 1], self.doc[:job.DOC_CHARS])]
        if sql == job.DOCS_SQL:
            return [(URL, self.doc[:job.DOC_CHARS])] if URL in args[0] else []
        if "FROM movie" in sql:
            return [(603, "The Matrix", 1999, "/a.jpg", NOW, 12_000, 7)]
        if "FROM show" in sql:
            return [(1396, "Breaking Bad", 2008, "/b.jpg", NOW, 5_000, 8)]
        raise AssertionError(sql)


def is_changed_head(sql):
    return sql.startswith(job.HEADS_SQL.split("{}")[0]) and sql != job.HEAD_PAGE_SQL


class FormatTest(unittest.TestCase):
    def test_play_examples_match_typescript(self):
        cases = [
            ("Subverted: the hero dies.", "subverted"),
            ("Double subverted when she comes back.", "subverted"),
            ("Partially averted, since nobody notices.", "averted"),
            ('"Inverted" with the villain.', "inverted"),
            ("Lampshaded by the narrator.", "lampshaded"),
            ("Zig-zagged throughout the series.", "played-with"),
            ("  Exaggerated to absurd levels.", "exaggerated"),
            ("Downplayed: only one scene.", "downplayed"),
            ("Ripley is the lone survivor.", "straight"),
            ("", "straight"),
            ("The subverted expectations come later.", "straight"),
        ]
        for text, expected in cases:
            with self.subTest(text=text):
                self.assertEqual(fmt.play_of(text), expected)
        entities = json.loads((WEB / "app/server/profile/html-entities.json").read_text())
        self.assertEqual(fmt.writeup_play('<span>&ldquo;Inverted</span><strong', entities), "inverted")
        self.assertEqual(fmt.writeup_play('<!-- Subverted --><script>averted</script> &unknown; Inverted', entities),
                         "straight")
        self.assertEqual(fmt.writeup_play("&#x201c;(Subverted", entities), "subverted")
        self.assertIsNone(fmt.writeup_play(None, entities))

    def test_opening_skips_boilerplate_and_short_paragraphs_and_trims_at_a_word(self):
        paragraph = "An opening with no ending " * 40
        description = "This page " * 10 + "\r\n \r\nShort!\n\n" + paragraph
        expected = paragraph[:400]
        self.assertEqual(fmt.opening_of(description), expected)
        self.assertEqual(fmt.opening_of(description, truncated=True), expected)
        self.assertIsNone(fmt.opening_of("This page " * 100, truncated=True))

    def test_pickable_known_bent_fallback_and_feels(self):
        scores = ["one", "two", "three", "four", "five"]
        facts = {}
        for n in range(1, 21):
            key = fmt.MOVIE + n
            fingerprint = dict.fromkeys(scores, 9 if n <= 8 else 1)
            facts[key] = fmt.Title(key, str(n), 2000, "/movie", True, 1100 + n, fingerprint)
        facts[SHOW] = fmt.Title(SHOW, "A show", 2002, "/show", True, 1100, {})
        low = fmt.MOVIE + 41
        facts[low] = fmt.Title(low, "A lower-vote movie", None, "/poster", True, 999, {})
        future = fmt.MOVIE + 42
        facts[future] = fmt.Title(future, "Future", 2030, "/poster", False, 4000, {})
        counts = Counter({low: 20, future: 20})
        members = {fmt.MOVIE + n: (1, 1) if n in (1, 2) else (1, 0) for n in range(1, 9)}
        members[facts[SHOW].key] = (0, 0)
        members[low] = (0, 0)
        index = fmt.build_index("2026-12-01", scores, facts, counts, [("Gun", None, [], members)])
        header, titles, tropes = index
        self.assertEqual(titles, [(low, "A lower-vote movie", None, "/poster", 1),
                                  (SHOW, "A show", 2002, "/show", 0)])
        self.assertEqual(header["usual"], [[4.2] * 5, [0] * 5, [4.2] * 5])
        self.assertEqual(tropes, [{
            "id": "Gun", "known": [8, 1], "bent": 25, "titles": [0, 1],
            "feels": [[[i, 9.0] for i in range(4)], [], [[i, 9.0] for i in range(4)]],
        }])

    def test_opening_links_keep_main_pages_in_utf16_offsets(self):
        main = job.TV_TROPES
        text = "😀 The Hero meets the Big Bad... in Film Name, a Chekhov's Gun story."
        links = [[3, 11, main + "TheHero"], [22, 29, main + "bigbad"], [36, 45, main.replace("Main", "Film") + "Name"],
                 [47, 59, main + "ChekhovsGun"], [60, 65, main + "NotInTheDirectory"]]
        doc = json.dumps({"blocks": [{"kind": "heading", "text": "😀 The Hero"},
                                     {"kind": "p", "links": links, "text": text}], "source": "crawl", "v": 1},
                         sort_keys=True)
        opening = "😀 The Hero meets the Big Bad… in Film Name, a Chekhov's"
        found = fmt.opening_links(opening, doc, "ChekhovsGun")
        self.assertEqual(found, [[3, 11, "TheHero"], [22, 29, "bigbad"]])
        units = opening.encode("utf-16-le")
        self.assertEqual([units[2 * s:2 * e].decode("utf-16-le") for s, e, _ in found], ["The Hero", "Big Bad"])
        # A prefix of the document still holds the whole first block; a cut inside it holds nothing.
        self.assertEqual(fmt.opening_links(opening, doc[:doc.index('"source"')], "ChekhovsGun"), found)
        self.assertEqual(fmt.opening_links(opening, doc[:120], "ChekhovsGun"), [])
        self.assertEqual(fmt.opening_links("Something else entirely.", doc, "X"), [])
        self.assertEqual(fmt.opening_links(opening, None, "X"), [])

    def test_parse_refuses_links_out_of_order_or_outside_the_opening(self):
        index = fmt.build_index("2026-12-01", ["one"], {MOVIE: fmt.Title(MOVIE, "M", 1999, "/m", True, 2000, {})},
                                Counter({MOVIE: 20}), [("Gun", "An opening.", [[3, 10, "Other"]], {MOVIE: (1, 0)})])
        self.assertEqual(fmt.parse(fmt.encode(index))[2][0]["links"], [[3, 10, "Other"]])
        for links in ([[3, 12, "Other"]], [[3, 10, "A"], [5, 8, "B"]], [[3, 3, "A"]], [], [[1, 2]]):
            index[2][0]["links"] = links
            with self.subTest(links=links), self.assertRaises(ValueError):
                fmt.parse(fmt.encode(index))

    def test_dry_run_against_shipped(self):
        result = job.dry_run(ROOT / "goodwatch-flows/tests/fixtures/trope_index_dry_run.json", SHIPPED)
        self.assertEqual((result["titles"], result["tropes"], result["scores"]), (3, 1, 74))


class JobTest(unittest.TestCase):
    def setUp(self):
        self.redis = MemoryRedis()
        self.crate = FixtureCrate()
        self.config = {"ids": ["ChekhovsGun", "Other"], "entities": {},
                       "baseline": {"titles": 2, "tropes": 1}}

    def run_once(self, *, force=False):
        reads = job.Reads(self.crate.select, sleep=lambda _: None)
        return job.run(self.redis, reads, self.config, ["tension"], NOW, force=force)

    def stored(self):
        manifest = json.loads(self.redis.get(job.CURRENT_KEY))
        blob = b"".join(self.redis.get(job.chunk_key(manifest["version"], i)) for i in range(manifest["chunks"]))
        return manifest, blob

    def test_resumes_at_completed_url_batch_and_publishes_an_app_readable_artifact(self):
        with patch.object(job, "STATEMENT_BUDGET", 5), patch.object(
                job, "bucket_for", side_effect=lambda id: 0 if id == "ChekhovsGun" else 1):
            result = self.run_once()
            self.assertFalse(result["published"])
            self.assertEqual(result["buckets_complete"], 1)
            self.assertIsNone(self.redis.get(job.CURRENT_KEY))
        self.crate.calls.clear()
        with patch.object(job, "CHUNK_BYTES", 43), patch.object(
                job, "bucket_for", side_effect=lambda id: 0 if id == "ChekhovsGun" else 1):
            result = self.run_once()
        self.assertTrue(result["published"])
        self.assertGreater(result["chunks"], 1)
        self.assertFalse(any(sql == job.MEMBERS_SQL and URL in args[1] for sql, args in self.crate.calls))
        manifest, blob = self.stored()
        self.assertEqual(fmt.parse(blob)[2][0]["bent"], 100)
        self.assertEqual(manifest["titles"], 2)
        self.assertEqual(manifest["built"], fmt.parse(blob)[0]["built"])
        self.assertEqual(manifest["directory"], job.directory_hash(self.config["ids"]))
        script = """
import './app/server/title-filter/test-alias.ts'
const { decodeTropeIndex } = await import('./app/server/browse/tropes-hub/artifact.server.ts')
const { readFileSync } = await import('node:fs')
const index = await decodeTropeIndex(readFileSync(0))
process.stdout.write(JSON.stringify(index.header))
"""
        parsed = subprocess.run(["node", "--input-type=module", "-e", script], cwd=WEB,
                                input=blob, capture_output=True, check=True)
        self.assertEqual(json.loads(parsed.stdout), fmt.parse(blob)[0])

    def test_membership_page_defers_all_rows_with_a_boundary_id(self):
        rows = [
            (URL, 1, "movie", "First", True),
            (URL, 2, "movie", "First", True),
            (URL, 2, "show", "Second", True),
        ]
        cursors = []

        def select(sql, args):
            if sql == job.HEALTH_SQL:
                return [("GREEN",)]
            if sql == job.MEMBERS_SQL:
                cursors.append(args[-2])
                return [row for row in rows if row[1] > args[-2]][:args[-1]]
            if is_changed_head(sql):
                selected = {(url, kind, id) for url, kind, ids in
                            zip(args[:-1:3], args[1:-1:3], args[2:-1:3]) for id in ids}
                return [(*row[:4], "Subverted") for row in rows if (row[0], row[2], row[1]) in selected]
            raise AssertionError(sql)

        with patch.object(job, "PAGE", 2):
            reads = job.Reads(select, sleep=lambda _: None)
            old = {URL: {}}
            first, after = job.read_member_page(reads, [URL], old, "1970-01-01", -1, {}, False)
            second, end = job.read_member_page(reads, [URL], old, "1970-01-01", after, {}, False)
        self.assertEqual(cursors, [-1, 1])
        self.assertIsNone(end)
        self.assertEqual(list(first[URL]), [fmt.MOVIE + 1])
        self.assertEqual({key: value[1:] for key, value in second[URL].items()}, {
            fmt.MOVIE + 2: (1, 1), fmt.SHOW + 2: (1, 1),
        })

    def test_reuses_unchanged_heads_and_openings_and_rereads_only_changed_or_new_rows(self):
        self.run_once()
        self.crate.calls.clear()
        self.crate.updates.clear()
        self.run_once()
        self.assertFalse(any(is_changed_head(sql) or sql == job.DESCRIPTIONS_SQL for sql, _ in self.crate.calls))
        self.crate.calls.clear()
        self.crate.updates = {603}
        self.crate.heads[603] = "Played straight."
        self.crate.heads[17] = "An old backdated write-up."
        self.crate.fingerprint = "new hash"
        result = self.run_once()
        self.assertTrue(result["published"])
        self.assertEqual([args[2] for sql, args in self.crate.calls if is_changed_head(sql)], [[17, 603]])
        self.assertEqual(fmt.parse(self.stored()[1])[2][0]["bent"], 0)

    def test_keeps_two_versions_and_rejects_a_large_shrink_or_damaged_upload(self):
        first, second, third = [self.run_once() for _ in range(3)]
        self.assertNotIn(job.chunk_key(first["version"], 0), self.redis.keys)
        self.assertIn(job.chunk_key(second["version"], 0), self.redis.keys)
        self.assertEqual(third["previous"], second["version"])
        published, _ = self.stored()
        self.redis.corrupt_artifacts = True
        with self.assertRaisesRegex(ValueError, "checksum"):
            self.run_once()
        self.redis.corrupt_artifacts = False
        self.assertEqual(self.stored()[0], published)
        # A damaged upload retries the exact same checkpoint successfully.
        self.run_once()
        published, _ = self.stored()
        del self.crate.heads[1396]
        with self.assertRaisesRegex(job.ShrinkRefused, "titles 2 -> 1"):
            self.run_once()
        self.assertEqual(self.stored()[0], published)
        self.assertTrue(any(":ready:" in key for key in self.redis.keys))
        self.crate.calls.clear()
        with self.assertRaises(job.ShrinkRefused):
            self.run_once()
        result = self.run_once(force=True)
        self.assertTrue(result["published"])
        self.assertEqual(result["titles"], 1)
        self.assertEqual(self.crate.calls, [])

    def test_expired_bucket_and_directory_addition_only_read_those_urls(self):
        bucket = {"ChekhovsGun": 0, "Other": 1, "Removed": 2, "Added": 1}
        self.config["ids"].append("Removed")
        with patch.object(job, "bucket_for", side_effect=bucket.__getitem__):
            with patch.object(job, "STATEMENT_BUDGET", 9):
                self.assertEqual(self.run_once()["buckets_complete"], 3)
            key = job.bucket_key(0)
            self.assertEqual(self.redis.ttls[key], 90 * 86400)
            self.redis.delete(key)
            self.config["ids"] = ["Added", "Other", "ChekhovsGun"]
            self.crate.calls.clear()
            result = self.run_once()
        self.assertTrue(result["published"])
        self.assertEqual([args[1] for sql, args in self.crate.calls if sql == job.MEMBERS_SQL],
                         [[URL], [job.TV_TROPES + "Added"]])
        self.assertEqual([args[:-1:3] for sql, args in self.crate.calls if is_changed_head(sql)], [(URL, URL)])
        page = job.get_checkpoint(self.redis, job.bucket_key(0))["ChekhovsGun"]
        keys, signatures, heads, bends = page["members"]
        self.assertEqual(keys, [MOVIE, SHOW])
        self.assertEqual(len(signatures), 24)  # Two packed 64-bit signatures.
        self.assertEqual((heads, bends), ([1, 0], [1, 0]))

    def test_evicted_pointer_does_not_restart_the_sweep(self):
        bucket = {"ChekhovsGun": 0, "Other": 1}
        with patch.object(job, "bucket_for", side_effect=bucket.__getitem__):
            first = self.run_once()
            self.assertEqual(self.redis.ttls[job.SWEEP_ANCHOR], job.CHECKPOINT_TTL)
            self.crate.updates.clear()
            with patch.object(job, "STATEMENT_BUDGET", 3):
                self.assertEqual(self.run_once()["buckets_complete"], 1)
            self.redis.delete(job.CURRENT_KEY)
            self.crate.calls.clear()
            result = self.run_once()
        self.assertTrue(result["published"])
        self.assertEqual(result["previous"], first["version"])
        self.assertEqual([args[1] for sql, args in self.crate.calls if sql == job.MEMBERS_SQL],
                         [[job.TV_TROPES + "Other"]])

    def test_head_budget_resumes_inside_a_group_even_when_every_row_was_upserted(self):
        self.crate.heads = {id: "Subverted" for id in range(1, 8)}
        self.crate.heads[603] = "Subverted"
        self.crate.updates = set(self.crate.heads)
        self.config["baseline"]["titles"] = 1
        first_ids = []
        with patch.object(job, "PAGE", 2), patch.object(job, "HEAD_BUDGET", 3):
            for _ in range(6):
                self.crate.calls.clear()
                result = self.run_once()
                self.assertLessEqual(result["head_rows"], 3)
                for sql, args in self.crate.calls:
                    if is_changed_head(sql):
                        first_ids.append(args[2][0])
                if result["published"]:
                    break
        self.assertTrue(result["published"])
        self.assertEqual(first_ids, [1, 3, 5, 7])

    def test_entity_table_change_reclassifies_completed_pages_with_only_heads(self):
        self.crate.heads[603] = "&special; at first."
        with patch.object(job, "STATEMENT_BUDGET", 8):
            result = self.run_once()
        self.assertEqual(result["buckets_complete"], 2)
        self.config["entities"] = {"special": "Subverted"}
        self.crate.calls.clear()
        with patch.object(job, "HEAD_BUDGET", 0):
            self.assertFalse(self.run_once()["published"])
        self.crate.calls.clear()
        self.assertTrue(self.run_once()["published"])
        self.assertEqual([sql for sql, _ in self.crate.calls if "FROM trope" in sql],
                         [job.HEAD_PAGE_SQL, job.HEAD_PAGE_SQL])
        self.assertEqual(fmt.parse(self.stored()[1])[2][0]["bent"], 100)

    def test_new_entity_table_after_publication_resumes_head_only_pages(self):
        self.crate.heads.update({id: None for id in range(1, 6)})
        self.crate.heads[603] = "&special; at first."
        self.run_once()
        self.config["entities"] = {"special": "Subverted"}
        cursors = []
        with patch.object(job, "PAGE", 2), patch.object(job, "HEAD_BUDGET", 3):
            for _ in range(6):
                self.crate.calls.clear()
                result = self.run_once()
                self.assertLessEqual(result["head_rows"], 3)
                for sql, args in self.crate.calls:
                    if "FROM trope" in sql:
                        self.assertEqual(sql, job.HEAD_PAGE_SQL)
                        if URL in args[0]:
                            cursors.append(args[1])
                if result["published"]:
                    break
        self.assertTrue(result["published"])
        self.assertEqual(cursors, [-1, 2, 4, 603])
        self.assertEqual(fmt.parse(self.stored()[1])[2][0]["bent"], 100)

    def test_wire_session_sets_server_timeout_before_queries(self):
        calls = []
        cursor = SimpleNamespace(execute=lambda *args: calls.append(args), fetchall=lambda: [("GREEN",)])
        connection = SimpleNamespace(cursor=lambda: cursor, close=lambda: calls.append(("closed",)))
        connect_args = []
        def connect(**kwargs):
            connect_args.append(kwargs)
            return connection
        variables = {
            "u/Alp/CRATE_HOSTS": "http://crate.local:4200,another.local",
            "u/Alp/CRATE_USER": "test",
            "u/Alp/CRATE_PASS": "fixture",
        }
        module_stubs = {
            "psycopg2": SimpleNamespace(connect=connect),
            "wmill": SimpleNamespace(get_variable=variables.__getitem__),
            "f.db.redis": SimpleNamespace(RedisConnector=lambda **kwargs: SimpleNamespace(
                get_redis=lambda: SimpleNamespace(close=lambda: None))),
            "f.dna.models": SimpleNamespace(CoreScores=SimpleNamespace(model_fields={"tension": None})),
        }
        def read_only_health(redis, reads, config, scores, now, *, force):
            reads.health()
            return {"force": force}
        with patch.dict(sys.modules, module_stubs), patch.object(job, "load_inputs", return_value=self.config), \
                patch.object(job, "run", side_effect=read_only_health), patch.object(job.time, "sleep"):
            self.assertEqual(job.main(force=True), {"force": True})
        self.assertTrue(connection.autocommit)
        self.assertEqual((connect_args[0]["host"], connect_args[0]["port"]), ("crate.local", 5432))
        self.assertEqual(calls, [
            ("SET statement_timeout = '4000ms'",), (job.HEALTH_SQL, ()), ("closed",),
        ])

    def test_windmill_locks_match_neighbor_formats(self):
        scripts = ROOT / "goodwatch-flows/windmill/f/sync/copy"
        snapshot = (scripts / "title_snapshot.script.lock").read_text().splitlines()
        job_lock = (scripts / "trope_index.script.lock").read_text().splitlines()
        self.assertEqual(job_lock[:2], snapshot[:2])
        self.assertEqual(job_lock[2:], sorted(job_lock[2:], key=lambda pin: pin.split("==")[0]))
        self.assertTrue(all(pin.count("==") == 1 for pin in job_lock[2:]))
        self.assertIn("psycopg2-binary==2.9.11", job_lock)
        self.assertEqual((scripts / "trope_index_format.script.lock").read_bytes(),
                         (scripts / "sync_state.script.lock").read_bytes())
        metadata = (scripts / "trope_index.script.yaml").read_text()
        self.assertIn("lock: '!inline f/sync/copy/trope_index.script.lock'", metadata)
        self.assertIn("    force:\n      type: boolean", metadata)

    def test_exported_page_manifest_hash_matches_python(self):
        manifest = job.load_inputs(job.PAGES)
        self.assertEqual(manifest["directory"], job.directory_hash(manifest["ids"]))

    def test_missing_title_page_rereads_its_original_range(self):
        counts = Counter()
        source = [1, 2, 3, 4, 5]
        ranges = []

        def select(sql, args):
            if sql == job.HEALTH_SQL:
                return [("GREEN",)]
            if "FROM show" in sql:
                return []
            lower, *bound, limit = args
            ranges.append((lower, bound))
            return [(id, str(id), 2020, "/p", NOW, 5000, 7)
                    for id in source if lower < id and (not bound or id <= bound[0])][:limit]

        with patch.object(job, "TITLE_PAGE", 2):
            for missing in ("-1", "ranges"):
                reads = job.Reads(select, sleep=lambda _: None)
                job.build_facts(self.redis, reads, "test", ["tension"], counts, NOW.date())
                self.redis.delete(f"{job.CHECKPOINT}:facts:test:movie:{missing}")
                source = [1, 3, 4, 5]
                ranges.clear()
                facts = job.build_facts(self.redis, reads, "test", ["tension"], counts, NOW.date())
                self.assertEqual(list(facts), [fmt.MOVIE + id for id in source])
                self.assertEqual(ranges, [(-1, [2])] if missing == "-1" else [])

    def test_title_query_selects_typed_scores_in_model_order(self):
        calls = []
        def select(sql, args):
            if sql == job.HEALTH_SQL:
                return [("GREEN",)]
            calls.append((sql, args))
            return []
        reads = job.Reads(select, sleep=lambda _: None)
        source = (ROOT / "goodwatch-flows/windmill/f/dna/models.py").read_text()
        core = next(node for node in ast.parse(source).body
                    if isinstance(node, ast.ClassDef) and node.name == "CoreScores")
        # CoreScores is built from a sequence of typed declarations.
        scores = [node.target.id for node in core.body if isinstance(node, ast.AnnAssign)]
        self.assertEqual(len(scores), 74)
        job.title_rows(reads, "movie", scores, after=-1)
        job.title_rows(reads, "show", scores, ids=[1396])
        self.assertEqual(job.title_rows(reads, "show", scores, ids=[]), [])
        columns = ", ".join(f"fingerprint_scores['{score}']" for score in scores)
        self.assertEqual([args for _, args in calls], [(-1, 400), ([1396], 400)])
        self.assertTrue(all(columns in sql and "LIMIT %s" in sql for sql, _ in calls))

    def test_published_openings_carry_their_links(self):
        self.assertTrue(self.run_once()["published"])
        trope = fmt.parse(self.stored()[1])[2][0]
        self.assertEqual(trope["links"], [[2, 13, "other"]])
        self.assertEqual(trope["opening"][2:13], "description")

    def test_openings_checkpointed_without_links_get_them_from_the_documents_alone(self):
        bucket = {"ChekhovsGun": 0, "Other": 1}
        with patch.object(job, "bucket_for", side_effect=bucket.__getitem__):
            self.run_once()
            key = job.bucket_key(0)
            pages = job.get_checkpoint(self.redis, key)
            pages["ChekhovsGun"]["opening"] = pages["ChekhovsGun"]["opening"][:2]
            job.save_checkpoint(self.redis, key, pages)
            self.redis.delete(job.CURRENT_KEY)
            self.redis.delete(job.SWEEP_ANCHOR)
            # The sweep is the same one: a bucket of an earlier run, read again only for its document.
            self.crate.calls.clear()
            self.crate.updates.clear()
            reads = job.Reads(self.crate.select, sleep=lambda _: None)
            job.relink(self.redis, reads, 0, ["ChekhovsGun"])
        self.assertEqual([sql for sql, _ in self.crate.calls if sql != job.HEALTH_SQL], [job.DOCS_SQL])
        self.assertEqual(job.get_checkpoint(self.redis, key)["ChekhovsGun"]["opening"][2], [[2, 13, "other"]])
        self.crate.calls.clear()
        job.relink(self.redis, job.Reads(self.crate.select, sleep=lambda _: None), 0, ["ChekhovsGun"])
        self.assertEqual(self.crate.calls, [])

    def test_long_boilerplate_omits_opening_and_still_publishes(self):
        self.crate.opening = "This page " * 4000
        self.assertTrue(self.run_once()["published"])
        self.assertNotIn("opening", fmt.parse(self.stored()[1])[2][0])

    def test_normal_wall_times_do_not_trigger_backoff(self):
        now = 0.0
        pauses = []
        def select(sql, args):
            nonlocal now
            now += 0.53
            return [("GREEN",)] if sql == job.HEALTH_SQL else []

        def sleep(seconds):
            nonlocal now
            pauses.append(seconds)
            now += seconds

        reads = job.Reads(select, sleep=sleep, clock=lambda: now)
        for _ in range(10):
            reads.read(job.MEMBERS_SQL)
        self.assertEqual(reads.slow_total, 0)
        self.assertEqual(pauses, [job.PAUSE] * 10)

    def test_unhealthy_cluster_and_overlapping_run_preserve_the_pointer(self):
        prior = self.run_once()
        self.redis.set(job.LOCK_KEY, "someone else")
        self.assertIn("lock", self.run_once()["reason"])
        self.assertEqual(self.redis.get(job.LOCK_KEY), b"someone else")
        self.redis.delete(job.LOCK_KEY)
        self.crate.health = "YELLOW"
        self.crate.calls.clear()
        with self.assertRaisesRegex(RuntimeError, "not GREEN"):
            self.run_once()
        self.assertEqual(self.crate.calls, [(job.HEALTH_SQL, ())])
        self.assertEqual(self.stored()[0]["version"], prior["version"])

    def test_backoff_stops_after_three_slow_statements_without_retries(self):
        now = 0.0
        pauses = []

        def select(sql, args):
            nonlocal now
            now += 1.6
            return [("GREEN",)] if sql == job.HEALTH_SQL else []

        def sleep(seconds):
            nonlocal now
            pauses.append(seconds)
            now += seconds

        reads = job.Reads(select, sleep=sleep, clock=lambda: now)
        with self.assertRaisesRegex(RuntimeError, "three consecutive slow"):
            job.run(self.redis, reads, self.config, ["tension"], NOW)
        self.assertEqual(pauses, [2, 4])
        self.assertIsNone(self.redis.get(job.CURRENT_KEY))


if __name__ == "__main__":
    unittest.main()
