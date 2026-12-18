import sqlite3
import unittest
from contextlib import closing
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from test_sitemap_blog import create_sitemaps
from unittest.mock import Mock, patch
import sitemap_profiles
from sitemap_profiles import MIN_SCORES, PUBLIC_SINCE_MS, select_profiles, valid_handle

DAY = 1792713600000  # 2026-10-21 UTC, as Crate returns timestamps
NEW = PUBLIC_SINCE_MS  # a profile created with the release or later
OLD = DAY  # a profile that went public with the release


class OffTest(unittest.TestCase):
    def test_no_profile_is_listed_while_the_indexable_set_is_small(self):
        cursor = Mock()
        self.assertEqual(select_profiles(cursor), [])
        cursor.execute.assert_not_called()
        with TemporaryDirectory() as directory, patch.object(create_sitemaps, "SITEMAP_DIR", directory):
            result = create_sitemaps.write_profile_sitemap([("https://goodwatch.app/u/amy", date.today())])
            self.assertEqual(result["total_url_count"], 0)
            self.assertFalse((Path(directory) / "sitemap_profiles.xml").exists())


# The selection stays for when profiles return to the sitemap.
@patch.object(sitemap_profiles, "PROFILES_IN_SITEMAP", True)
@patch.object(create_sitemaps, "PROFILES_IN_SITEMAP", True)
class ProfilesTest(unittest.TestCase):
    def test_only_live_profiles_with_twenty_scored_titles_enter_the_index(self):
        # Exercise the actual selection SQL including the threshold. Only the settings query uses Crate's ANY.
        with closing(sqlite3.connect(":memory:")) as db:
            db.executescript("""
                ATTACH DATABASE ':memory:' AS doc;
                CREATE TABLE doc.user_profile (user_id, handle, created_at, deleted_at);
                CREATE TABLE doc.user_score (user_id, score, updated_at);
            """)
            for name in ("amy", "few", "removed", "nohandle"):
                db.execute("INSERT INTO doc.user_profile VALUES (?, ?, ?, ?)",
                           (name, None if name == "nohandle" else name, NEW, DAY if name == "removed" else None))
                db.executemany("INSERT INTO doc.user_score VALUES (?, ?, ?)",
                               [(name, 8, DAY)] * (19 if name == "few" else 20) + [(name, 0, DAY), (name, None, DAY)])

            class Cursor:
                def execute(self, sql, args):
                    # Production's Windmill and webapp users are denied every doc.auth_* table.
                    assert "auth_" not in sql, sql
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
            [("u1", "zed", 40, DAY, NEW), ("u2", "amy", 30, DAY, NEW)],
            [],
        )
        self.assertEqual(select_profiles(cursor), [
            ("https://goodwatch.app/u/amy", date.fromtimestamp(DAY / 1000)),
            ("https://goodwatch.app/u/zed", date.fromtimestamp(DAY / 1000)),
        ])
        self.assertEqual(cursor.execute.call_args_list[0].args[1], [MIN_SCORES])
        self.assertIn("deleted_at IS NULL", cursor.execute.call_args_list[0].args[0])
        self.assertEqual(sorted(cursor.execute.call_args_list[1].args[1][0]), ["u1", "u2"])

    def test_scores_are_always_public_so_visibility_is_not_read(self):
        # Q97: a Scores audience saved before scores became always visible no longer keeps a profile out.
        cursor = self.cursor([("u1", "amy", 30, DAY, NEW)], [])
        self.assertEqual(select_profiles(cursor), [("https://goodwatch.app/u/amy", date.fromtimestamp(DAY / 1000))])
        self.assertNotIn("profile_visibility", cursor.execute.call_args_list[1].args[0])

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

    def test_bad_handles_are_skipped(self):
        self.assertTrue(valid_handle("alp_82"))
        for handle in (None, "ab", "1abc", "Alp", "a" * 31, "a-b"):
            self.assertFalse(valid_handle(handle), handle)


if __name__ == "__main__":
    unittest.main()
