# extra_requirements:
# crate==2.3.0
# pydantic==2.13.5
# requests==2.34.2
# wmill==1.817.0
"""Copy the hour an episode comes out from Trakt's calendar to `episode.release_at`.

TMDB gives an episode a calendar date without a time, so an episode counts as out from midnight UTC of that date
unless `release_at` says when it comes out (docs/implementation/tracking/data-model.md, C4). Trakt's calendar lists
the episodes of the coming days with the instant of their first release, the show's TMDB id and the episode's TMDB id.

TMDB stays the source of which episodes exist and of their date. This flow writes only `release_at`, never a TMDB
column, and the TMDB copy never writes `release_at`. A Trakt time is kept only while it lies close to TMDB's date
(`fits`), so a mismatched episode or a date TMDB moved later never makes an episode out early or late by days.
"""
import os
import time
from datetime import date, datetime, timedelta, timezone
from typing import Iterable, Optional

import requests

TRAKT = "https://api.trakt.tv"
TRAKT_CALENDAR = TRAKT + "/calendars/all/shows/{start}/{days}"
# Trakt's calendar lists only its better-known shows. A show a member follows that has an episode in the window and is
# missing from the calendar is looked up on its own: its Trakt id by TMDB id, then each season in the window.
TRAKT_SHOW_BY_TMDB = TRAKT + "/search/tmdb/{tmdb_id}?type=show"
TRAKT_SEASON = TRAKT + "/shows/{trakt_id}/seasons/{season}?extended=full"
# Trakt allows 1,000 GET requests in 5 minutes.
REQUEST_SPACING_SECONDS = 0.4
USER_AGENT = "GoodWatchReleaseTimes/1.0 (https://goodwatch.app)"
# The days before today the calendar is read from, so a time Trakt corrected after release is still copied.
DAYS_BACK = 2
# Trakt answers at most 33 days per request.
DAYS = 16
# How far a release may lie from midnight UTC of TMDB's date. Streaming services release from the evening before in
# the Americas to the morning after in Asia; a US broadcast at 11:35 pm ET is 28.5 hours after midnight UTC.
EARLIEST = timedelta(hours=-24)
LATEST = timedelta(hours=36)

SELECT_EPISODES = (
    "SELECT show_id, tmdb_id, air_date, release_at FROM episode "
    "WHERE show_id = ANY(?) AND removed_at IS NULL"
)
# The seasons in the window of the shows members follow.
SELECT_FOLLOWED_SEASONS = (
    "SELECT DISTINCT e.show_id, e.season_number FROM episode e "
    "WHERE e.removed_at IS NULL AND e.season_number > 0 AND e.air_date >= ? AND e.air_date < ? "
    "AND e.show_id IN (SELECT tmdb_id FROM user_watch_state WHERE media_type = 'show' "
    "AND state IN ('not_started', 'watching', 'on_hold', 'seen')) "
    "LIMIT 5000"
)
SET_RELEASE = "UPDATE episode SET release_at = ? WHERE show_id = ? AND tmdb_id = ?"
# Times that no longer fit TMDB's date, wherever they are: TMDB moved the episode and Trakt did not follow.
SELECT_UNFIT = (
    "SELECT show_id, tmdb_id FROM episode WHERE release_at IS NOT NULL "
    "AND (air_date IS NULL OR release_at < air_date - INTERVAL '24 hours' OR release_at > air_date + INTERVAL '36 hours') "
    "LIMIT 10000"
)
CLEAR_RELEASE = "UPDATE episode SET release_at = NULL WHERE show_id = ? AND tmdb_id = ?"


def millis(moment: datetime) -> int:
    return int(moment.timestamp() * 1000)


def parse_instant(value) -> Optional[datetime]:
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def calendar_releases(entries: Iterable[dict]) -> dict[tuple[int, int], datetime]:
    """(show TMDB id, episode TMDB id) -> release instant, for every calendar entry that has all three."""
    releases = {}
    for entry in entries or []:
        show_id = ((entry.get("show") or {}).get("ids") or {}).get("tmdb")
        episode_id = ((entry.get("episode") or {}).get("ids") or {}).get("tmdb")
        at = parse_instant(entry.get("first_aired"))
        if isinstance(show_id, int) and isinstance(episode_id, int) and at is not None:
            releases[(show_id, episode_id)] = at
    return releases


def season_releases(show_id: int, episodes: Iterable[dict]) -> dict[tuple[int, int], datetime]:
    """(show TMDB id, episode TMDB id) -> release instant, from the episodes of one Trakt season."""
    return calendar_releases(
        {"show": {"ids": {"tmdb": show_id}}, "episode": episode, "first_aired": episode.get("first_aired")}
        for episode in episodes or []
    )


def as_utc(value) -> Optional[datetime]:
    """A Crate TIMESTAMP as it comes back (milliseconds or a datetime) as an aware UTC datetime."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value / 1000, tz=timezone.utc)
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return None


def fits(release: datetime, air_date) -> bool:
    """Whether a release instant lies close enough to TMDB's date (midnight UTC) to be the same release."""
    midnight = as_utc(air_date)
    return midnight is not None and midnight + EARLIEST <= release <= midnight + LATEST


def planned_writes(releases: dict[tuple[int, int], datetime], rows: Iterable[dict]) -> tuple[list[tuple], dict]:
    """The UPDATE parameters that bring `release_at` in line with the calendar, and counts of what was skipped."""
    writes, stats = [], {"unchanged": 0, "unfit": 0}
    for row in rows:
        release = releases.get((row["show_id"], row["tmdb_id"]))
        if release is None:
            continue
        if not fits(release, row.get("air_date")):
            stats["unfit"] += 1
            continue
        stored = as_utc(row.get("release_at"))
        if stored is not None and millis(stored) == millis(release):
            stats["unchanged"] += 1
            continue
        writes.append((millis(release), row["show_id"], row["tmdb_id"]))
    return writes, stats


def trakt_get(client_id: str, url: str, http=requests):
    response = http.get(
        url,
        headers={
            "trakt-api-key": client_id,
            "trakt-api-version": "2",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        timeout=60,
    )
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return response.json()


def trakt_show_id(client_id: str, tmdb_id: int, http=requests) -> Optional[int]:
    for result in trakt_get(client_id, TRAKT_SHOW_BY_TMDB.format(tmdb_id=tmdb_id), http) or []:
        show = result.get("show") or {}
        if (show.get("ids") or {}).get("tmdb") == tmdb_id:
            return show["ids"].get("trakt")
    return None


def followed_releases(client_id, seasons_by_show: dict[int, set[int]], http=requests, pause=time.sleep) -> dict:
    """The releases of the given seasons, looked up show by show. A show Trakt does not know is skipped."""
    releases = {}
    for show_id, seasons in sorted(seasons_by_show.items()):
        pause(REQUEST_SPACING_SECONDS)
        trakt_id = trakt_show_id(client_id, show_id, http)
        if trakt_id is None:
            continue
        for season in sorted(seasons):
            pause(REQUEST_SPACING_SECONDS)
            episodes = trakt_get(client_id, TRAKT_SEASON.format(trakt_id=trakt_id, season=season), http)
            releases.update(season_releases(show_id, episodes))
    return releases


def run(connector, client_id: str, now: datetime, http=requests, pause=time.sleep) -> dict:
    start = now.date() - timedelta(days=DAYS_BACK)
    releases = calendar_releases(
        trakt_get(client_id, TRAKT_CALENDAR.format(start=start.isoformat(), days=DAYS), http)
    )
    in_calendar = {show_id for show_id, _ in releases}
    window = (
        millis(datetime(start.year, start.month, start.day, tzinfo=timezone.utc)),
        millis(datetime(start.year, start.month, start.day, tzinfo=timezone.utc) + timedelta(days=DAYS)),
    )
    seasons_by_show: dict[int, set[int]] = {}
    for row in connector.select(SELECT_FOLLOWED_SEASONS, window):
        if row["show_id"] not in in_calendar:
            seasons_by_show.setdefault(row["show_id"], set()).add(row["season_number"])
    releases.update(followed_releases(client_id, seasons_by_show, http, pause))
    show_ids = sorted({show_id for show_id, _ in releases})
    rows = connector.select(SELECT_EPISODES, (show_ids,)) if show_ids else []
    writes, stats = planned_writes(releases, rows)
    if writes:
        connector.run_many(SET_RELEASE, writes, missing_ok=True)
    unfit = [(row["show_id"], row["tmdb_id"]) for row in connector.select(SELECT_UNFIT)]
    if unfit:
        connector.run_many(CLEAR_RELEASE, unfit, missing_ok=True)
    matched = {(row["show_id"], row["tmdb_id"]) for row in rows}
    return {
        "calendar_shows": len(in_calendar),
        "looked_up_shows": len(seasons_by_show),
        "episodes": len(releases),
        "matched": len(matched & set(releases)),
        "written": len(writes),
        "cleared": len(unfit),
        **stats,
    }


def main():
    import wmill
    from f.db.cratedb import CrateConnector

    client_id = os.environ.get("TRAKT_CLIENT_ID") or wmill.get_variable("u/Alp/TRAKT_CLIENT_ID")
    connector = CrateConnector()
    try:
        return run(connector, client_id, datetime.now(timezone.utc))
    finally:
        connector.disconnect()
