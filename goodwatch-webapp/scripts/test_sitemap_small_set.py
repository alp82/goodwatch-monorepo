"""The sitemap lists only the small indexable set: no person, profile or "New on your services" file."""
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from test_sitemap_blog import create_sitemaps


class SmallSetTest(unittest.TestCase):
    def test_the_index_lists_static_browse_and_the_title_files_only(self):
        with TemporaryDirectory() as directory, patch.object(create_sitemaps, "SITEMAP_DIR", directory), \
                patch.object(create_sitemaps, "PREVIOUS_SITEMAPS", create_sitemaps.SitemapHistory(directory)):
            for name in ("sitemap_people.xml", "sitemap_new.xml"):
                (Path(directory) / name).write_text("stale")
            day = date(2026, 12, 18)
            people = create_sitemaps.create_person_sitemap(None, {"movie": [1], "show": []})
            new = create_sitemaps.create_new_sitemap(lambda url: self.fail("no pages index read"))
            kept = create_sitemaps.write_new_sitemap([("https://goodwatch.app/new/us", day)])
            self.assertEqual((people["total_url_count"], new["total_url_count"], kept["total_url_count"]), (0, 0, 0))
            create_sitemaps.create_master_sitemap_index({
                "movie": day, "show": day, "static": day, "people": day, "profiles": day, "new": day})
            index = (Path(directory) / "sitemap.xml").read_text()
            self.assertEqual(index.count("<sitemap>"), 4)
            for name in ("sitemap_static.xml", "sitemap_browse.xml", "sitemap_movie_detail_0.xml",
                         "sitemap_show_detail_0.xml"):
                self.assertIn(f"/sitemaps/{name}</loc>", index)
            self.assertFalse((Path(directory) / "sitemap_new.xml").exists())

    def test_streaming_changes_is_a_landing_page(self):
        self.assertIn("/streaming-changes", create_sitemaps.STATIC_ROUTES)


if __name__ == "__main__":
    unittest.main()
