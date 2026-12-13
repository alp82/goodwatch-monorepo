import sqlite3
import unittest
from contextlib import closing
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from test_sitemap_blog import create_sitemaps
from unittest.mock import Mock, patch
from sitemap_profiles import MIN_SCORES, PUBLIC_SINCE_MS, scores_public, select_profiles, valid_handle

DAY = 1792713600000  # 2026-10-21 UTC, as Crate returns timestamps
NEW = PUBLIC_SINCE_MS  # a profile created with the release or later
OLD = DAY  # a profile that went public with the release


class ProfilesTest(unittest.TestCase):
    def test_only_live_profiles_with_twenty_scored_titles_enter_the_index(self):
        # Exercise the actual selection SQL including the threshold. Only the settings query uses Crate's ANY.
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript("""
                ATTACH DATABASE ':memory:' AS doc;
                CREATE TABLE doc.auth_user (id, deleted);
                CREATE TABLE doc.user_profile (user_id, handle, created_at, deleted_at);
                CREATE TABLE doc.user_score (user_id, score, updated_at);
            """)
            for name in ("amy", "few", "closed", "removed", "missing", "nohandle"):
                if name != "missing":
                    db.execute("INSERT INTO doc.auth_user VALUES (?, ?)", (name, name == "closed"))
                db.execute("INSERT INTO doc.user_profile VALUES (?, ?, ?, ?)",
                           (name, None if name == "nohandle" else name, NEW, DAY if name == "removed" else None))
                db.executemany("INSERT INTO doc.user_score VALUES (?, ?, ?)",
                               [(name, 8, DAY)] * (19 if name == "few" else 20) + [(name, 0, DAY), (name, None, DAY)])

            class Cursor:
                def execute(self, sql, args):
                    self.rows = [] if "user_setting" in sql else db.execute(sql, args).fetchall()

                def fetchall(self):
                    return self.rows

            self.assertEqual(select_profiles(Cursor()), [
                ("https://goodwatch.app/u/amy", date.fromtimestamp(DAY / 1000)),
            ])

    def test_index_includes_only_profiles_that_survive_the_live_check(self):
        with TemporaryDirectory() as directory, patch.object(create_sitemaps, "SITEMAP_DIR", directory), \
                patch.object(create_sitemaps, "PREVIOUS_SITEMAPS", create_sitemaps.SitemapHistory(directory)):
            path = Path(directory) / "sitemap_profiles.xml"
            lastmods = dict.fromkeys(["movie", "show", "static", "people"], date.today())
            url = "https://goodwatch.app/u/example"
            for skip in (set(), {url}):
                result = create_sitemaps.write_profile_sitemap([(url, date.today())], skip)
                create_sitemaps.create_master_sitemap_index({**lastmods, "profiles": result["lastmod"]})
                index = (Path(directory) / "sitemap.xml").read_text()
                self.assertEqual(path.exists(), not skip)
                self.assertEqual("sitemap_profiles.xml" in index, not skip)
                if not skip:
                    self.assertIn(f"<loc>{url}</loc>", path.read_text())

    def cursor(self, members, settings):
        cursor = Mock()
        cursor.fetchall.side_effect = [members, settings]
        return cursor

    def test_public_profiles_listed_by_handle(self):
        cursor = self.cursor(
            [("u1", "zed", 40, DAY, NEW), ("u2", "amy", 30, DAY, NEW), ("u3", "hidden", 50, DAY, NEW)],
            [("u3", "profile_visibility", '{"scores": "me"}'), ("u2", "profile_visibility", '{"wishlist": "me"}')],
        )
        self.assertEqual(select_profiles(cursor), [
            ("https://goodwatch.app/u/amy", date.fromtimestamp(DAY / 1000)),
            ("https://goodwatch.app/u/zed", date.fromtimestamp(DAY / 1000)),
        ])
        self.assertEqual(cursor.execute.call_args_list[0].args[1], [MIN_SCORES])
        self.assertIn("deleted_at IS NULL", cursor.execute.call_args_list[0].args[0])
        self.assertEqual(sorted(cursor.execute.call_args_list[1].args[1][0]), ["u1", "u2", "u3"])

    def test_members_only_scores_are_left_out(self):
        cursor = self.cursor([("u1", "amy", 30, DAY, NEW)], [("u1", "profile_visibility", '{"scores": "members"}')])
        self.assertEqual(select_profiles(cursor), [])

    def test_profiles_from_before_the_release_wait_for_confirmation(self):
        cursor = self.cursor(
            [("u1", "amy", 30, DAY, OLD), ("u2", "bob", 30, DAY, OLD), ("u3", "cat", 30, DAY, None)],
            [("u2", "profile_public_notice_seen", "yes"), ("u3", "profile_public_notice_seen", "no")],
        )
        self.assertEqual(select_profiles(cursor), [("https://goodwatch.app/u/bob", date.fromtimestamp(DAY / 1000))])

    def test_no_member_means_no_settings_read(self):
        cursor = self.cursor([], [])
        self.assertEqual(select_profiles(cursor), [])
        self.assertEqual(cursor.execute.call_count, 1)

    def test_visibility_defaults_to_public(self):
        for raw in (None, "{}", '{"scores": "everyone"}'):
            self.assertTrue(scores_public(raw), raw)

    def test_invalid_visibility_is_not_indexed(self):
        for raw in ("", "not json", "[]", '{"scores": "nonsense"}'):
            self.assertFalse(scores_public(raw), raw)

    def test_bad_handles_are_skipped(self):
        self.assertTrue(valid_handle("alp_82"))
        for handle in (None, "ab", "1abc", "Alp", "a" * 31, "a-b"):
            self.assertFalse(valid_handle(handle), handle)


if __name__ == "__main__":
    unittest.main()
