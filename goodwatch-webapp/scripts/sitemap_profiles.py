"""Member profiles (/u/<handle>) for sitemap_profiles.xml: members with a handle and enough scores that the profile
page is indexed (docs/implementation/member-profile/README.md, Q5). Scores are always public (Q97), so no visibility
setting keeps a profile out.

The page decides `indexable` from scores the catalog still has (at least 20, app/server/profile/search-eligibility.server.ts). A
score whose title left the catalog still has a row here, so a listed profile can answer noindex; the Windmill flow
(f/seo/regenerate_sitemaps.py) drops gone and noindex profiles before publishing.

Members whose profile went public with the release (created before PROFILE_PUBLIC_SINCE in app/domain/profile.ts) stay
out until they confirm Who sees what on Edit profile (profile_public_notice_seen = "yes"); the page answers noindex
until then (owesProfilesStrip)."""
from datetime import date, datetime, timezone
from typing import List, Optional, Tuple

# Off while the indexable set is kept small: no profile is listed, and the profile pages say noindex
# (app/ui/profile/meta.ts).
PROFILES_IN_SITEMAP = False

BASE_URL = "https://goodwatch.app"
# INDEX_MIN_SCORES in app/server/profile/search-eligibility.server.ts (owner decision Q5).
MIN_SCORES = 20
# PROFILE_PUBLIC_SINCE in app/domain/profile.ts, as epoch milliseconds.
PUBLIC_SINCE_MS = int(datetime(2026, 10, 23, 2, 30, tzinfo=timezone.utc).timestamp() * 1000)
HANDLE_CHARS = set("abcdefghijklmnopqrstuvwxyz0123456789_")


def valid_handle(handle) -> bool:
    return (isinstance(handle, str) and 3 <= len(handle) <= 30 and handle[0].isalpha()
            and handle[0] in HANDLE_CHARS and set(handle) <= HANDLE_CHARS)


def select_profiles(cursor) -> List[Tuple[str, Optional[date]]]:
    """(URL, lastmod) pairs, by handle. lastmod is the day of the member's latest score change."""
    if not PROFILES_IN_SITEMAP:
        return []
    # A deleted member's profile is soft-deleted (deleteAccountData in the webapp). doc.auth_* stays unread: the
    # Windmill and webapp database users are denied it, and its payload is encrypted.
    cursor.execute(
        "SELECT p.user_id, p.handle, count(*), max(s.updated_at), p.created_at FROM doc.user_profile p "
        "JOIN doc.user_score s ON s.user_id = p.user_id "
        "WHERE p.deleted_at IS NULL AND p.handle IS NOT NULL AND s.score IS NOT NULL AND s.score > 0 "
        "GROUP BY p.user_id, p.handle, p.created_at HAVING count(*) >= ?", [MIN_SCORES])
    rows = cursor.fetchall()
    members = {user_id: (handle, updated) for user_id, handle, _count, updated, _created in rows
               if valid_handle(handle)}
    # Created before the release, or with no date: needs the member's confirmation.
    unconfirmed = {user_id for user_id, _h, _c, _u, created in rows
                   if user_id in members and not (isinstance(created, (int, float)) and created >= PUBLIC_SINCE_MS)}
    if not members:
        return []
    cursor.execute("SELECT user_id, key, value FROM doc.user_setting "
                   "WHERE key = 'profile_public_notice_seen' AND user_id = ANY(?)",
                   [list(members)])
    for user_id, _key, value in cursor.fetchall():
        if value == "yes":
            unconfirmed.discard(user_id)
    urls = []
    for user_id, (handle, updated) in members.items():
        if user_id in unconfirmed:
            continue
        # Crate returns timestamps as epoch milliseconds.
        lastmod = date.fromtimestamp(updated / 1000) if isinstance(updated, (int, float)) and updated > 0 else None
        urls.append((f"{BASE_URL}/u/{handle}", lastmod))
    return sorted(urls)
