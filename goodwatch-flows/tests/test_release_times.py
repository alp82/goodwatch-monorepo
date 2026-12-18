"""Episode release times copied from Trakt (f/sync/release_times)."""
import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "windmill"))

from f.sync import release_times as rt  # noqa: E402

NOW = datetime(2026, 12, 18, 4, 35, tzinfo=timezone.utc)


def ms(text: str) -> int:
    return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)


def entry(show_id, episode_id, first_aired, season=1, number=1):
    return {
        "first_aired": first_aired,
        "show": {"ids": {"tmdb": show_id}},
        "episode": {"season": season, "number": number, "ids": {"tmdb": episode_id}},
    }


class Response:
    def __init__(self, payload, status=200):
        self.payload, self.status_code = payload, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(self.status_code)

    def json(self):
        return self.payload


class Http:
    def __init__(self, routes):
        self.routes, self.urls = routes, []

    def get(self, url, headers=None, timeout=None):
        self.urls.append(url)
        for prefix, payload in self.routes.items():
            if url.startswith(prefix):
                return Response(payload)
        return Response(None, 404)


class Crate:
    def __init__(self, episodes, followed=()):
        self.episodes = {(row["show_id"], row["tmdb_id"]): dict(row) for row in episodes}
        self.followed = list(followed)

    def select(self, sql, params=None):
        if sql == rt.SELECT_FOLLOWED_SEASONS:
            return self.followed
        if sql == rt.SELECT_EPISODES:
            return [dict(row) for row in self.episodes.values() if row["show_id"] in params[0]]
        if sql == rt.SELECT_UNFIT:
            return [
                {"show_id": row["show_id"], "tmdb_id": row["tmdb_id"]}
                for row in self.episodes.values()
                if row.get("release_at") is not None
                and not rt.fits(rt.as_utc(row["release_at"]), row.get("air_date"))
            ]
        raise AssertionError(sql)

    def run_many(self, sql, params, missing_ok=False):
        for values in params:
            if sql == rt.SET_RELEASE:
                at, show_id, tmdb_id = values
                self.episodes[(show_id, tmdb_id)]["release_at"] = at
            elif sql == rt.CLEAR_RELEASE:
                self.episodes[values]["release_at"] = None
            else:
                raise AssertionError(sql)
        return 0


class FitsTest(unittest.TestCase):
    def test_a_release_from_the_evening_before_to_the_day_after_fits(self):
        midnight = ms("2026-12-18T00:00:00Z")
        self.assertTrue(rt.fits(rt.parse_instant("2026-12-18T08:00:00.000Z"), midnight))  # Paramount+, 3 am ET
        self.assertTrue(rt.fits(rt.parse_instant("2026-12-19T02:00:00.000Z"), midnight))  # 9 pm ET on the date
        self.assertTrue(rt.fits(rt.parse_instant("2026-12-17T15:00:00.000Z"), midnight))  # midnight in Seoul

    def test_a_release_days_away_from_the_date_does_not_fit(self):
        midnight = ms("2026-12-18T00:00:00Z")
        self.assertFalse(rt.fits(rt.parse_instant("2026-12-25T08:00:00.000Z"), midnight))
        self.assertFalse(rt.fits(rt.parse_instant("2026-12-16T08:00:00.000Z"), midnight))
        self.assertFalse(rt.fits(rt.parse_instant("2026-12-18T08:00:00.000Z"), None))


class RunTest(unittest.TestCase):
    def test_writes_the_calendar_time_of_a_known_episode_by_tmdb_ids(self):
        crate = Crate([{"show_id": 153312, "tmdb_id": 7499444, "air_date": ms("2026-12-18T00:00:00Z")}])
        http = Http({rt.TRAKT + "/calendars/": [entry(153312, 7499444, "2026-12-18T08:00:00.000Z", 4, 10)]})
        result = rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertEqual(crate.episodes[(153312, 7499444)]["release_at"], ms("2026-12-18T08:00:00Z"))
        self.assertEqual(result["written"], 1)

    def test_a_second_run_writes_nothing(self):
        crate = Crate([{"show_id": 1, "tmdb_id": 10, "air_date": ms("2026-12-18T00:00:00Z"),
                        "release_at": ms("2026-12-18T08:00:00Z")}])
        http = Http({rt.TRAKT + "/calendars/": [entry(1, 10, "2026-12-18T08:00:00.000Z")]})
        result = rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertEqual((result["written"], result["unchanged"]), (0, 1))

    def test_a_time_far_from_tmdbs_date_is_not_written(self):
        crate = Crate([{"show_id": 1, "tmdb_id": 10, "air_date": ms("2026-12-25T00:00:00Z")}])
        http = Http({rt.TRAKT + "/calendars/": [entry(1, 10, "2026-12-18T08:00:00.000Z")]})
        result = rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertIsNone(crate.episodes[(1, 10)].get("release_at"))
        self.assertEqual(result["unfit"], 1)

    def test_a_stored_time_is_cleared_once_tmdb_moves_the_date(self):
        crate = Crate([{"show_id": 1, "tmdb_id": 10, "air_date": ms("2026-12-25T00:00:00Z"),
                        "release_at": ms("2026-12-18T08:00:00Z")}])
        http = Http({rt.TRAKT + "/calendars/": []})
        result = rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertIsNone(crate.episodes[(1, 10)]["release_at"])
        self.assertEqual(result["cleared"], 1)

    def test_a_followed_show_missing_from_the_calendar_is_looked_up_season_by_season(self):
        crate = Crate(
            [{"show_id": 2, "tmdb_id": 20, "air_date": ms("2026-12-20T00:00:00Z")}],
            followed=[{"show_id": 2, "season_number": 3}],
        )
        http = Http({
            rt.TRAKT + "/calendars/": [],
            rt.TRAKT + "/search/tmdb/2": [{"type": "show", "show": {"ids": {"tmdb": 2, "trakt": 99}}}],
            rt.TRAKT + "/shows/99/seasons/3": [
                {"season": 3, "number": 1, "ids": {"tmdb": 20}, "first_aired": "2026-12-21T03:00:00.000Z"},
            ],
        })
        result = rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertEqual(crate.episodes[(2, 20)]["release_at"], ms("2026-12-21T03:00:00Z"))
        self.assertEqual(result["looked_up_shows"], 1)

    def test_a_followed_show_in_the_calendar_is_not_looked_up(self):
        crate = Crate(
            [{"show_id": 1, "tmdb_id": 10, "air_date": ms("2026-12-18T00:00:00Z")}],
            followed=[{"show_id": 1, "season_number": 1}],
        )
        http = Http({rt.TRAKT + "/calendars/": [entry(1, 10, "2026-12-18T08:00:00.000Z")]})
        rt.run(crate, "id", NOW, http, pause=lambda _: None)
        self.assertEqual(len(http.urls), 1)

    def test_an_entry_without_an_episode_tmdb_id_is_skipped(self):
        broken = entry(1, None, "2026-12-18T08:00:00.000Z")
        self.assertEqual(rt.calendar_releases([broken]), {})


if __name__ == "__main__":
    unittest.main()
