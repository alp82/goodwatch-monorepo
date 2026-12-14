"""Per-URL <lastmod> from what a page shows: a fingerprint of its significant public content, and the day that
fingerprint last changed. How it is used: docs/sitemap.md, section Dates.

- Title and person pages: the live check (check_sitemap_urls.py) reads every listed page anyway. Each page carries
  its loader data in the HTML (`window.__remixContext`), the data the page renders. The fields below are hashed.
  Nothing a refresh clock or popularity moves is in them, so a refresh that changes nothing visible keeps the date.
- Landing pages: the route module's source file, read from the git tree the run generates from.
- Browse pages: the site dates them itself (app/server/browse/sitemap-lastmod.server.ts).

State: sitemap_lastmod_state.json next to this file, URL -> {"hash", "date"}, committed with the sitemap files. A URL
keeps its date while its hash stays; a new hash dates it with the run's day. A URL without state gets the run's day
(the first fingerprint run, 2026-12), or for a landing page the day git last changed its route file.
"""
import hashlib
import json
import os
import re
from datetime import date
from typing import Any, Callable, Dict, Iterable, Optional, Tuple
from urllib.parse import urlsplit

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(SCRIPT_DIR, "sitemap_lastmod_state.json")
# Bumped when the field lists change on purpose, so that a new list is not read as a content change everywhere: the
# run that sees another version keeps every stored date and stores the new hashes.
FIELDS_VERSION = 1

# Scores rounded as the page shows them: percentages whole, ten-point scales to one decimal.
SCORE_DIGITS = {
    "goodwatch_overall_score_normalized_percent": 0,
    "imdb_user_score_original": 1,
    "metacritic_meta_score_original": 0,
    "metacritic_user_score_original": 1,
    "rotten_tomatoes_tomato_score_original": 0,
    "rotten_tomatoes_audience_score_original": 0,
    "letterboxd_user_score_original": 1,
}

# Title pages (routes/movie.$movieKey, routes/show.$showKey), from `media.details`: shown as is.
TITLE_DETAIL_FIELDS = (
    "title", "tagline", "synopsis", "genres", "release_year", "release_date", "runtime", "age_certifications",
    "content_advisories", "production_country_codes", "original_language_code", "spoken_language_codes", "tropes",
    "tropes_count", "poster_path", "backdrop_path", "budget", "revenue", "imdb_url", "metacritic_url",
    "rotten_tomatoes_url", "letterboxd_url",
    # Shows
    "number_of_seasons", "number_of_episodes", "first_air_date", "last_air_date", "in_production", "status",
    "episode_runtime",
)
# Left out on purpose: popularity and vote/rating counts (they move every refresh), the related map, Similar, the
# genre row and "More new on" (other titles' data), the viewer's own marks, offer links (tracking parameters), and the
# extra backdrops (a sample that changes between requests; the hero backdrop_path is in).


def _round_score(value, digits):
    return round(value, digits) if isinstance(value, (int, float)) else value


def _people(rows, *fields):
    return [[row.get(f) for f in fields] for row in rows or []]


# document-images.ts wraps paths for HTML, then restores them before hydration. Canonicalize the same asset
# to the Dec 12 wire shape so the stored v1 hashes still compare directly, including on the first run.
_IMAGE_PATH = re.compile(r"/[a-zA-Z0-9]{20,32}\.(?:jpg|jpeg|png|webp|svg)")
_TMDB = "https://image.tmdb.org/t/p/"


def _title_image(value, size):
    url = value.get("tmdbDocumentImage") if isinstance(value, dict) else value
    if isinstance(url, str):
        path = url[url.rfind("/"):] if url.startswith(_TMDB) else url
        if _IMAGE_PATH.fullmatch(path):
            return {"tmdbDocumentImage": _TMDB + size + path}
    return value


def title_fields(data: dict) -> dict:
    media = data.get("media") or {}
    details = media.get("details") or {}
    videos = media.get("videos") or {}
    visible = {f: details[f] for f in TITLE_DETAIL_FIELDS if f in details}
    for key, size in (("poster_path", "w185"), ("backdrop_path", "w780")):
        if key in visible:
            visible[key] = _title_image(visible[key], size)
    return {
        "details": visible,
        "scores": {f: _round_score(details.get(f), d) for f, d in SCORE_DIGITS.items()},
        # The title analysis: traits, highlights, essence tags, social and viewing context, pillars.
        "analysis": media.get("fingerprint"),
        "cast": _people(media.get("cast"), "id", "name", "characters"),
        "cast_total": media.get("cast_total"),
        "crew": {role: _people(rows, "id", "name") for role, rows in sorted((media.get("crew") or {}).items())},
        # Where to watch: the page country's offers (service, type, quality; prices move too often to date a page),
        # and which other countries have any offer. Their per-country offer counts are left out: some country's rent
        # or buy list changes most weeks for a popular title.
        "offers": sorted(_people(media.get("streaming_availabilities"),
                                 "streaming_service_id", "streaming_type", "quality"), key=str),
        "countries": sorted(((media.get("streaming_countries") or {}).get("counts") or {}).keys()),
        # Sorted: the database hands them out in no fixed order. The page's own pick among them is part of the template.
        "videos": {kind: sorted(_people(rows, "key", "name"), key=str) for kind, rows in sorted(videos.items())},
        "awards": sorted(_people(media.get("award_results"), "award", "category", "year", "won"), key=str),
        "collection": (media.get("movie_series") or {}).get("movie_ids"),
        "seasons": _people(media.get("seasons"), "season_number", "episode_count"),
    }


def person_fields(data: dict) -> dict:
    profile = data.get("profile") or {}
    return {
        "profile": {f: profile.get(f) for f in ("name", "profile_path", "known_for_department")},
        # The filmography: each group's size, and its titles (as a set) when the group shows all of them. A group
        # with more titles shows a dozen picked by prominence, which popularity moves, so only its size counts.
        "groups": [[g.get("key"), g.get("label"), g.get("total"),
                    sorted(([i.get("key"), i.get("title"), i.get("release_year"), i.get("characters"), i.get("jobs")]
                            for i in g.get("items") or []), key=str)
                    if len(g.get("items") or []) >= (g.get("total") or 0) else None]
                   for g in data.get("groups") or []],
        "characters": sorted(_people(data.get("characters"), "mediaType", "tmdbId", "character", "title"), key=str),
        "awards": _people((data.get("awards") or {}).get("results"), "award", "category", "year", "won", "ceremony"),
        "facets": data.get("facets"),
        "total": data.get("total"),
    }
# Left out for people: knownFor (picked by popularity), the trait signature and collaborators (statistics over the
# filmography that move with other titles' data), popularity, scores and votes.

ROUTES = (("/movie/", "routes/movie.$movieKey", title_fields), ("/show/", "routes/show.$showKey", title_fields),
          ("/person/", "routes/person.$personKey", person_fields))

# Landing pages and the route module whose source dates them (goodwatch-webapp/app/routes/).
STATIC_ROUTE_FILES = {
    "/": "_index.tsx", "/movies": "$type._index.tsx", "/movies/top": "$type.top.tsx", "/shows": "$type._index.tsx",
    "/shows/top": "$type.top.tsx", "/people": "people.tsx", "/awards": "awards._index.tsx",
    "/discover": "discover.($type).tsx", "/map": "map.tsx", "/hot": "hot.tsx", "/how-it-works": "how-it-works.tsx",
    "/about": "about.tsx", "/stats": "stats.tsx", "/streaming-changes": "streaming-changes.tsx",
    "/disclaimer": "disclaimer.tsx", "/privacy": "privacy.tsx",
    "/support": "support.tsx", "/use-with-ai": "use-with-ai.tsx", "/discord": "discord._index.tsx",
    "/yepwatch": "yepwatch.tsx",
}
ROUTES_DIR = "goodwatch-webapp/app/routes/"


def digest(fields: Any) -> str:
    text = json.dumps(fields, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:32]


def loader_data(html: str) -> Optional[Dict[str, Any]]:
    """The route loader data that the page embeds, or None when there is none to read."""
    marker = "window.__remixContext = "
    at = html.find(marker)
    if at < 0:
        return None
    try:
        context, _ = json.JSONDecoder().raw_decode(html, at + len(marker))
        return context["state"]["loaderData"]
    except (ValueError, KeyError, TypeError):
        return None


def fingerprinted(url: str) -> bool:
    """Whether the URL is a page that page_fingerprint reads (a title or a person)."""
    path = urlsplit(url).path
    return any(path.startswith(prefix) for prefix, _, _ in ROUTES)


def page_fingerprint(url: str, html: str) -> Optional[str]:
    """The fingerprint of a title or person page's significant content, or None for another page or no data. Never
    raises: a page in a shape the fields don't expect has no fingerprint (the run counts those, see advance)."""
    path = urlsplit(url).path
    for prefix, route, fields in ROUTES:
        if path.startswith(prefix):
            try:
                data = (loader_data(html) or {}).get(route)
                return digest([FIELDS_VERSION, fields(data)]) if isinstance(data, dict) else None
            except Exception:  # Any shape surprise: no fingerprint, never a failed page.
                return None
    return None


def static_fingerprint(route: str, source_hash: Callable[[str], Optional[str]]) -> Optional[str]:
    """A landing page's fingerprint: its route module's git blob hash, or None when the file is unknown."""
    name = STATIC_ROUTE_FILES.get(route)
    blob = source_hash(ROUTES_DIR + name) if name else None
    return digest([FIELDS_VERSION, blob]) if blob else None


def read_state(path: str) -> Dict[str, Any]:
    try:
        with open(path, encoding="utf-8") as file:
            state = json.load(file)
    except FileNotFoundError:
        return {"version": FIELDS_VERSION, "urls": {}}
    if not isinstance(state, dict) or not isinstance(state.get("urls"), dict):
        raise ValueError(f"{path}: not a lastmod state")
    return state


def write_state(path: str, state: Dict[str, Any]) -> None:
    with open(path, "w", encoding="utf-8") as file:
        json.dump(state, file, indent=0, sort_keys=True, ensure_ascii=False)
        file.write("\n")


def advance(state: Dict[str, Any], fingerprints: Dict[str, Optional[str]], today: date,
            first_date: Callable[[str], Optional[date]] = lambda url: None) -> Tuple[Dict[str, Any], Dict[str, date]]:
    """The new state and each URL's lastmod. A URL keeps its date while its fingerprint stays, and gets `today` when
    it changes. Without a stored entry it gets first_date(url), or `today`. A URL without a fingerprint this run (no
    loader data) keeps its stored entry, or gets `today` with no hash, so that every listed URL has a date. URLs not
    listed now leave the state."""
    old = state.get("urls") or {}
    same_fields = state.get("version") == FIELDS_VERSION
    urls: Dict[str, Dict[str, str]] = {}
    dates: Dict[str, date] = {}
    for url, fingerprint in fingerprints.items():
        before = old.get(url)
        if fingerprint is None:
            if not before:
                before = {"hash": None, "date": (first_date(url) or today).isoformat()}
            urls[url] = before
            dates[url] = date.fromisoformat(before["date"])
            continue
        if before and (before["hash"] == fingerprint or not same_fields):
            day = date.fromisoformat(before["date"])
        elif before:
            day = today
        else:
            day = first_date(url) or today
        urls[url] = {"hash": fingerprint, "date": day.isoformat()}
        dates[url] = day
    return {"version": FIELDS_VERSION, "urls": dict(sorted(urls.items()))}, dates


def static_urls(base: str) -> Iterable[str]:
    return [base + route for route in STATIC_ROUTE_FILES]
