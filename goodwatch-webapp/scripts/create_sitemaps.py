"""Writes the sitemap files. How and when to run it: docs/sitemap.md.
  uv run create_sitemaps.py [--output-dir <directory>]"""
from datetime import date
from typing import Callable, Dict, Literal, List, Optional
from xml.sax.saxutils import escape
import argparse
import glob
import html
import json
import os
import re
from crate import client
from dotenv import load_dotenv

from sitemap_blog import blog_urls, read_blog_posts
from sitemap_crate import connect_args
from sitemap_lastmod import SitemapHistory, title_lastmod
from sitemap_query import detail_query
from sitemap_selection import select_titles, state_comment
from sitemap_fingerprint import (ROUTES_DIR, STATE_FILE, STATIC_ROUTE_FILES, advance, fingerprinted, read_state,
                                 static_fingerprint, write_state)

# More title and person pages than this share without a fingerprint means the page data changed shape (a renamed
# route, another way of embedding it): the run fails rather than freezing every date.
MAX_UNREAD_SHARE = 0.05
from sitemap_people import select_people
from sitemap_profiles import PROFILES_IN_SITEMAP, select_profiles
from sitemap_new import select_new_pages
from utils import title_to_dashed

load_dotenv()

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
# Where the files are written. --output-dir replaces it, so that a run can be checked before it is published.
SITEMAP_DIR = os.path.join(SCRIPT_DIR, "../public/sitemaps/")
PREVIOUS_SITEMAPS = None


def prepare_sitemaps(previous_dir):
    global PREVIOUS_SITEMAPS
    PREVIOUS_SITEMAPS = SitemapHistory(previous_dir)


# The published blog posts, with the dates that sitemap_static.xml gives their URLs.
BLOG_POSTS = os.path.join(SCRIPT_DIR, "../app/content/blog/posts.json")
BASE_URL = "https://goodwatch.app"

# The Browse pages (moods, genres, decades, countries, tropes, streaming, and the two-part blends with a full page) are
# listed by the webapp itself, from the title snapshot it has loaded: /sitemaps/sitemap_browse.xml
# (app/server/browse/sitemap.server.ts). It's never a file here, so a file can't shadow it.
BROWSE_SITEMAP = "sitemap_browse.xml"

# Only canonical public pages. Search is noindex; Taste may redirect guests to
# the quiz. The Top lists list only their first page; later pages are linked from it. The awards hub stands for
# the awards pages: a body's ceremonies are published by a density check, so they are linked from it, not listed. Auth, quiz, /living-room (301), and TV-state URLs are left out.
STATIC_ROUTES = [
    "/", "/movies", "/movies/top", "/shows", "/shows/top", "/people", "/awards", "/discover",
    "/map", "/hot", "/how-it-works",
    "/about", "/stats", "/streaming-changes", "/disclaimer", "/privacy", "/support", "/use-with-ai",
    "/discord", "/yepwatch"
]


def url_entry(loc: str, lastmod: Optional[date] = None) -> str:
    entry = f"  <url>\n    <loc>{escape(loc)}</loc>\n"
    if lastmod:
        entry += f"    <lastmod>{lastmod.isoformat()}</lastmod>\n"
    return entry + "  </url>\n"


def write_urlset(filename: str, entries: List[str], selection=None):
    with open(os.path.join(SITEMAP_DIR, filename), "w", encoding="utf-8") as sitemap_file:
        sitemap_file.write('<?xml version="1.0" encoding="UTF-8"?>\n')
        sitemap_file.write('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
        if selection is not None:
            sitemap_file.write(state_comment(selection))
        sitemap_file.writelines(entries)
        sitemap_file.write('</urlset>\n')
    with open(os.path.join(SITEMAP_DIR, filename), 'rb') as generated:
        return PREVIOUS_SITEMAPS.lastmod(filename, generated.read())


def write_sitemap_index(filename: str, sitemaps: List[tuple]):
    """sitemaps: (filename, lastmod or None) pairs."""
    with open(os.path.join(SITEMAP_DIR, filename), "w", encoding="utf-8") as index_file:
        index_file.write('<?xml version="1.0" encoding="UTF-8"?>\n')
        index_file.write('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
        for sitemap, lastmod in sitemaps:
            index_file.write("  <sitemap>\n")
            index_file.write(f"    <loc>{BASE_URL}/sitemaps/{sitemap}</loc>\n")
            if lastmod:
                index_file.write(f"    <lastmod>{lastmod.isoformat()}</lastmod>\n")
            index_file.write("  </sitemap>\n")
        index_file.write('</sitemapindex>\n')


def create_detail_sitemaps(crate_cursor, table_name: Literal["movie", "show"]):
    """Create the stable core and attention title cohorts."""
    # Which titles are listed, and why: see sitemap_query.py.
    crate_cursor.execute(detail_query(table_name))
    sitemap_filename = f"sitemap_{table_name}_detail_0.xml"
    rows, selection = select_titles(crate_cursor.fetchall(), table_name,
                                    PREVIOUS_SITEMAPS.files.get(sitemap_filename))

    entries = []
    for tmdb_id, title, original_title, details_updated_at, dna_updated_at, votes, popularity in rows:
        # Same slug as the canonical URL in app/routes/movie.$movieKey.tsx and show.$showKey.tsx
        slug = title_to_dashed(title or original_title or "")
        lastmod = title_lastmod(dna_updated_at)
        entries.append(url_entry(f"{BASE_URL}/{table_name}/{tmdb_id}-{slug}", lastmod))

    # Filenames stay stable because Search Console has them submitted
    sitemap_filename = f"sitemap_{table_name}_detail_0.xml"
    index_lastmod = write_urlset(sitemap_filename, entries, selection)
    write_sitemap_index(f"sitemap_index_{table_name}_detail.xml", [(sitemap_filename, index_lastmod)])

    return {
        "total_url_count": len(entries),
        "title_ids": [r[0] for r in rows],
        "lastmod": index_lastmod,
    }


def create_landing_sitemaps():
    """Create sitemaps for main landing pages, then the blog index and its posts."""
    # Landing pages stay undated. Blog URLs carry the posts' updated dates, see docs/sitemap.md.
    entries = [url_entry(f"{BASE_URL}{route}") for route in STATIC_ROUTES]
    posts = read_blog_posts(BLOG_POSTS, PREVIOUS_SITEMAPS.today)
    entries += [url_entry(loc, lastmod) for loc, lastmod in blog_urls(BASE_URL, posts)]
    lastmod = write_urlset("sitemap_static.xml", entries)
    return {
        "static_url_count": len(entries),
        "blog_post_count": len(posts),
        "lastmod": lastmod,
    }


def create_person_sitemap(crate_cursor, title_ids):
    filename = "sitemap_people.xml"
    people = select_people(crate_cursor, title_ids, PREVIOUS_SITEMAPS.files.get(filename))
    lastmod = write_urlset(filename, [url_entry(p["url"]) for p in people])
    return {"total_url_count": len(people), "lastmod": lastmod, "people": people}


def create_profile_sitemap(crate_cursor):
    """Members' public profiles that are indexed (sitemap_profiles.py)."""
    return write_profile_sitemap(select_profiles(crate_cursor))


def write_profile_sitemap(profiles, skip=frozenset()):
    """Writes sitemap_profiles.xml from (URL, lastmod) pairs, leaving out the URLs in `skip` (profiles that failed the
    live check: a member changed their settings or scores since the list was read). An empty URL set fails the live
    check, so no profiles means no file (and no entry in the index)."""
    filename = "sitemap_profiles.xml"
    kept = [(loc, day) for loc, day in profiles if loc not in skip] if PROFILES_IN_SITEMAP else []
    path = os.path.join(SITEMAP_DIR, filename)
    if not kept:
        if os.path.exists(path):
            os.remove(path)
        return {"total_url_count": 0, "lastmod": None, "profiles": kept}
    lastmod = write_urlset(filename, [url_entry(loc, day) for loc, day in kept])
    return {"total_url_count": len(kept), "lastmod": lastmod, "profiles": kept}


def create_new_sitemap(fetch=None):
    """The "New on your services" pages that have titles, as the site's pages index lists them (sitemap_new.py)."""
    return write_new_sitemap(select_new_pages(fetch))


def write_new_sitemap(pages, skip=frozenset()):
    """Writes sitemap_new.xml from (URL, lastmod) pairs, leaving out the URLs in `skip` (pages that failed the live
    check: their titles aged out of the window since the list was read). No page means no file, as for profiles."""
    filename = "sitemap_new.xml"
    kept = [(loc, day) for loc, day in pages if loc not in skip]
    path = os.path.join(SITEMAP_DIR, filename)
    if not kept:
        if os.path.exists(path):
            os.remove(path)
        return {"total_url_count": 0, "lastmod": None, "pages": kept}
    lastmod = write_urlset(filename, [url_entry(loc, day) for loc, day in kept])
    return {"total_url_count": len(kept), "lastmod": lastmod, "pages": kept}


def create_master_sitemap_index(file_lastmods: dict):
    """Create a master sitemap index that links to all other sitemap files."""
    # Link to URL sets directly: Google does not support nested sitemap indexes.
    # Keep the legacy detail indexes for their existing Search Console submissions.
    sitemap_files = [
        ("sitemap_static.xml", file_lastmods["static"]),
        (BROWSE_SITEMAP, file_lastmods.get("browse")),
        ("sitemap_movie_detail_0.xml", file_lastmods["movie"]),
        ("sitemap_show_detail_0.xml", file_lastmods["show"]),
        ("sitemap_people.xml", file_lastmods["people"]),
    ]
    # Also guard callers with stale profile results (including the weekly Windmill wrapper).
    if PROFILES_IN_SITEMAP and file_lastmods.get("profiles"):
        sitemap_files.append(("sitemap_profiles.xml", file_lastmods["profiles"]))
    if file_lastmods.get("new"):
        sitemap_files.append(("sitemap_new.xml", file_lastmods["new"]))
    write_sitemap_index("sitemap.xml", sitemap_files)
    return {
        "master_index_created": True,
        "sitemap_count": len(sitemap_files)
    }


# The files whose URL entries get a <lastmod> from their fingerprints (sitemap_fingerprint.py). The blog URLs in the
# static file and the new-on-services pages carry their own dates already.
DATED_FILES = {"movie": "sitemap_movie_detail_0.xml", "show": "sitemap_show_detail_0.xml",
               "people": "sitemap_people.xml", "static": "sitemap_static.xml"}
UNDATED_ENTRY = re.compile(r"    <loc>([^<]*)</loc>\n(?!    <lastmod>)")


def date_urls(dates: Dict[str, date]) -> Dict[str, Optional[date]]:
    """Adds each URL's date to its entry in the DATED_FILES that has none. Returns each file's index lastmod."""
    lastmods = {}
    for key, name in DATED_FILES.items():
        path = os.path.join(SITEMAP_DIR, name)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as file:
            text = file.read()

        def add(match):
            day = dates.get(html.unescape(match.group(1)))
            return match.group(0) + (f"    <lastmod>{day.isoformat()}</lastmod>\n" if day else "")

        content = UNDATED_ENTRY.sub(add, text).encode("utf-8")
        with open(path, "wb") as file:
            file.write(content)
        lastmods[key] = PREVIOUS_SITEMAPS.lastmod(name, content)
    return lastmods


def browse_index_lastmod(newest: Optional[date]) -> Optional[date]:
    """The index date of the Browse sitemap, which the site builds itself: the newest lastmod of its URLs, else the
    previous index date, else the run's day (the site rebuilds it with every title snapshot)."""
    return newest or PREVIOUS_SITEMAPS.dates.get(BROWSE_SITEMAP) or PREVIOUS_SITEMAPS.today


def newest_lastmod(xml: str) -> Optional[date]:
    days = re.findall(r"<lastmod>(\d{4}-\d{2}-\d{2})</lastmod>", xml)
    return date.fromisoformat(max(days)) if days else None


def apply_lastmods(fingerprints: Dict[str, Optional[str]], file_lastmods: dict, state_path: str,
                   source_hash: Callable[[str], Optional[str]], source_date: Callable[[str], Optional[date]],
                   browse_lastmod: Optional[date] = None) -> dict:
    """After a passing live check: dates every title, person and landing URL by its fingerprint, writes the new state
    to `state_path`, and rewrites the indexes. `fingerprints` maps the checked URLs to their page fingerprints;
    `source_hash(path)` and `source_date(path)` give a repository file's git blob hash and last commit day. Returns
    the file lastmods for the master index."""
    fingerprints = dict(fingerprints)
    pages = [url for url in fingerprints if fingerprinted(url)]
    unread = [url for url in pages if fingerprints[url] is None]
    print(f"Fingerprints: {len(pages) - len(unread)} of {len(pages)} title and person pages read", flush=True)
    if pages and len(unread) > MAX_UNREAD_SHARE * len(pages):
        raise RuntimeError(f"{len(unread)} of {len(pages)} title and person pages had no readable data, e.g. "
                           f"{', '.join(unread[:3])}; nothing dated")
    statics = {}
    for route, name in STATIC_ROUTE_FILES.items():
        url = BASE_URL + route
        if url in fingerprints:
            fingerprints[url] = static_fingerprint(route, source_hash)
            statics[url] = ROUTES_DIR + name

    def first_date(url):
        return source_date(statics[url]) if url in statics else None

    state, dates = advance(read_state(state_path), fingerprints, PREVIOUS_SITEMAPS.today, first_date)
    write_state(state_path, state)
    lastmods = dict(file_lastmods)
    lastmods.update(date_urls(dates))
    for kind in ("movie", "show"):
        if kind in lastmods:
            write_sitemap_index(f"sitemap_index_{kind}_detail.xml", [(DATED_FILES[kind], lastmods[kind])])
    lastmods["browse"] = browse_index_lastmod(browse_lastmod)
    create_master_sitemap_index(lastmods)
    return lastmods


def remove_old_sitemaps():
    """Remove generated files so that sitemaps from earlier, larger runs don't linger."""
    for path in glob.glob(os.path.join(SITEMAP_DIR, "sitemap*.xml")):
        os.remove(path)


def init_crate():
    """Initialize CrateDB connection."""
    print("Initializing CrateDB...")
    servers, credentials = connect_args(os.environ)
    connection = client.connect(servers, **credentials)
    print("Successfully initialized CrateDB")
    return connection


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Write the sitemap files.")
    parser.add_argument("--output-dir", default=SITEMAP_DIR,
                        help="directory for the files (default: public/sitemaps); its sitemap*.xml are replaced")
    parser.add_argument("--previous-dir", default=SITEMAP_DIR,
                        help="previous sitemap files (default: public/sitemaps, even with --output-dir)")
    parser.add_argument("--apply-lastmods", metavar="FINGERPRINTS",
                        help="after a passing check: date the URLs of the files in --output-dir from the fingerprints "
                             "that check_sitemap_urls.py --fingerprints wrote, and update sitemap_lastmod_state.json")
    args = parser.parse_args()
    prepare_sitemaps(args.previous_dir)
    SITEMAP_DIR = os.path.abspath(args.output_dir)
    if args.apply_lastmods:
        import subprocess
        import urllib.request

        def git(*command):
            return subprocess.run(["git", *command], cwd=SCRIPT_DIR, capture_output=True, text=True).stdout.strip()

        def source_hash(path):
            return git("rev-parse", f"HEAD:{path}") or None

        def source_date(path):
            day = git("log", "-1", "--format=%cs", "--", os.path.join(git("rev-parse", "--show-toplevel"), path))
            return date.fromisoformat(day) if day else None

        with open(args.apply_lastmods, encoding="utf-8") as file:
            checked = json.load(file)
        generated = {}
        with open(os.path.join(SITEMAP_DIR, "sitemap.xml"), encoding="utf-8") as file:
            for name, day in re.findall(r"/sitemaps/([^<]+)</loc>\n(?:    <lastmod>([^<]+)</lastmod>)?", file.read()):
                generated[name] = date.fromisoformat(day) if day else None
        keys = {**{v: k for k, v in DATED_FILES.items()}, "sitemap_profiles.xml": "profiles", "sitemap_new.xml": "new"}
        file_lastmods = {keys[name]: day for name, day in generated.items() if name in keys}
        request = urllib.request.Request(f"{BASE_URL}/sitemaps/{BROWSE_SITEMAP}", headers={"User-Agent": "goodwatch-sitemaps"})
        with urllib.request.urlopen(request, timeout=60) as response:
            browse = newest_lastmod(response.read().decode("utf-8", errors="replace"))
        print(apply_lastmods(checked, file_lastmods, STATE_FILE, source_hash, source_date, browse))
        raise SystemExit(0)
    print(f"Writing sitemaps to {SITEMAP_DIR}")

    crate_connection = init_crate()
    crate_cursor = crate_connection.cursor()

    os.makedirs(SITEMAP_DIR, exist_ok=True)
    remove_old_sitemaps()

    # Generate sitemaps for movie detail pages
    movies_result = create_detail_sitemaps(crate_cursor, table_name="movie")
    print(f"Movies Detail Sitemap Result: {movies_result}")

    # Generate sitemaps for show detail pages
    show_result = create_detail_sitemaps(crate_cursor, table_name="show")
    print(f"Show Detail Sitemap Result: {show_result}")

    # Generate sitemap for static navigation
    static_result = create_landing_sitemaps()
    print(f"Static Sitemap Result: {static_result}")

    people_result = create_person_sitemap(crate_cursor, {
        "movie": movies_result["title_ids"], "show": show_result["title_ids"],
    })
    print(f"People Sitemap Result: {people_result}")

    profiles_result = create_profile_sitemap(crate_cursor)
    print(f"Profiles Sitemap Result: {profiles_result}")

    new_result = create_new_sitemap()
    print(f"New on services Sitemap Result: {new_result['total_url_count']} URLs")

    # Create master sitemap index
    master_result = create_master_sitemap_index({
        "movie": movies_result["lastmod"],
        "show": show_result["lastmod"],
        "static": static_result["lastmod"],
        "people": people_result["lastmod"],
        "profiles": profiles_result["lastmod"],
        "new": new_result["lastmod"],
    })
    print(f"Master Sitemap Index Result: {master_result}")

    crate_cursor.close()
    crate_connection.close()
