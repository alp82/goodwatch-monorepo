"""The sitemap lists only the small indexable set: the landing pages and Browse. No title, person, profile or "New on
your services" file (owner decisions Q154 and Q158)."""
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from test_sitemap_blog import create_sitemaps


class SmallSetTest(unittest.TestCase):
    def test_the_index_lists_static_and_browse_only(self):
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
            self.assertEqual(index.count("<sitemap>"), 2)
            for name in ("sitemap_static.xml", "sitemap_browse.xml"):
                self.assertIn(f"/sitemaps/{name}</loc>", index)
            self.assertFalse((Path(directory) / "sitemap_new.xml").exists())

    def test_the_sixteen_showcase_pages_are_the_landing_pages(self):
        self.assertEqual(create_sitemaps.STATIC_ROUTES, [
            "/", "/discover", "/map", "/hot", "/stats", "/streaming-changes", "/awards", "/movies/top", "/shows/top",
            "/movies", "/shows", "/how-it-works", "/use-with-ai", "/yepwatch", "/community", "/about"])


if __name__ == "__main__":
    unittest.main()
