# extra_requirements:
# crate==2.3.0
# mongoengine==0.29.3
# pydantic==2.13.5
# pymongo==4.18.1
# requests==2.34.2
# wmill==1.817.0
"""Store which service TVmaze says a new show streams on, for shows our offer source lists late (docs/streaming-hints.md).

A hint is a claim, never an offer: it lives in `streaming_hint` only. Nothing here reads or writes the availability
evidence, and `streaming_availability` is only read, to find the countries where a service carries a network's shows.

A TVmaze show is matched by IMDb or TVDB id, never by name. TVmaze's `country: null` means "more than one country",
not "everywhere", so it doesn't say where a hint holds. Our own offers do: a hint holds in a country when the service
already carries another show of the same network there. HBO's shows are on HBO Max in Germany and on Crave in Canada,
so an HBO Max hint for an HBO show holds in Germany and not in Canada.
"""
import re
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

import requests

SOURCE = "tvmaze"
LOOKUP = "https://api.tvmaze.com/lookup/shows"
USER_AGENT = "streaming-hints/1.0"
# TVmaze allows at least 20 calls per 10 seconds, and a lookup that finds a show redirects: two calls.
SPACING_SECONDS = 1.1
RETRY_SECONDS = (10, 30, 60)
# A hint ends 30 days after the premiere (the webapp's domain/streaming-hint.ts); upcoming shows are read as early.
DAYS_BACK = 30
DAYS_AHEAD = 30
# How far back a network's shows count as proof of where a service carries it.
NETWORK_DAYS = 730
MAX_SHOWS = 5000
BATCH = 1500
STREAM_TYPES = ("flatrate", "free", "ads")
# A service TVmaze names differently than our catalog does, both as `service_key` writes them.
SERVICE_ALIASES = {"primevideo": "amazonprimevideo"}

SELECT_SHOWS = (
    "SELECT tmdb_id, imdb_id, tvdb_id, network_ids, first_air_date FROM show WHERE first_air_date >= ? AND first_air_date < ? "
    "AND (imdb_id IS NOT NULL OR tvdb_id IS NOT NULL) ORDER BY tmdb_id LIMIT ?"
)
SELECT_SERVICES = "SELECT DISTINCT tmdb_id, name FROM streaming_service WHERE media_type = 'show' LIMIT 10000"
SELECT_NETWORK_SHOWS = (
    "SELECT tmdb_id, network_ids FROM show WHERE first_air_date >= ? AND first_air_date < ? "
    "AND array_length(network_ids, 1) > 0 LIMIT 100000"
)
SELECT_CARRIED = (
    "SELECT DISTINCT media_tmdb_id, streaming_service_id, streaming_type, country_code FROM streaming_availability "
    "WHERE media_type = 'show' AND streaming_type = ANY(?) AND streaming_service_id = ANY(?) "
    "AND media_tmdb_id = ANY(?) LIMIT 1000000"
)
SELECT_STORED = "SELECT media_tmdb_id FROM streaming_hint WHERE media_type = 'show' AND source = ? LIMIT 10000"
DELETE_HINT = "DELETE FROM streaming_hint WHERE media_tmdb_id = ? AND media_type = 'show' AND source = ?"


def millis(moment: datetime) -> int:
    return int(moment.timestamp() * 1000)


def service_key(name: str) -> str:
    """A service's name without its plan: "Paramount Plus Premium" and "Paramount+" are both "paramount+"."""
    name = re.sub(r"\s+with\s+Ads$", "", name.strip(), flags=re.I)
    name = re.sub(r"\s+(Essential|Premium|Basic|Standard)$", "", name, flags=re.I)
    name = re.sub(r"\s+Plus$", "+", name, flags=re.I)
    return re.sub(r"[^\w+]", "", name.lower())


def services_by_key(rows: Iterable[dict]) -> dict[str, list[int]]:
    """Our services by name. A channel inside another service ("HBO Max Amazon Channel") is not that service."""
    found: dict[str, set[int]] = {}
    for row in rows:
        name = row.get("name") or ""
        if name and not re.search(r"\bchannel\b", name, re.I):
            found.setdefault(service_key(name), set()).add(row["tmdb_id"])
    return {key: sorted(ids) for key, ids in found.items()}


def claim_of(show: dict, services: dict[str, list[int]]) -> Optional[dict]:
    """What TVmaze says about a show, when its web channel (else its TV network) is one of our services."""
    channel = show.get("webChannel") or show.get("network")
    if not channel or not channel.get("name"):
        return None
    key = service_key(channel["name"])
    ids = services.get(SERVICE_ALIASES.get(key, key))
    if not ids:
        return None
    premiered = None
    if show.get("premiered"):
        premiered = millis(datetime.fromisoformat(show["premiered"]).replace(tzinfo=timezone.utc))
    return {
        "service_ids": ids,
        "country": (channel.get("country") or {}).get("code"),
        "premiered": premiered,
        "url": show.get("url"),
    }


def places_for(show_id: int, network_ids: Iterable[int], claim: dict, carried: dict) -> tuple[list[str], str]:
    """Where the service carries another show of one of the networks, and how it mostly offers them.

    Only TVmaze's country can count when it names one. `carried`: (network id, service id) -> country -> offer type
    -> ids of the shows.
    """
    found, types = set(), Counter()
    for network in network_ids or []:
        for service in claim["service_ids"]:
            for country, by_type in carried.get((network, service), {}).items():
                if claim["country"] and country != claim["country"]:
                    continue
                for streaming_type, shows in by_type.items():
                    if shows - {show_id}:
                        found.add(country)
                        types[streaming_type] += len(shows - {show_id})
    # A service with a plan and a tier with ads ("Netflix Standard with Ads") is a subscription.
    return sorted(found), max(types, key=lambda kind: (types[kind], kind == "flatrate"), default="flatrate")


class TVmaze:
    def __init__(self, http=requests, pause=time.sleep):
        self.http, self.pause = http, pause

    def lookup(self, show: dict) -> Optional[dict]:
        """The TVmaze show with this IMDb or TVDB id, None when TVmaze has none. Raises when TVmaze doesn't answer."""
        for parameter, external, value in (
            ("imdb", "imdb", show.get("imdb_id")), ("thetvdb", "thetvdb", show.get("tvdb_id")),
        ):
            if not value:
                continue
            found = self._get({parameter: value})
            if found and str((found.get("externals") or {}).get(external)) == str(value):
                return found
        return None

    def _get(self, params: dict) -> Optional[dict]:
        for delay in (*RETRY_SECONDS, None):
            self.pause(SPACING_SECONDS)
            try:
                response = self.http.get(LOOKUP, params=params, headers={"User-Agent": USER_AGENT}, timeout=30)
                if response.status_code == 404:
                    return None
                response.raise_for_status()
                return response.json()
            except (requests.RequestException, ValueError):
                if delay is None:
                    raise
                self.pause(delay)


def read_carried(crate, network_ids: set[int], service_ids: set[int], now: datetime) -> dict:
    """(network id, service id) -> country -> offer type -> ids of the network's recent shows."""
    networks_of = {}
    for row in crate.select(SELECT_NETWORK_SHOWS, (millis(now - timedelta(days=NETWORK_DAYS)), millis(now))):
        wanted = network_ids.intersection(row["network_ids"] or [])
        if wanted:
            networks_of[row["tmdb_id"]] = wanted
    carried: dict = {}
    shows = sorted(networks_of)
    for start in range(0, len(shows), BATCH):
        params = (list(STREAM_TYPES), sorted(service_ids), shows[start:start + BATCH])
        for row in crate.select(SELECT_CARRIED, params):
            for network in networks_of[row["media_tmdb_id"]]:
                carried.setdefault((network, row["streaming_service_id"]), {}).setdefault(
                    row["country_code"], {}).setdefault(row["streaming_type"], set()).add(row["media_tmdb_id"])
    return carried


def run(crate, now: datetime, tvmaze: TVmaze) -> dict:
    from f.sync.models.crate_models import StreamingHint

    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    shows = crate.select(SELECT_SHOWS, (
        millis(today - timedelta(days=DAYS_BACK)), millis(today + timedelta(days=DAYS_AHEAD + 1)), MAX_SHOWS + 1,
    ))
    if len(shows) > MAX_SHOWS:
        raise RuntimeError(f"More than {MAX_SHOWS} shows to look up; nothing was read from TVmaze")
    services = services_by_key(crate.select(SELECT_SERVICES))

    claims, matched, failed = {}, 0, set()
    for show in shows:
        try:
            found = tvmaze.lookup(show)
        except (requests.RequestException, ValueError) as error:
            print(f"TVmaze lookup failed for show {show['tmdb_id']}: {type(error).__name__}", flush=True)
            failed.add(show["tmdb_id"])
            continue
        if found:
            matched += 1
            claim = claim_of(found, services)
            if claim:
                claims[show["tmdb_id"]] = claim

    networks = {show["tmdb_id"]: show["network_ids"] or [] for show in shows}
    ours = {show["tmdb_id"]: show["first_air_date"] for show in shows}
    carried = read_carried(
        crate,
        {network for show_id in claims for network in networks[show_id]},
        {service for claim in claims.values() for service in claim["service_ids"]},
        now,
    ) if claims else {}
    hints = []
    for show_id, claim in claims.items():
        countries, streaming_type = places_for(show_id, networks[show_id], claim, carried)
        if countries:
            hints.append(StreamingHint(
                media_tmdb_id=show_id, media_type="show", source=SOURCE,
                streaming_service_ids=claim["service_ids"], streaming_type=streaming_type, country_codes=countries,
                # The later day, so that no page promises a show that isn't there yet.
                premiered_at=max(ours[show_id], claim["premiered"] or 0), source_url=claim["url"],
            ))
    if hints:
        crate.upsert_many("streaming_hint", hints, ["media_tmdb_id", "media_type", "source"], replace_nulls=True)
    # A claim TVmaze took back and a show past its window go; one that could not be read today stays as it was.
    keep = {hint.media_tmdb_id for hint in hints} | failed
    gone = [row["media_tmdb_id"] for row in crate.select(SELECT_STORED, (SOURCE,)) if row["media_tmdb_id"] not in keep]
    if gone:
        crate.run_many(DELETE_HINT, [(show_id, SOURCE) for show_id in gone], missing_ok=True)
    result = {"shows": len(shows), "matched": matched, "with_service": len(claims), "hints": len(hints),
              "removed": len(gone), "failed": len(failed)}
    if len(failed) * 10 > len(shows):
        raise RuntimeError(f"TVmaze did not answer for more than a tenth of the shows: {result}")
    return result


def main():
    from f.db.cratedb import CrateConnector

    crate = CrateConnector()
    try:
        return run(crate, datetime.now(timezone.utc), TVmaze())
    finally:
        crate.disconnect()
