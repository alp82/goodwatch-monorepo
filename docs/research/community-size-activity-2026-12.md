# GoodWatch community: size and activity (2026-12)

Measured **2026-12-11**, all read-only. Purpose: size community features (activity feeds, following, taste neighbors, comments, achievements). Updates the 2026-11-15 baseline of the `/stats` data inventory (`docs/research/stats-page/data-inventory.md`, on the `prototype/stats-page` branch only) (861 accounts, 294 scorers, 94 handles, 5 public share lists) and roadmap #52 (about 15 members active in 30 days, 2026-10-11).

Sources:

- **Production CrateDB** (`doc.*`): single `SELECT`/`WITH` statements through a local helper that refuses anything else (same guard as `~/.cache/gw-epaudit/ro-proxy.mjs`). Member tables read with the app user; `auth_*` tables need the admin user (the app user reports them as unknown relation), still `SELECT` only. Nothing was written.
- **Google Search Console** via `goodwatch-webapp/scripts/gsc.py query` (read-only scope).
- **PostHog** project 24375 via the PostHog MCP (OAuth, through `codex exec` with a read-only brief; Claude Code has no PostHog tool in this session). See section 4.

Internal accounts: the two ids in `INTERNAL_USER_IDS` (`goodwatch-webapp/app/telemetry/product-events.ts:176`) are excluded wherever a query says `NOT IN <internal>`. Their values are not reproduced here.

## Headline

| Fact | Value | 2026-11-15 baseline |
|---|---:|---:|
| Accounts, not deleted | 967 (1,124 incl. deleted) | 861 |
| Members who wrote anything (score, Wishlist, watch, watch state, episode score) in the last 30 days (11-11..12-10) | **68** | ~15 (roadmap #52, 10-11) |
| ...of those, active on 2+ distinct days / 4+ / 8+ | **25 / 12 / 6** | — |
| Weekly active members (writes), last 8 weeks | 19-29, median ~24 | — |
| Signed-in (identified) visitors, PostHog: last 30 days / WAU / mean DAU | **138 / 47-50 / ~11** | — |
| ...of the 138, on 2+ / 4+ / 8+ days | **42 / 21 / 9** | — |
| Share of pageviews from signed-in members (ordinary weeks 11-16..12-06; 90-day overall) | 15-22% (6.7%) | — |
| Profile pageviews / viewers / from signed-in, 90 days | 941 / 106 / 97% | — |
| Share-list pageviews, 90 days | 22 | — |
| `/stats` pageviews, 90 days | 15 | — |
| Members with an unexpired sign-in session | 253 | — |
| Members with at least one score | 331 (329 excl. internal) | 294 |
| Members with 10+ / 50+ / 200+ scores | 227 / 96 / 35 | — |
| Member pairs sharing 10+ / 50+ scored titles | 7,561 / 913 | — |
| Members with at least one taste neighbor at 10+ / 50+ co-scored titles | 187 / 67 | — |
| Non-empty reviews (`user_score.review`) | **4, by 2 members** | — |
| Public profiles (handles) | 159 | 94 |
| Members who changed profile visibility | 12 (9 all-public, 3 all-private); default is all public | — |
| Share lists live | 13 (11 public by 4 members, 1 unlisted, 1 private) | 7 (5 public) |
| Discord accounts linked | 8 | — |
| Members using MCP write tools (per month, Oct/Nov/Dec-to-date) | 4 / 8 / 6 | — |
| Google clicks / impressions, 90 days | 191 / 4,136, all on the home page | — |

## 1. Accounts and signups (Crate)

Signups per Monday week, from `auth_user.created_at`; "any write" = the account has ever written to `user_score`, `user_wishlist`, `user_watch_log`, `user_watch_state` or `user_episode_score`; "10+ scores" = has at least 10 rows in `user_score`. Not-deleted accounts only.

| Week | Signups | Any write | 10+ scores |
|---|---:|---:|---:|
| 2026-09-14 | 5 | 3 | 0 |
| 2026-09-21 | 117 | 5 | 3 |
| 2026-09-28 | 85 | 6 | 3 |
| 2026-10-05 | 71 | 0 | 0 |
| 2026-10-12 | 22 | 9 | 5 |
| 2026-10-19 | 19 | 13 | 9 |
| 2026-10-26 | 25 | 16 | 11 |
| 2026-11-02 | 39 | 21 | 16 |
| 2026-11-09 | 35 | 11 | 6 |
| 2026-11-16 | 33 | 13 | 7 |
| 2026-11-23 | 32 | 12 | 6 |
| 2026-11-30 | 27 | 8 | 6 |
| 2026-12-07 (partial, to 12-11) | 23 | 12 | 10 |

```sql
WITH a AS (SELECT DISTINCT user_id FROM (<activity union>) x),
     sc AS (SELECT user_id, count(*) n FROM doc.user_score GROUP BY 1)
SELECT date_format('%Y-%m-%d', date_trunc('week', u.created_at)) wk, count(*) signups,
  count(*) FILTER (WHERE u.id IN (SELECT user_id FROM a)) any_write,
  count(*) FILTER (WHERE u.id IN (SELECT user_id FROM sc WHERE n >= 10)) scored10
FROM doc.auth_user u WHERE u.created_at >= '2026-09-14' AND (u.deleted = false OR u.deleted IS NULL)
GROUP BY 1 ORDER BY 1
```

`<activity union>` throughout this file:

```sql
SELECT user_id, updated_at AS ts FROM doc.user_score
UNION ALL SELECT user_id, coalesce(updated_at, created_at) FROM doc.user_wishlist
UNION ALL SELECT user_id, created_at FROM doc.user_watch_log
UNION ALL SELECT user_id, updated_at FROM doc.user_watch_state
UNION ALL SELECT user_id, updated_at FROM doc.user_episode_score
```

Monthly signups (`SELECT date_format('%Y-%m', created_at), count(*) FROM doc.auth_user GROUP BY 1`): 2025 averaged ~14/month; 2026-09 176, 2026-10 174, 2026-11 143, 2026-12 49 to date. 157 rows have no `created_at`.

- **The 2026-09-21..10-11 burst (273 signups, 11 ever wrote anything, 0 of 71 in the week of 10-05) is not organic member growth.** Its timing matches the viral-spike benchmark work (#237, 2026-10-03..05) and the Better Auth landing; it could be load-test or bot signups. `auth_user.payload` is encrypted, so emails and verification state cannot be checked by SQL. Treat it as noise.
- Since mid-October the steady rate is **~20-40 signups per week, of which ~35-55% write something and ~25-40% reach 10 scores**. Of 143 accounts created in the last 30 days, 52 wrote something in that window.
- Test accounts cannot be told apart by email, because `auth_user.payload` is ciphertext.

## 2. Member activity (Crate)

### 2.1 Weekly active members (writes)

Distinct members with any write that week (internal excluded). Scores use `updated_at`, so a re-score counts; imports count as activity at import time.

| Week | Active members | Scored | Wishlist | Watched / watch state | Score writes |
|---|---:|---:|---:|---:|---:|
| 2026-09-14 | 3 | 3 | 2 | 3 | 12 |
| 2026-09-21 | 5 | 4 | 2 | 4 | 81 |
| 2026-09-28 | 7 | 4 | 6 | 6 | 38 |
| 2026-10-05 | 3 | 3 | 1 | 2 | 484 |
| 2026-10-12 | 11 | 10 | 4 | 9 | 1,312 |
| 2026-10-19 | 19 | 18 | 7 | 19 | 446 |
| 2026-10-26 | 26 | 24 | 11 | 26 | 1,212 |
| 2026-11-02 | 29 | 24 | 13 | 25 | 3,517 |
| 2026-11-09 | 23 | 17 | 11 | 20 | 1,984 |
| 2026-11-16 | 24 | 22 | 12 | 24 | 945 |
| 2026-11-23 | 21 | 15 | 11 | 18 | 1,872 |
| 2026-11-30 | 26 | 24 | 10 | 25 | 1,369 |
| 2026-12-07 (partial) | 23 | 19 | 13 | 22 | 2,547 |

```sql
WITH a AS (
  SELECT user_id, updated_at AS ts, 'score' AS k FROM doc.user_score WHERE updated_at >= '2026-09-14'
  UNION ALL SELECT user_id, coalesce(updated_at, created_at), 'wish' FROM doc.user_wishlist WHERE coalesce(updated_at, created_at) >= '2026-09-14'
  UNION ALL SELECT user_id, created_at, 'watch' FROM doc.user_watch_log WHERE created_at >= '2026-09-14'
  UNION ALL SELECT user_id, updated_at, 'state' FROM doc.user_watch_state WHERE updated_at >= '2026-09-14'
  UNION ALL SELECT user_id, updated_at, 'epscore' FROM doc.user_episode_score WHERE updated_at >= '2026-09-14'
)
SELECT date_format('%Y-%m-%d', date_trunc('week', ts)) wk, count(DISTINCT user_id) members,
  count(DISTINCT CASE WHEN k='score' THEN user_id END) scorers,
  count(DISTINCT CASE WHEN k='wish' THEN user_id END) wishlisters,
  count(DISTINCT CASE WHEN k IN ('watch','state') THEN user_id END) watchers,
  count(*) FILTER (WHERE k='score') score_writes
FROM a WHERE user_id NOT IN <internal> GROUP BY 1 ORDER BY 1
```

### 2.2 30-day windows and returning members

| 30-day window | Members with a write |
|---|---:|
| 2026-09-12..10-11 | 16 |
| 2026-10-12..11-10 | 74 |
| 2026-11-11..12-10 | 68 |

`WITH a AS (<activity union>) SELECT count(DISTINCT user_id) FROM a WHERE ts >= '<from>' AND ts < '<to>' AND user_id NOT IN <internal>`

Last 30 days (11-11..12-10), by distinct active days (UTC):

| Active days | Members |
|---|---:|
| exactly 1 | 43 |
| 2+ | 25 |
| 4+ | 12 |
| 8+ | 6 |

```sql
WITH a AS (<activity union>),
d AS (SELECT user_id, count(DISTINCT date_trunc('day', ts)) days FROM a
      WHERE ts >= '2026-11-11' AND ts < '2026-12-11' AND user_id NOT IN <internal> GROUP BY 1)
SELECT count(*), count(*) FILTER (WHERE days >= 2), count(*) FILTER (WHERE days >= 4),
       count(*) FILTER (WHERE days >= 8), count(*) FILTER (WHERE days = 1) FROM d
```

**Reading:** the community grew about 4-5x since the roadmap's ~15 (Sep window 16 by this definition), but the core that comes back on several days is **~25 members a month, ~12 regulars, ~6 heavy users**. Most monthly actives are one-day onboarding sessions.

### 2.3 Sign-ins (Better Auth sessions)

Sessions start at the Better Auth cutover (2026-10-16); `lookup['userId']` excludes internal.

| Week | New sessions | Members |
|---|---:|---:|
| 2026-10-12 (from 10-16) | 7 | 7 |
| 2026-10-19 | 36 | 26 |
| 2026-10-26 | 35 | 31 |
| 2026-11-02 | 47 | 41 |
| 2026-11-09 | 62 | 43 |
| 2026-11-16 | 44 | 37 |
| 2026-11-23 | 40 | 37 |
| 2026-11-30 | 35 | 31 |
| 2026-12-07 (partial) | 29 | 24 |

`SELECT date_format('%Y-%m-%d', date_trunc('week', created_at)), count(*), count(DISTINCT lookup['userId']) FROM doc.auth_session WHERE created_at >= '2026-09-14' AND lookup['userId'] NOT IN <internal> GROUP BY 1 ORDER BY 1`

Unexpired sessions: 335 for **253 members** (`... WHERE expires_at > now()`). A new session is a sign-in on a new device/browser or after expiry, so it undercounts visits by members who stay signed in; PostHog (section 4) is the better visit measure.

### 2.4 Volume and imports

| Month | Scores created | Members | Imports | Members importing | Items added by imports |
|---|---:|---:|---:|---:|---:|
| 2026-09 | 188 | 13 | 0 | 0 | 0 |
| 2026-10 | 3,384 | 45 | 8 | 5 | 11,338 |
| 2026-11 | 8,518 | 55 | 28 | 12 | 26,509 |
| 2026-12 (to 11th) | 3,806 | 34 | 13 | 5 | 2,731 |

`SELECT date_format('%Y-%m', created_at), count(*), count(DISTINCT user_id) FROM doc.user_score WHERE created_at >= '2026-07-01' AND user_id NOT IN <internal> GROUP BY 1`; `SELECT date_format('%Y-%m', created_at), count(*), count(DISTINCT user_id), sum(added) FROM doc.user_import WHERE created_at >= '2026-09-01' AND user_id NOT IN <internal> GROUP BY 1`. Score volume is dominated by imports; it says little about engagement.

## 3. Taste-neighbor, comment and profile readiness (Crate)

### 3.1 Scores per member

| Members with ... scores | All | Excl. internal |
|---|---:|---:|
| 1+ | 331 | 329 |
| 10+ | 227 | 225 |
| 20+ | 166 | — |
| 50+ | 96 | 95 |
| 100+ | 55 | — |
| 200+ | 35 | 34 |
| 500+ | 7 | — |

Median member: 19 scores. Total 24,232 scores (23,202 excl. internal).

`WITH c AS (SELECT user_id, count(*) n FROM doc.user_score GROUP BY 1) SELECT count(*), count(*) FILTER (WHERE n>=10), ..., sum(n), percentile(n, 0.5) FROM c`

### 3.2 Co-scored pairs (taste neighbors)

Pairs of distinct members (internal excluded) by number of titles both scored (same `tmdb_id` + `media_type`):

| Shared titles | Pairs |
|---|---:|
| 1+ | 27,215 |
| 10+ | 7,561 |
| 20+ | 3,739 |
| 50+ | 913 |
| 100+ | 153 |
| max | 378 |

```sql
WITH p AS (
  SELECT a.user_id ua, b.user_id ub, count(*) n
  FROM doc.user_score a JOIN doc.user_score b
    ON a.tmdb_id = b.tmdb_id AND a.media_type = b.media_type AND a.user_id < b.user_id
  WHERE a.user_id NOT IN <internal> AND b.user_id NOT IN <internal>
  GROUP BY 1, 2)
SELECT count(*), count(*) FILTER (WHERE n >= 10), count(*) FILTER (WHERE n >= 20),
       count(*) FILTER (WHERE n >= 50), count(*) FILTER (WHERE n >= 100), max(n) FROM p
```

Per member (same join with `a.user_id <> b.user_id`, grouped by member):

| Members who have ... | Count |
|---|---:|
| 1+ neighbor at 10+ shared titles | 187 |
| 5+ neighbors at 10+ | 176 |
| 20+ neighbors at 10+ | 160 |
| 1+ neighbor at 50+ shared titles | 67 |
| 5+ neighbors at 50+ | 55 |

Median neighbors at 10+ (among the 187): ~81. **Taste neighbors are feasible for ~190 members at a loose bar (10 shared) and ~55-67 at a strict bar (50 shared).** Most of these are not active in a given month (68).

### 3.3 Title overlap (comments, "members who scored this")

| Titles scored by ... members | All time | Scored in last 30 days |
|---|---:|---:|
| 1+ | 6,931 | 4,177 |
| 2+ | 2,381 | 1,238 |
| 5+ | 834 | 302 |
| 10+ | 457 | — |
| 25+ | 171 | — |
| max | 119 | 25 |

`WITH t AS (SELECT tmdb_id, media_type, count(*) n FROM doc.user_score WHERE user_id NOT IN <internal> GROUP BY 1,2) SELECT count(*), count(*) FILTER (WHERE n>=2), ...`; the 30-day column uses `count(DISTINCT user_id)` with `updated_at >= '2026-11-11'`.

### 3.4 Reviews

`SELECT count(*) FILTER (WHERE review IS NOT NULL AND trim(review) <> ''), count(DISTINCT CASE WHEN review IS NOT NULL AND trim(review) <> '' THEN user_id END) FROM doc.user_score` → **4 reviews by 2 members** (1 in 2026-09, 3 in 2026-11; neither member is internal). Written opinions are essentially absent today.

### 3.5 Profiles, visibility, lists, Discord

| Fact | Value | Query |
|---|---:|---|
| Profiles (handles), all live | 159 (67 created since 11-15) | `SELECT count(*), count(*) FILTER (WHERE deleted_at IS NULL), count(*) FILTER (WHERE created_at >= '2026-11-15') FROM doc.user_profile` |
| ...with 10+ / 50+ scores | 78 / 54 | `user_profile LEFT JOIN (scores per member)` |
| Members with a `profile_visibility` setting | 12: 9 everything `everyone`, 3 everything `me`. Nobody uses `members` or mixes parts. Everyone else gets the default, all `everyone` (`goodwatch-webapp/app/domain/profile.ts:25`) | `SELECT value, count(*) FROM doc.user_setting WHERE key = 'profile_visibility' GROUP BY 1` |
| Profile-customising settings (bio, cover, avatar, links) | 12 members each | `SELECT key, count(*) FROM doc.user_setting GROUP BY 1` |
| Share lists live | 13: public 11 (4 members), unlisted 1, private 1 | `SELECT visibility, count(*), count(DISTINCT user_id) FROM doc.user_list WHERE deleted_at IS NULL GROUP BY 1` |
| Discord links | 8 (all live) | `SELECT count(*), count(*) FILTER (WHERE deleted_at IS NULL), count(DISTINCT user_id) FROM doc.user_discord_link` |
| MCP write actions per month | Oct 63 (4 members), Nov 147 (8), Dec 30 (6) | `SELECT date_format('%Y-%m', created_at), count(*), count(DISTINCT user_id) FROM doc.user_mcp_action WHERE created_at >= '2026-09-01' GROUP BY 1` |

### 3.6 YepWatch rooms

Rooms by week of first participant join (`yepwatch_room.started_at` is NULL for 516 of 562 rooms; rooms expire, so history is truncated):

| Week | Rooms | 2+ participants | Member seats |
|---|---:|---:|---:|
| 2026-11-09 | 504 | 455 | 402 |
| 2026-11-16 | 37 | 17 | 26 |
| 2026-11-23 | 15 | 4 | 5 |
| 2026-11-30 | 4 | 0 | 0 |
| 2026-12-07 | 2 | 0 | 1 |

`WITH pc AS (SELECT room_id, min(joined_at) t, count(DISTINCT participant_id) n, count(DISTINCT member_user_id) mem FROM doc.yepwatch_participant GROUP BY 1) SELECT date_format('%Y-%m-%d', date_trunc('week', t::timestamp)), count(*), count(*) FILTER (WHERE n >= 2), sum(mem) FROM pc GROUP BY 1`

The 11-09 week is almost certainly E2E/eval traffic (see the data-inventory caveat). Real multi-person rooms in the last three weeks: **4, then 0, 0**.

## 4. PostHog (signed-in vs anonymous traffic)

Measured 2026-12-11 by Codex (gpt-6.1-sol) through the PostHog MCP `execute-sql`, read-only (nothing created or changed). Window 2026-09-12 00:00 to 2026-12-11 00:00 Europe/Berlin, Monday weeks (first and last partial).

**Filters on every query:** `NOT properties.$virt_is_bot`; the project's four configured test-account keep-conditions (hostname regex, 10 IPs, 4 event user ids, 2 person user ids; values omitted), passed as structured filters with `filterTestAccounts: false`; and `properties.$host = 'goodwatch.app'` (355,810 events; 4,858 hostless, 1,389 on other hosts dropped).

**Identified** = the event's `person_id` belongs to a `persons` row with `is_identified = true` (current status: a member's pre-sign-in browsing on the same browser counts as identified). UUID-shaped `distinct_id` was rejected as a member signal: 144,238 anonymous persons have UUID-shaped ids.

Every query below is prefixed with this CTE:

```sql
WITH filtered AS (
  SELECT timestamp,
    toDate(toTimeZone(timestamp, 'Europe/Berlin')) AS day,
    toStartOfWeek(toTimeZone(timestamp, 'Europe/Berlin'), 1) AS week,
    event, person_id, distinct_id,
    coalesce(properties.$pathname, '') AS path,
    person_id IN (SELECT id FROM persons WHERE is_identified = true) AS identified
  FROM events
  WHERE timestamp >= toDateTime('2026-09-12 00:00:00', 'Europe/Berlin')
    AND timestamp <  toDateTime('2026-12-11 00:00:00', 'Europe/Berlin')
    AND NOT properties.$virt_is_bot
    AND {filters}                       -- configured test-account conditions
    AND properties.$host = 'goodwatch.app')
```

### 4.1 Weekly active persons and pageviews

| Week | WAU identified | WAU anonymous | `$pageview` | Identified pageviews | Identified share |
|---|---:|---:|---:|---:|---:|
| 2026-09-07* | 1 | 255 | 269 | 5 | 1.9% |
| 2026-09-14 | 4 | 1,312 | 1,380 | 11 | 0.8% |
| 2026-09-21 | 8 | 1,970 | 1,980 | 47 | 2.4% |
| 2026-09-28 | 13 | 5,420 | 5,608 | 44 | 0.8% |
| 2026-10-05 | 7 | 6,798 | 7,941 | 48 | 0.6% |
| 2026-10-12 | 16 | 209 | 581 | 184 | 31.7% |
| 2026-10-19 | 25 | 3,523 | 5,084 | 1,330 | 26.2% |
| 2026-10-26 | 40 | 21,691 | 23,826 | 1,711 | 7.2% |
| 2026-11-02 | 40 | 21,609 | 24,188 | 1,854 | 7.7% |
| 2026-11-09 | 48 | 66,394 | 68,773 | 1,727 | 2.5% |
| 2026-11-16 | 50 | 3,365 | 6,136 | 1,153 | 18.8% |
| 2026-11-23 | 50 | 3,773 | 5,504 | 1,206 | 21.9% |
| 2026-11-30 | 47 | 5,361 | 7,671 | 1,168 | 15.2% |
| 2026-12-07* | 25 | 2,711 | 3,622 | 346 | 9.6% |
| **90 days** | **223** | 143,468 (pageview persons) | **162,563** | **10,834** | **6.7%** |

```sql
SELECT week, uniqExactIf(person_id, identified), uniqExactIf(person_id, NOT identified),
  countIf(event = '$pageview'), countIf(event = '$pageview' AND identified)
FROM filtered GROUP BY week ORDER BY week
```

Anonymous traffic is spiky: the 10-26..11-09 weeks (up to 66k anonymous persons, ~9.5k a day) are a traffic burst with few members in it; the week of 10-12 is almost empty (581 pageviews), which looks like a capture gap around the Better Auth cutover. In ordinary weeks (11-16..12-06) **members produce 15-22% of pageviews**.

### 4.2 DAU and 30-day MAU

Identified mean DAU per week: 0.6-3.3 in September, 5.6 (10-19), 10.3 (10-26), 10.4, 12.3, 11.9, 11.3, 11.1, 9.5 (12-07 partial); medians within ±1. Anonymous mean DAU in quiet weeks 480-770.

| 30-day period | Identified persons | Anonymous persons |
|---|---:|---:|
| 2026-09-12..10-11 | 22 | 15,743 |
| 2026-10-12..11-10 | 99 | 83,605 |
| 2026-11-11..12-10 | **138** | 44,949 |

```sql
-- DAU: per day uniqExactIf(person_id, identified) / NOT identified, then mean and median per week
-- MAU:
SELECT multiIf(day < toDate('2026-10-12'), 'p1', day < toDate('2026-11-11'), 'p2', 'p3') AS period,
  uniqExactIf(person_id, identified), uniqExactIf(person_id, NOT identified)
FROM filtered GROUP BY period
```

### 4.3 Returning identified members (11-11..12-10)

| Berlin days with any event | Persons | Share of 138 |
|---|---:|---:|
| exactly 1 | 96 | 70% |
| 2+ | **42** | 30% |
| 4+ | **21** | 15% |
| 8+ | **9** | 7% |

```sql
SELECT countIf(days = 1), countIf(days >= 2), countIf(days >= 4), countIf(days >= 8), count()
FROM (SELECT person_id, uniqExact(day) AS days FROM filtered
      WHERE day >= toDate('2026-11-11') AND identified GROUP BY person_id)
```

Compared with Crate writes (68 / 25 / 12 / 6), visiting members are about 2x writing members; the ratio holds at every frequency.

### 4.4 Signups

`account created` and `sign in succeeded` are server-side events without `$host`, so the production-host filter removes all of them (see caveats); use Crate section 1 for signups. Fallback, first identification signal in the window among identified persons per week: 10, 19, 26, 28, 27, 25, 27, 24 from 10-12 to 11-30, 13 for the partial 12-07 week. That is new or newly seen members and roughly matches Crate's activated signups plus returning members.

### 4.5 Public profiles, share lists, `/stats`

| Metric (90 days) | Value |
|---|---:|
| Profile pageviews (`^/u/[^/]+`) | **941** |
| Unique viewing persons | **106** |
| Pageviews from identified persons | 915 (**97%**) |
| Distinct profiles viewed | 87 |
| Share-list pageviews (`/u/{h}/lists/{slug}`) | **22** (10 in the week of 09-21, 7 in 09-28, then 0-2 a week) |
| Compare/match pages | 0 (no such route had views) |
| `/stats*` pageviews | 15 by ~10 persons, all 11-16..12-06 |
| Self-views | not detectable (no handle person property) |

Weekly profile pageviews (all `/u/*` shapes) / persons on the profile root `/u/{h}`: 10-19 165/3, 10-26 203/14, 11-02 220/22, 11-09 99/16, 11-16 87/15, 11-23 45/14, 11-30 60/17, 12-07* 43/8. Root `/u/{h}` and `/u/{h}/scores` take ~80%; `/stats`, `/tropes`, `/taste`, `/wishlist` subpages a few views each. The 10-19 week is 3 persons, likely launch testing.

```sql
SELECT week,
  multiIf(match(path, '^/u/[^/]+/?$'), '/u/{h}', match(path, '^/u/[^/]+/stats'), '/u/{h}/stats...',
          match(path, '^/u/[^/]+/lists/[^/]+'), '/u/{h}/lists/{slug}',
          match(lower(path), 'compare|match'), '/u/{h}/compare-or-match...',
          concat('/u/{h}/', extract(path, '^/u/[^/]+/([^/]+)'))) AS shape,
  count(), uniqExact(person_id), countIf(identified), uniqExact(extract(path, '^/u/([^/]+)'))
FROM filtered WHERE event = '$pageview' AND match(path, '^/u/[^/]+')
GROUP BY week, shape ORDER BY week, shape
-- /stats: countIf(event = '$pageview' AND startsWith(path, '/stats')) per week
```

**Profiles are a members-only surface today:** almost no anonymous visitor reaches one (26 anonymous pageviews in 90 days), and ~15-20 members a week look at profiles, likely mostly their own.

### 4.6 YepWatch, Discord, MCP

- **YepWatch:** no pageviews on paths matching `yepwatch|rooms?|^/r/` and no room-named events on goodwatch.app. YepWatch is a separate app and does not report to this project under the production host (Crate 3.6 is the only usage signal).
- **Discord bot:** no Discord-named events or user agents. 17 properties mention "discord" (links, referrers, page text, e.g. a Discord link in the footer); 18-25 persons a week hit such events since 11-09. Not bot traffic.
- **MCP:** `$mcp_tool_call`, `$mcp_tools_list`, `$mcp_initialize` etc. exist in the taxonomy but carry no `$host`, so the filter removes them. Crate `user_mcp_action` (section 3.5) has the write side: 4-8 members a month.

### 4.7 Product actions (browser events, 90 days)

| Event | Events | Persons | Identified events | Identified persons |
|---|---:|---:|---:|---:|
| title opened | 6,343 | 690 | 4,481 | 110 |
| availability checked | 10,549 | — | — | — |
| discovery results shown | 7,434 | — | — | — |
| rating saved | 627 | 173 | 109 | 16 |
| taste quiz completed | 475 | 50 | 458 | 40 |
| taste quiz started | 302 | 90 | 270 | 65 |
| title skipped | 395 | 10 | 71 | 3 |
| rating cleared | 193 | 86 | 13 | 7 |
| want to see added | 101 | 80 | 4 | 4 |
| want to see removed | 60 | 46 | 1 | 1 |
| not interested added | 5 | 5 | 2 | 2 |
| review saved, watch logged, watch state changed, list saved, import started/completed, settings changed, favorite added | 0 | 0 | 0 | 0 |

```sql
SELECT event, count(), uniqExact(person_id), countIf(identified), uniqExactIf(person_id, identified)
FROM filtered WHERE event IN ('rating saved', 'rating cleared', 'review saved', 'want to see added', ...)
GROUP BY event ORDER BY 2 DESC
```

Most `rating saved` / `want to see added` events come from **anonymous guests** (guest ratings before sign-up): 157 of 173 rating persons and 76 of 80 Wishlist persons are not identified. The zero rows are server-side events filtered out by the host condition, not absent behaviour; Crate section 2 measures member writes directly.

### 4.8 PostHog caveats

- Server-side events (account, sign-in, watch, import, list, MCP) lack `$host` and are excluded; their zeros mean nothing. A rerun without the host filter, restricted to those event names, would recover them.
- "Identified" is current person status, not signed-in at capture time.
- Anonymous person counts are inflated by storage resets, devices and undetected bots; the 10-26..11-09 burst should not be read as audience.
- Ingestion may still change the last days; distinct counts must not be summed across weeks.

## 5. Google Search Console

Property `sc-domain:goodwatch.app`, 2026-09-11..12-10 (data through 12-09).

| Week (Mon) | Clicks | Impressions |
|---|---:|---:|
| 2026-09-07 (partial) | 2 | 29 |
| 2026-09-14 | 2 | 75 |
| 2026-09-21 | 7 | 106 |
| 2026-09-28 | 5 | 131 |
| 2026-10-05 | 3 | 147 |
| 2026-10-12 | 5 | 205 |
| 2026-10-19 | 15 | 342 |
| 2026-10-26 | 8 | 175 |
| 2026-11-02 | 52 | 612 |
| 2026-11-09 | 39 | 755 |
| 2026-11-16 | 9 | 237 |
| 2026-11-23 | 1 | 46 |
| 2026-11-30 | 38 | 1,008 |
| 2026-12-07 (partial) | 5 | 268 |
| **Total** | **191** | **4,136** |

`uv run gsc.py query '{"startDate":"2026-09-11","endDate":"2026-12-10","dimensions":["date"],"rowLimit":200}'`, summed per Monday week.

- **Pages:** `dimensions:["page"]` returns 7 URLs. The home page (`https://goodwatch.app/`) has all 191 clicks and 4,132 impressions; `/discover`, `/movies`, `/shows`, `/taste` 2 impressions each. **No `/u/*` profile, share-list or `/stats` URL got a single impression.** Consistent with the SEO indexing finding that only the home page is indexed.
- **Queries:** 94 queries with data (143 clicks, 3,314 impressions; the rest is anonymised). Nearly all are brand or brand-confusion queries: "goodwatch app" 81 clicks / 1,554 impressions, "goodwatch" 21/439, "good watch app" 15/353, "goodwatch tv" 9/215, "goodwatch tv subscription", "how much is goodwatch subscription" (people looking for a different paid "GoodWatch TV" product).
- **Social intent:** none to speak of. Matching `letterboxd|tv time|trakt|alternative|friend|social|taste|match|review|community|share|list|profile|follow|track` finds only "metacritic alternative(s)" (1 click, 6 impressions), "goodwatch reviews"/"goodwatch tv reviews" (10 impressions, about the product, not member reviews), "alternative", "review" (1 each). No "letterboxd alternative", "tv time alternative", "taste match" or "friends" queries.

## 6. Caveats

- **Activity = writes.** Members who only browse, read their profile or use For you without scoring are invisible to sections 2.1-2.2; PostHog covers visits. `user_score.updated_at` and `user_watch_state.updated_at` can also be touched by app-side migrations; no week shows a suspicious all-member bump.
- **Imports inflate volume**, not member counts. A member importing 2,000 TV Time rows counts once.
- **Days are UTC** in Crate queries; PostHog uses Europe/Berlin.
- **Test accounts:** only the two internal ids are excluded. The 2026-09-21..10-11 signup burst (section 1) and the 2026-11-09 YepWatch room burst look like test or bot traffic and are left in the raw tables; read around them.
- **`count(DISTINCT ...)` in CrateDB is exact** for these sizes.
- **Pair counts** use `user_score` only (whole movies and shows). Watch-state "seen" overlap would give more pairs but no taste signal.
- **Search Console** anonymises rare queries; with 143 of 191 clicks attributed, small social queries could hide in the remainder.

## 7. What this means for community features

- **Activity feed / following:** ~24 weekly and ~68 monthly writing members (~50 weekly and ~138 monthly signed-in visitors), ~25 who write on 2+ days. A feed of "people you follow" would be empty for almost everyone; a global "recent community activity" feed would get ~3-4 writing members per day, seen by ~11 signed-in members a day.
- **Taste neighbors:** the strongest case. ~190 members have neighbors at 10+ shared titles and ~55-67 at 50+. Works as a passive feature (computed, no social graph needed).
- **Comments / reviews:** 4 reviews from 2 members, 457 titles with 10+ member scores. No base for comment threads yet.
- **Achievements:** fit the ~225 members with 10+ scores and the import-heavy profiles; they do not need others to be active.
- **Public profiles / share lists as acquisition:** 159 profiles and 11 public lists exist, but Google shows none of them, 97% of profile views come from signed-in members, and share lists got 22 views in 90 days. They are not bringing anyone in yet.
