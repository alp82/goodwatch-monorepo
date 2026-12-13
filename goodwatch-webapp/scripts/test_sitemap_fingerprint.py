"""Run with: python3 -m unittest test_sitemap_fingerprint (in this directory). No database, no network."""
import copy
import json
import os
import re
import tempfile
import unittest
from datetime import date

from sitemap_fingerprint import (FIELDS_VERSION, ROUTES_DIR, STATIC_ROUTE_FILES, advance, loader_data,
                                 page_fingerprint, read_state, static_fingerprint, write_state)

MOVIE = "https://goodwatch.app/movie/603-the-matrix"
PERSON = "https://goodwatch.app/person/287-brad-pitt"
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))

TITLE = {
    "media": {
        "details": {"title": "The Matrix", "synopsis": "A hacker learns the truth.", "genres": ["Action"],
                    "release_year": 1999, "imdb_user_score_original": 8.71,
                    "goodwatch_overall_score_normalized_percent": 86.4, "popularity": 51.2,
                    "letterboxd_user_score_rating_count": 1200000},
        "fingerprint": {"scores": {"psychological": 8}, "essenceTags": ["mind-bending"]},
        "cast": [{"id": 6384, "name": "Keanu Reeves", "characters": ["Neo"], "profile_path": "/a.jpg"}],
        "crew": {"directors": [{"id": 9340, "name": "Lana Wachowski", "credit_id": "x"}]},
        "streaming_availabilities": [{"streaming_service_id": 10, "streaming_type": "rent", "quality": "HD",
                                      "price_dollar": 3.99, "stream_url": "https://click.example/a?cx=1"}],
        "streaming_countries": {"counts": {"US": [1, 2, 3]}},
        "videos": {"trailers": [{"key": "abc", "name": "Trailer"}]},
    },
    "relatedMap": {"titles": [1, 2]},
    "similar": [5, 6],
}


def page(route: str, data: dict) -> str:
    context = {"state": {"loaderData": {"root": {"user": None}, route: data}}}
    return f"<html><head></head><body><script>window.__remixContext = {json.dumps(context)};</script></body></html>"


def title_page(data: dict) -> str:
    return page("routes/movie.$movieKey", data)


def changed(path: str, value) -> dict:
    data = copy.deepcopy(TITLE)
    target = data
    *parents, last = path.split(".")
    for key in parents:
        target = target[key]
    target[last] = value
    return data


class FingerprintTest(unittest.TestCase):
    def test_reads_the_loader_data_of_the_page(self):
        self.assertEqual(loader_data(title_page(TITLE))["routes/movie.$movieKey"]["similar"], [5, 6])
        self.assertIsNone(loader_data("<html>no data</html>"))
        self.assertIsNone(page_fingerprint(MOVIE, "<html>no data</html>"))

    def test_a_visible_change_changes_the_fingerprint(self):
        before = page_fingerprint(MOVIE, title_page(TITLE))
        for path, value in (("media.details.synopsis", "Another text."), ("media.details.genres", ["Drama"]),
                            ("media.details.imdb_user_score_original", 8.6),
                            ("media.fingerprint", {"scores": {"psychological": 9}}),
                            ("media.cast", []), ("media.videos", {"trailers": [{"key": "new", "name": "Trailer 2"}]}),
                            ("media.streaming_availabilities", []),
                            ("media.streaming_countries", {"counts": {"US": [1, 2, 3], "DE": [1, 0, 0]}})):
            with self.subTest(path=path):
                self.assertNotEqual(page_fingerprint(MOVIE, title_page(changed(path, value))), before)

    def test_refresh_clocks_popularity_and_other_titles_leave_it(self):
        before = page_fingerprint(MOVIE, title_page(TITLE))
        for path, value in (("media.details.popularity", 99.0),
                            ("media.details.letterboxd_user_score_rating_count", 1200500),
                            ("media.details.tmdb_details_updated_at", 1796000000000),
                            ("media.details.dna_updated_at", 1796000000000),
                            # The page shows 8.7 either way.
                            ("media.details.imdb_user_score_original", 8.69),
                            ("media.details.goodwatch_overall_score_normalized_percent", 86.2),
                            ("relatedMap", {"titles": [3]}), ("similar", [7]),
                            # Another country's offer count, and a price.
                            ("media.streaming_countries", {"counts": {"US": [1, 2, 4]}})):
            with self.subTest(path=path):
                self.assertEqual(page_fingerprint(MOVIE, title_page(changed(path, value))), before)
        offers = changed("media.streaming_availabilities", [dict(TITLE["media"]["streaming_availabilities"][0],
                                                                 stream_url="https://click.example/a?cx=2")])
        self.assertEqual(page_fingerprint(MOVIE, title_page(offers)), before)

    def test_image_transport_preserves_stored_hash_but_new_artwork_changes_it(self):
        path = "/123456789012345678901234567.jpg"
        base = "https://image.tmdb.org/t/p/"
        for field, size in (("poster_path", "w185"), ("backdrop_path", "w780")):
            def fingerprint(value):
                return page_fingerprint(MOVIE, title_page(changed("media.details." + field, value)))

            stored = fingerprint({"tmdbDocumentImage": base + size + path})
            self.assertIsNotNone(stored)
            self.assertEqual(stored, fingerprint(path))
            self.assertEqual(stored, fingerprint({"tmdbDocumentImage": base + "original" + path}))
            self.assertNotEqual(stored, fingerprint(path.replace("1", "2")))
            self.assertNotEqual(stored, fingerprint(None))

    def test_person_pages_ignore_popularity_order(self):
        person = {"profile": {"name": "Brad Pitt", "signature": {"lift": 1.2}},
                  "groups": [{"key": "2020", "label": "2020s", "total": 2, "items": [
                      {"key": "movie:1", "title": "A", "release_year": 2020, "popularity": 5},
                      {"key": "movie:2", "title": "B", "release_year": 2021, "popularity": 9}]}],
                  "knownFor": [{"tmdb_id": 1}]}
        route = "routes/person.$personKey"
        before = page_fingerprint(PERSON, page(route, person))
        moved = copy.deepcopy(person)
        moved["groups"][0]["items"].reverse()
        moved["groups"][0]["items"][0]["popularity"] = 50
        moved["knownFor"] = [{"tmdb_id": 2}]
        moved["profile"]["signature"] = {"lift": 1.3}
        self.assertEqual(page_fingerprint(PERSON, page(route, moved)), before)
        moved["groups"][0]["items"][0]["title"] = "A (renamed)"
        self.assertNotEqual(page_fingerprint(PERSON, page(route, moved)), before)

    def test_a_group_that_shows_a_pick_counts_only_its_size(self):
        route = "routes/person.$personKey"
        items = [{"key": f"movie:{i}", "title": str(i), "release_year": 2020} for i in range(12)]
        person = {"profile": {"name": "Emily Blunt"}, "groups": [{"key": "2010", "label": "2010s", "total": 22,
                                                                   "items": items}]}
        before = page_fingerprint(PERSON, page(route, person))
        swapped = copy.deepcopy(person)
        # Popularity swaps the twelfth title for the thirteenth.
        swapped["groups"][0]["items"][-1] = {"key": "movie:99", "title": "99", "release_year": 2019}
        self.assertEqual(page_fingerprint(PERSON, page(route, swapped)), before)
        swapped["groups"][0]["total"] = 23
        self.assertNotEqual(page_fingerprint(PERSON, page(route, swapped)), before)

    def test_a_page_in_an_unexpected_shape_has_no_fingerprint(self):
        self.assertIsNone(page_fingerprint(MOVIE, title_page({"media": {"details": "not a dict"}})))
        self.assertIsNone(page_fingerprint(PERSON, page("routes/person.$personKey", {"groups": [{"items": [
            {"key": None}, {"key": 3}]}], "characters": 5})))

    def test_other_pages_have_no_page_fingerprint(self):
        self.assertIsNone(page_fingerprint("https://goodwatch.app/hot", title_page(TITLE)))


class AdvanceTest(unittest.TestCase):
    DAY1, DAY2 = date(2026, 12, 5), date(2026, 12, 12)

    def test_unchanged_content_keeps_the_date(self):
        state, dates = advance({}, {MOVIE: "h1"}, self.DAY1)
        state, dates = advance(state, {MOVIE: "h1"}, self.DAY2)
        self.assertEqual(dates[MOVIE], self.DAY1)
        self.assertEqual(state["urls"][MOVIE], {"hash": "h1", "date": "2026-12-05"})

    def test_a_visible_change_advances_the_date(self):
        state, _ = advance({}, {MOVIE: "h1"}, self.DAY1)
        state, dates = advance(state, {MOVIE: "h2"}, self.DAY2)
        self.assertEqual(dates[MOVIE], self.DAY2)
        self.assertEqual(state["urls"][MOVIE]["hash"], "h2")

    def test_missing_state_falls_back_to_the_first_date_rule(self):
        _, dates = advance({}, {MOVIE: "h1", PERSON: "h2"}, self.DAY1,
                           lambda url: date(2026, 11, 18) if url == PERSON else None)
        self.assertEqual(dates, {MOVIE: self.DAY1, PERSON: date(2026, 11, 18)})

    def test_a_page_without_a_fingerprint_keeps_its_entry_or_gets_the_day(self):
        state, _ = advance({}, {MOVIE: "h1"}, self.DAY1)
        state, dates = advance(state, {MOVIE: None, PERSON: None}, self.DAY2)
        self.assertEqual(dates, {MOVIE: self.DAY1, PERSON: self.DAY2})
        self.assertEqual(state["urls"][PERSON], {"hash": None, "date": "2026-12-12"})
        # Its first fingerprint later is a change: the day it was read.
        _, dates = advance(state, {PERSON: "h2"}, date(2026, 12, 19))
        self.assertEqual(dates[PERSON], date(2026, 12, 19))

    def test_new_field_lists_keep_every_date(self):
        old = {"version": FIELDS_VERSION - 1, "urls": {MOVIE: {"hash": "old", "date": "2026-12-05"}}}
        state, dates = advance(old, {MOVIE: "new"}, self.DAY2)
        self.assertEqual(dates[MOVIE], self.DAY1)
        self.assertEqual(state, {"version": FIELDS_VERSION, "urls": {MOVIE: {"hash": "new", "date": "2026-12-05"}}})

    def test_unlisted_urls_leave_the_state(self):
        state, _ = advance({}, {MOVIE: "h1", PERSON: "h2"}, self.DAY1)
        state, _ = advance(state, {MOVIE: "h1"}, self.DAY2)
        self.assertEqual(list(state["urls"]), [MOVIE])

    def test_state_round_trips_and_a_missing_file_is_empty(self):
        with tempfile.TemporaryDirectory() as directory:
            path = os.path.join(directory, "state.json")
            self.assertEqual(read_state(path)["urls"], {})
            state, _ = advance({}, {MOVIE: "h1"}, self.DAY1)
            write_state(path, state)
            self.assertEqual(read_state(path), state)


class StaticRoutesTest(unittest.TestCase):
    def test_every_landing_page_has_a_route_file_that_exists(self):
        with open(os.path.join(os.path.dirname(__file__), "create_sitemaps.py"), encoding="utf-8") as file:
            routes = re.search(r"STATIC_ROUTES = \[(.*?)\]", file.read(), re.S).group(1)
        self.assertEqual(set(re.findall(r'"([^"]+)"', routes)), set(STATIC_ROUTE_FILES))
        for name in set(STATIC_ROUTE_FILES.values()):
            self.assertTrue(os.path.exists(os.path.join(REPO, ROUTES_DIR, name)), name)

    def test_a_source_change_changes_the_fingerprint(self):
        self.assertNotEqual(static_fingerprint("/hot", lambda path: "blob1"),
                            static_fingerprint("/hot", lambda path: "blob2"))
        self.assertIsNone(static_fingerprint("/hot", lambda path: None))


if __name__ == "__main__":
    unittest.main()
