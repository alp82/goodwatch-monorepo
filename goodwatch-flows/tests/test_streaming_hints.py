"""Streaming hints from TVmaze (f/sync/streaming_hints), without network or database."""
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).parents[1] / "windmill"))

from f.sync import streaming_hints as sh  # noqa: E402
from f.sync.models.crate_models import StreamingHint  # noqa: E402
from f.sync.models.crate_schemas import SCHEMAS  # noqa: E402

NOW = datetime(2026, 12, 25, 5, 0, tzinfo=timezone.utc)
HBO, HBO_MAX, CRAVE, HBO_CHANNEL, NETFLIX = 49, 1899, 230, 1825, 8
POTTER = 224377

SERVICES = [
    {"tmdb_id": HBO_MAX, "name": "HBO Max"}, {"tmdb_id": 384, "name": "HBO Max"},
    {"tmdb_id": HBO_CHANNEL, "name": "HBO Max Amazon Channel"}, {"tmdb_id": CRAVE, "name": "Crave"},
    {"tmdb_id": NETFLIX, "name": "Netflix"}, {"tmdb_id": 1796, "name": "Netflix Standard with Ads"},
    {"tmdb_id": 9, "name": "Amazon Prime Video"}, {"tmdb_id": 531, "name": "Paramount Plus"},
    {"tmdb_id": 2303, "name": "Paramount Plus Premium"}, {"tmdb_id": 79, "name": "NBC"},
]


def tvmaze_show(name="HBO Max", country=None, imdb="tt13918446", tvdb=433637, premiered="2026-12-25", kind="webChannel"):
    channel = {"id": 1, "name": name, "country": {"code": country} if country else None}
    return {
        "id": 68803, "url": "https://www.tvmaze.com/shows/68803/harry-potter", "premiered": premiered,
        "webChannel": None, "network": None, "externals": {"imdb": imdb, "thetvdb": tvdb}, kind: channel,
    }


class Response:
    def __init__(self, payload, status=200):
        self.payload, self.status_code = payload, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def json(self):
        return self.payload


class Http:
    """Answers lookups by (parameter, value); a list is a sequence of answers."""

    def __init__(self, routes):
        self.routes, self.calls = routes, []

    def get(self, url, params, headers, timeout):
        self.calls.append((url, dict(params), headers))
        answer = self.routes.get(next(iter(params.items())), Response(None, 404))
        if isinstance(answer, list):
            answer = answer.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


class Crate:
    def __init__(self, shows, network_shows=(), offers=(), stored=()):
        self.shows, self.network_shows, self.offers = list(shows), list(network_shows), list(offers)
        self.stored, self.upserts, self.statements = set(stored), [], []

    def select(self, sql, params=None):
        self.statements.append(sql)
        if sql == sh.SELECT_SHOWS:
            self.window = params
            return self.shows
        if sql == sh.SELECT_SERVICES:
            return SERVICES
        if sql == sh.SELECT_NETWORK_SHOWS:
            return self.network_shows
        if sql == sh.SELECT_CARRIED:
            types, services, shows = params
            return [
                {"media_tmdb_id": show, "streaming_service_id": service, "country_code": country,
                 "streaming_type": kind[0] if kind else "flatrate"}
                for show, service, country, *kind in self.offers if service in services and show in shows
            ]
        if sql == sh.SELECT_STORED:
            return [{"media_tmdb_id": show} for show in sorted(self.stored)]
        raise AssertionError(sql)

    def upsert_many(self, table, records, conflict_columns, **options):
        assert table == "streaming_hint" and options == {"replace_nulls": True}
        self.upserts += records
        self.stored |= {record.media_tmdb_id for record in records}

    def run_many(self, sql, params, missing_ok=False):
        assert sql == sh.DELETE_HINT
        self.stored -= {show for show, _ in params}


def show(tmdb_id=POTTER, imdb="tt13918446", tvdb=433637, networks=(HBO,), premiere=(2026, 12, 25)):
    return {"first_air_date": sh.millis(datetime(*premiere, tzinfo=timezone.utc)),
            "tmdb_id": tmdb_id, "imdb_id": imdb, "tvdb_id": tvdb, "network_ids": list(networks)}


# The Last of Us (1) and House of the Dragon (2), as our offers have HBO's shows.
HBO_SHOWS = [{"tmdb_id": 1, "network_ids": [HBO]}, {"tmdb_id": 2, "network_ids": [HBO]}]
HBO_OFFERS = [(1, HBO_MAX, "DE"), (1, HBO_MAX, "US"), (2, HBO_MAX, "GB"), (1, CRAVE, "CA"), (2, CRAVE, "CA"),
              (2, HBO_CHANNEL, "CH")]


def run(crate, routes, pause=lambda seconds: None):
    http = Http(routes)
    return sh.run(crate, NOW, sh.TVmaze(http, pause)), http


class HintTests(unittest.TestCase):
    def test_a_hint_holds_where_the_service_carries_other_shows_of_the_network(self):
        crate = Crate([show()], HBO_SHOWS, HBO_OFFERS)
        result, http = run(crate, {("imdb", "tt13918446"): Response(tvmaze_show())})
        self.assertEqual(result, {"shows": 1, "matched": 1, "with_service": 1, "hints": 1, "removed": 0, "failed": 0})
        hint = crate.upserts[0]
        # Canada has HBO's shows on Crave, and Switzerland only through an Amazon channel.
        self.assertEqual(hint.country_codes, ["DE", "GB", "US"])
        self.assertEqual(hint.streaming_service_ids, [384, HBO_MAX])
        self.assertEqual((hint.source, hint.streaming_type), ("tvmaze", "flatrate"))
        self.assertEqual(hint.premiered_at, sh.millis(datetime(2026, 12, 25, tzinfo=timezone.utc)))
        self.assertEqual(hint.source_url, "https://www.tvmaze.com/shows/68803/harry-potter")
        self.assertEqual(http.calls[0][2], {"User-Agent": "streaming-hints/1.0"})

    def test_a_service_that_only_operates_in_the_country_is_not_enough(self):
        # HBO Max streams another network's show in Turkey, and the show's own offer proves nothing about others.
        crate = Crate([show()], [{"tmdb_id": 3, "network_ids": [7]}, {"tmdb_id": POTTER, "network_ids": [HBO]}],
                      [(3, HBO_MAX, "TR"), (POTTER, HBO_MAX, "IT")])
        result, _ = run(crate, {("imdb", "tt13918446"): Response(tvmaze_show())})
        self.assertEqual(result["hints"], 0)

    def test_a_channel_with_a_country_holds_there_only(self):
        carried = {(HBO, HBO_MAX): {"DE": {"free": {1}}, "US": {"flatrate": {1}}}}
        claim = {"service_ids": [HBO_MAX], "country": "US"}
        self.assertEqual(sh.places_for(POTTER, [HBO], claim, carried), (["US"], "flatrate"))
        self.assertEqual(sh.places_for(POTTER, [HBO], claim | {"country": "FR"}, carried)[0], [])

    def test_the_type_is_how_the_service_mostly_offers_the_network(self):
        claim = {"service_ids": [41, 2300], "country": "GB"}
        carried = {(9, 41): {"GB": {"free": {1, 2, 3}}}, (9, 2300): {"GB": {"flatrate": {1, 2}}}}
        self.assertEqual(sh.places_for(7, [9], claim, carried), (["GB"], "free"))
        tie = {(9, 41): {"GB": {"ads": {1}, "flatrate": {1}}}}
        self.assertEqual(sh.places_for(7, [9], claim, tie), (["GB"], "flatrate"))

    def test_the_later_premiere_counts(self):
        for ours, theirs, day in (((2026, 12, 25), "2026-12-27", 27), ((2026, 12, 25), "2026-12-10", 25),
                                  ((2026, 12, 25), None, 25)):
            crate = Crate([show(premiere=ours)], HBO_SHOWS, HBO_OFFERS)
            run(crate, {("imdb", "tt13918446"): Response(tvmaze_show(premiered=theirs))})
            self.assertEqual(crate.upserts[0].premiered_at, sh.millis(datetime(2026, 12, day, tzinfo=timezone.utc)))

    def test_a_show_without_a_network_gets_no_hint(self):
        crate = Crate([show(networks=())], HBO_SHOWS, HBO_OFFERS)
        result, _ = run(crate, {("imdb", "tt13918446"): Response(tvmaze_show())})
        self.assertEqual((result["with_service"], result["hints"]), (1, 0))


class MatchTests(unittest.TestCase):
    def test_falls_back_to_the_tvdb_id(self):
        http = Http({("thetvdb", 433637): Response(tvmaze_show(imdb=None))})
        found = sh.TVmaze(http, lambda seconds: None).lookup(show())
        self.assertEqual(found["id"], 68803)
        self.assertEqual([params for _, params, _ in http.calls], [{"imdb": "tt13918446"}, {"thetvdb": 433637}])

    def test_an_answer_with_another_id_is_no_match(self):
        http = Http({("imdb", "tt13918446"): Response(tvmaze_show(imdb="tt0000001"))})
        self.assertIsNone(sh.TVmaze(http, lambda seconds: None).lookup(show(tvdb=None)))

    def test_service_names(self):
        services = sh.services_by_key(SERVICES)
        for name, ids in (("Netflix", [8, 1796]), ("Prime Video", [9]), ("Paramount+", [531, 2303]),
                          ("HBO Max", [384, HBO_MAX])):
            self.assertEqual(sh.claim_of(tvmaze_show(name), services)["service_ids"], ids, name)
        self.assertIsNone(sh.claim_of(tvmaze_show("Tokyo MX", "JP", kind="network"), services))
        self.assertEqual(sh.claim_of(tvmaze_show("NBC", "US", kind="network"), services)["country"], "US")
        self.assertIsNone(sh.claim_of(tvmaze_show() | {"webChannel": None}, services))


class RunTests(unittest.TestCase):
    def test_reads_30_days_back_and_ahead(self):
        crate = Crate([])
        run(crate, {})
        days = [datetime.fromtimestamp(value / 1000, timezone.utc).date().isoformat() for value in crate.window[:2]]
        self.assertEqual(days, ["2026-11-25", "2027-01-25"])

    def test_removes_what_is_gone_and_keeps_what_could_not_be_read(self):
        shows = [show()] + [show(tmdb_id=100 + n, imdb=f"tt{n}", tvdb=None) for n in range(10)]
        crate = Crate(shows, HBO_SHOWS, HBO_OFFERS, stored=[POTTER, 100, 999])
        down = [requests.ConnectionError("down")] * 4
        result, _ = run(crate, {("imdb", "tt13918446"): down})
        self.assertEqual((result["failed"], result["removed"]), (1, 2))
        self.assertEqual(crate.stored, {POTTER})

    def test_waits_and_retries_when_tvmaze_limits_the_calls(self):
        waits = []
        crate = Crate([show()], HBO_SHOWS, HBO_OFFERS)
        result, _ = run(crate, {("imdb", "tt13918446"): [Response(None, 429), Response(tvmaze_show())]}, waits.append)
        self.assertEqual(result["hints"], 1)
        self.assertEqual(waits, [1.1, 10, 1.1])

    def test_fails_when_tvmaze_is_down(self):
        crate = Crate([show(tvdb=None)], stored=[POTTER])
        with self.assertRaisesRegex(RuntimeError, "more than a tenth"):
            run(crate, {("imdb", "tt13918446"): [requests.ConnectionError("down")] * 4})
        self.assertEqual(crate.stored, {POTTER})

    def test_writes_only_its_own_table(self):
        source = Path(sh.__file__).read_text()
        for word in ("INSERT", "UPDATE ", "streaming_evidence", "availability_history"):
            self.assertNotIn(word, source)
        self.assertEqual(set(StreamingHint.model_fields), set(SCHEMAS["streaming_hint"]["columns"]))


if __name__ == "__main__":
    unittest.main()
