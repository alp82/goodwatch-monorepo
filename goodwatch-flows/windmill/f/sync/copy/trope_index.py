"""Reconcile one slice of the Browse trope index, then publish a complete Redis artifact."""
# extra_requirements:
# redis==5.2.1
# psycopg2-binary==2.9.11

import argparse
import base64
import gzip
import json
import re
import time
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from hashlib import blake2b, sha256
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

from f.sync.copy import trope_index_format as fmt
from f.sync.copy.trope_index_pages import PAGES

PREFIX = "trope-index"
CURRENT_KEY = f"{{{PREFIX}}}:current"
LOCK_KEY = f"{{{PREFIX}}}:lock"
SWEEP_ANCHOR = f"{{{PREFIX}}}:last-publication:v2"
CHECKPOINT = f"{PREFIX}:checkpoint:v2"
CHECKPOINT_TTL = 90 * 24 * 60 * 60
BUCKETS = 1024
TV_TROPES = "https://tvtropes.org/pmwiki/pmwiki.php/Main/"
URL_BATCH = 48
PAGE = 1_000
TITLE_PAGE = 400
DESCRIPTION_BATCH = 8
DESCRIPTION_CHARS = 32_768
# The opening's paragraph comes first in a description document (blocks lead its sorted keys): a prefix holds it.
DOC_CHARS = 8_192
CHUNK_BYTES = 1024 * 1024
MAX_CHUNKS = 32
LOCK_SECONDS = 1_800  # Longer than the Windmill hard timeout.
MEMBER_BUDGET = 620_000
HEAD_BUDGET = 200_000
ROW_BUDGET = 1_250_000
STATEMENT_BUDGET = 1_600
BYTE_BUDGET = 128 * CHUNK_BYTES
CRATE_SECONDS = 600
PAUSE = 0.25
SLOW = 1.5
STATEMENT_TIMEOUT_MS = 4_000
HEALTH_SQL = "SELECT DISTINCT health FROM sys.health"
# One API call for both the ownership check and the pointer change (same cluster slot).
SWITCH = """
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[2])
redis.call('SET', KEYS[3], ARGV[2], 'EX', ARGV[3])
return 1
"""
UNLOCK = """
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
"""


class BudgetSpent(Exception):
    pass


class ShrinkRefused(ValueError):
    pass


class CheckpointMissing(RuntimeError):
    pass


class Reads:
    def __init__(self, select, *, sleep=time.sleep, clock=time.monotonic):
        self.select = select
        self.sleep = sleep
        self.clock = clock
        self.started = clock()
        self.statements = self.rows = self.member_rows = self.head_rows = 0
        self.bytes = self.slow = self.slow_total = 0
        self.next_health = 0

    def query(self, sql, args=(), *, counter=None):
        if (self.statements >= STATEMENT_BUDGET or self.rows >= ROW_BUDGET
                or self.bytes >= BYTE_BUDGET):
            raise BudgetSpent()
        if self.statements:
            self.sleep(PAUSE if not self.slow else 2**self.slow)
        started = self.clock()
        if started - self.started >= CRATE_SECONDS:
            raise BudgetSpent()
        self.statements += 1
        rows = self.select(sql, args)
        elapsed = self.clock() - started
        self.rows += len(rows)
        if counter:
            setattr(self, counter, getattr(self, counter) + len(rows))
        self.bytes += len(json.dumps(rows, default=str, ensure_ascii=False).encode())
        self.slow = self.slow + 1 if elapsed >= SLOW else 0
        if self.slow:
            self.slow_total += 1
            print(f"Trope index Crate read took {elapsed:.2f}s ({self.slow} consecutive slow reads)", flush=True)
        if self.slow >= 3:
            raise RuntimeError("Trope index stopped after three consecutive slow Crate statements")
        if self.slow_total >= 5:
            raise RuntimeError("Trope index stopped after five slow Crate statements")
        return rows

    def health(self, *, force=False):
        if force or self.clock() >= self.next_health:
            if self.query(HEALTH_SQL) != [("GREEN",)]:
                raise RuntimeError("Trope index stopped because Crate health is not GREEN")
            self.next_health = self.clock() + 60

    def read(self, sql, args=(), *, counter=None):
        # Reserve a whole response, including the boundary row, before sending the SQL.
        if (counter == "head_rows" and self.head_rows + PAGE + 1 > HEAD_BUDGET
                or counter == "member_rows" and self.member_rows + PAGE + 1 > MEMBER_BUDGET):
            raise BudgetSpent()
        self.health()
        return self.query(sql, args, counter=counter)

    def report(self):
        return {"statements": self.statements, "rows": self.rows, "member_rows": self.member_rows,
                "head_rows": self.head_rows, "result_bytes_estimate": self.bytes,
                "slow_statements": self.slow_total,
                "seconds": round(self.clock() - self.started, 2), "peak_crate_concurrency": 1}


def packed(value):
    return gzip.compress(json.dumps(value, separators=(",", ":"), ensure_ascii=False,
                                    default=str).encode(), compresslevel=3, mtime=0)


def unpacked(blob):
    return json.loads(gzip.decompress(blob))


def groups(values, size):
    for start in range(0, len(values), size):
        yield values[start:start + size]


def load_inputs(raw):
    config = json.loads(gzip.decompress(base64.b64decode(raw.strip(), validate=True)))
    if (config["version"] != fmt.VERSION or not config["ids"]
            or len(config["ids"]) != len(set(config["ids"]))
            or any(not re.fullmatch(r"[A-Za-z0-9]+", id) for id in config["ids"])
            or any(type(config["baseline"].get(field)) is not int or config["baseline"][field] <= 0
                   for field in ("titles", "tropes"))):
        raise ValueError("Invalid trope index page manifest")
    if "directory" in config and config["directory"] != directory_hash(config["ids"]):
        raise ValueError("Invalid trope index page directory hash")
    return config


def directory_hash(ids):
    return sha256("\n".join(sorted(set(ids))).encode()).hexdigest()


def bucket_for(id):
    return int.from_bytes(sha256(id.encode()).digest()[:2], "big") % BUCKETS


def bucket_key(number):
    return f"{CHECKPOINT}:bucket:{number}"


def get_checkpoint(redis, key, default=None):
    raw = redis.get(key)
    return unpacked(raw) if raw is not None else default


def save_checkpoint(redis, key, value):
    redis.set(key, packed(value), ex=CHECKPOINT_TTL)


MEMBERS_SQL = """
SELECT url, media_tmdb_id, media_type, name,
       (updated_at IS NULL OR updated_at >= %s::timestamp with time zone) AS changed
FROM trope
WHERE url = ANY(%s) AND media_tmdb_id > %s
ORDER BY media_tmdb_id
LIMIT %s
"""
HEAD_PAGE_SQL = """
SELECT url, media_tmdb_id, media_type, name, substr(content, 1, 96)
FROM trope
WHERE url = ANY(%s) AND media_tmdb_id > %s
ORDER BY media_tmdb_id
LIMIT %s
"""
HEADS_SQL = """
SELECT url, media_tmdb_id, media_type, name, substr(content, 1, 96)
FROM trope
WHERE {}
LIMIT %s
"""
CATALOG_SQL = "SELECT url, description_hash FROM trope_catalog_page WHERE url = ANY(%s)"
DESCRIPTIONS_SQL = (
    f"SELECT url, description_hash, substr(description, 1, {DESCRIPTION_CHARS + 1}),"
    f" substr(description_doc, 1, {DOC_CHARS}) FROM trope_catalog_page WHERE url = ANY(%s)"
)
DOCS_SQL = f"SELECT url, substr(description_doc, 1, {DOC_CHARS}) FROM trope_catalog_page WHERE url = ANY(%s)"


def writeups(rows):
    by_title = defaultdict(dict)
    for url, id, media, name, value in rows:
        by_title[url, fmt.BASES[media] + id][name] = value
    return by_title


def member_signature(names):
    # Detect aliases added/deleted under the same title and URL, even with an old stamp.
    return blake2b("\0".join(sorted(names)).encode(), digest_size=8).digest()


def head_counts(rows, entities):
    plays = [fmt.writeup_play(head, entities) for head in rows.values()]
    return sum(play is not None for play in plays), sum(play not in (None, "straight") for play in plays)


def pack_members(members):
    keys = sorted(members)
    signatures, heads, bends = zip(*(members[key] for key in keys)) if keys else ((), (), ())
    return [keys, base64.b64encode(b"".join(signatures)).decode(), heads, bends]


def unpack_members(columns):
    keys, encoded, heads, bends = columns
    signatures = base64.b64decode(encoded)
    if len(signatures) != len(keys) * 8:
        raise ValueError("Invalid trope index membership checkpoint")
    return {key: (signatures[i * 8:(i + 1) * 8], head, bent)
            for i, (key, head, bent) in enumerate(zip(keys, heads, bends, strict=True))}


def changed_heads(reads, pending):
    ids_by_url = defaultdict(list)
    for url, key in pending:
        media = "show" if key >= fmt.SHOW else "movie"
        ids_by_url[url, media].append(key - fmt.BASES[media])
    # Each clause has IDs. In particular there is no empty array for the sparse or backdated case.
    where = " OR ".join("(url = %s AND media_type = %s AND media_tmdb_id = ANY(%s))"
                        for _ in ids_by_url)
    args = tuple(value for (url, media), ids in ids_by_url.items() for value in (url, media, ids))
    rows = reads.read(HEADS_SQL.format(where), (*args, PAGE + 1), counter="head_rows")
    if len(rows) > PAGE:
        raise RuntimeError("Trope membership grew past the page limit during the read")
    return writeups(rows)


def read_member_page(reads, urls, old, since, after, entities, heads_only):
    if heads_only:
        rows = reads.read(HEAD_PAGE_SQL, (urls, after, PAGE + 1), counter="head_rows")
    else:
        rows = reads.read(MEMBERS_SQL, (since, urls, after, PAGE + 1), counter="member_rows")
    more = len(rows) == PAGE + 1
    if more:
        edge = rows[-1][1]
        rows = [row for row in rows if row[1] < edge]
        if not rows:
            raise RuntimeError("Too many trope write-ups share a page boundary TMDB id")

    items = writeups(rows)
    signatures = {pair: member_signature(values) for pair, values in items.items()}
    members = {url: {} for url in urls}
    pending = {}
    for pair, values in items.items():
        url, key = pair
        signature = signatures[pair]
        previous = old[url].get(key)
        if heads_only:
            members[url][key] = (signature, *head_counts(values, entities))
        elif previous is not None and previous[0] == signature and not any(values.values()):
            members[url][key] = previous
        else:
            pending[pair] = values
    if pending:
        heads = changed_heads(reads, pending)
        for (url, key), metadata in pending.items():
            values = heads.get((url, key), {})
            if values.keys() != metadata.keys():
                raise RuntimeError("Trope membership changed during the read")
            members[url][key] = (signatures[url, key], *head_counts(values, entities))
    return members, rows[-1][1] if more else None


def read_openings(reads, urls, previous):
    """Per URL: (description hash, opening, its links). An unchanged description keeps what was read before."""
    openings = {}
    changed = []
    for url, fingerprint in reads.read(CATALOG_SQL, (urls,)):
        if fingerprint is not None and url in previous and previous[url][0] == fingerprint:
            openings[url] = previous[url]
        else:
            changed.append(url)
    for batch in groups(changed, DESCRIPTION_BATCH):
        for url, fingerprint, description, doc in reads.read(DESCRIPTIONS_SQL, (batch,)):
            truncated = description is not None and len(description.encode("utf-16-le")) // 2 > DESCRIPTION_CHARS
            opening = fmt.opening_of(description, truncated=truncated)
            openings[url] = (fingerprint, opening, fmt.opening_links(opening, doc, url[len(TV_TROPES):]))
    return openings


def relink(redis, reads, number, ids):
    """Adds the links to openings checkpointed before they were read (two-field entries), from the documents only."""
    key = bucket_key(number)
    complete = get_checkpoint(redis, key, {})
    stale = [id for id in ids if id in complete and len(complete[id]["opening"]) < 3]
    for batch in groups(stale, URL_BATCH):
        wanted = [id for id in batch if complete[id]["opening"][1]]
        docs = dict(reads.read(DOCS_SQL, ([TV_TROPES + id for id in wanted],))) if wanted else {}
        for id in batch:
            fingerprint, opening = complete[id]["opening"][:2]
            links = fmt.opening_links(opening, docs.get(TV_TROPES + id), id)
            complete[id]["opening"] = (fingerprint, opening, links)
        save_checkpoint(redis, key, complete)


def pending_ids(ids, complete, cycle, entities_hash):
    reclassify = []
    refresh = []
    new = []
    for id in ids:
        page = complete.get(id)
        if page is None:
            new.append(id)
        elif page["entities"] != entities_hash:
            reclassify.append(id)
        elif page["cycle"] != cycle:
            refresh.append(id)
    # New URLs have no timestamp; keep them from fanning out head reads for existing URLs.
    for subset, heads_only in ((reclassify, True), (refresh, False), (new, False)):
        if subset:
            return subset[:URL_BATCH], heads_only
    return [], False


def reconcile(redis, reads, number, ids, cycle, entities, entities_hash, now):
    key = bucket_key(number)
    complete = get_checkpoint(redis, key, {})
    work_key = f"{key}:work:{cycle}"
    work = get_checkpoint(redis, work_key)
    while True:
        targets, heads_only = pending_ids(ids, complete, cycle, entities_hash)
        if not targets:
            return
        if work and work["heads_only"] and not all(id in complete for id in work["ids"]):
            work = None  # The bucket was evicted; recover it with membership and openings.
        if not work:
            work = {"ids": targets, "heads_only": heads_only, "after": -1, "members": {},
                    "since": (now - timedelta(minutes=10)).isoformat(), "entities": entities_hash}
        elif work["entities"] != entities_hash:
            # Keep completed pages of this cursor. Reclassify the resulting bucket after it finishes.
            work["entities"] = None
        targets = work["ids"]
        urls = [TV_TROPES + id for id in targets]
        old = {
            url: (unpack_members(complete[id]["members"])
                  if not work["heads_only"] and complete.get(id, {}).get("entities") == entities_hash
                  else {})
            for id, url in zip(targets, urls)
        }
        since = min(complete.get(id, {}).get("since") or "1970-01-01" for id in targets)
        members = {url: unpack_members(work["members"][id]) if id in work["members"] else {}
                   for id, url in zip(targets, urls)}
        try:
            while work["after"] is not None:
                rows, after = read_member_page(reads, urls, old, since, work["after"], entities, work["heads_only"])
                for url in urls:
                    members[url].update(rows[url])
                work["after"] = after
            if work["heads_only"]:
                openings = {url: complete[id]["opening"] for id, url in zip(targets, urls)}
            else:
                previous = {url: complete[id]["opening"] for id, url in zip(targets, urls) if id in complete}
                openings = read_openings(reads, urls, previous)
        except Exception:
            work["members"] = {id: pack_members(members[url]) for id, url in zip(targets, urls)}
            save_checkpoint(redis, work_key, work)
            raise
        for id, url in zip(targets, urls):
            complete[id] = {
                "cycle": cycle, "entities": work["entities"], "since": work["since"],
                "members": pack_members(members[url]), "opening": openings.get(url, (None, None, [])),
            }
        # A directory edit never changes which bucket owns a surviving ID.
        save_checkpoint(redis, key, {id: complete[id] for id in ids if id in complete})
        redis.delete(work_key)
        work = None


def records(redis, buckets, cycle, entities_hash):
    for number, ids in buckets.items():
        complete = get_checkpoint(redis, bucket_key(number), {})
        for id in ids:
            page = complete.get(id, {})
            if page.get("cycle") != cycle or page["entities"] != entities_hash:
                raise CheckpointMissing(f"Missing trope index checkpoint for bucket {number}")
            keys, _, heads, bends = page["members"]
            opening = page["opening"]
            yield (id, opening[1], opening[2] if len(opening) > 2 else [],
                   dict(zip(keys, zip(heads, bends, strict=True), strict=True)))


def title_rows(reads, media, scores, *, after=None, through=None, ids=None):
    if ids is not None and not ids:
        return []
    release = "release_date" if media == "movie" else "first_air_date"
    voting = "goodwatch_overall_score_voting_count"
    where = f"tmdb_id > %s AND {voting} >= {fmt.MIN_VOTES}" if ids is None else "tmdb_id = ANY(%s)"
    args = [after if ids is None else ids]
    if through is not None:
        where += " AND tmdb_id <= %s"
        args.append(through)
    columns = ", ".join(f"fingerprint_scores['{score}']" for score in scores)
    sql = (
        f"SELECT tmdb_id, title, release_year, poster_path, {release}, {voting}, {columns}"
        f" FROM {media} WHERE {where} ORDER BY tmdb_id LIMIT %s"
    )
    return reads.read(sql, (*args, TITLE_PAGE))


def fact_page(redis, reads, cycle, media, scores, *, after=None, through=None, ids=None):
    batch = str(after) if ids is None else sha256(packed(ids)).hexdigest()
    key = f"{CHECKPOINT}:facts:{cycle}:{media}:{batch}"
    cached = get_checkpoint(redis, key)
    if cached is not None:
        return cached
    titles = []
    cursor = after
    while True:
        rows = title_rows(reads, media, scores, after=cursor, through=through, ids=ids)
        for id, title, year, poster, release, votes, *fingerprint in rows:
            if isinstance(release, datetime):
                if release.tzinfo is not None:
                    release = release.astimezone(timezone.utc)
                release = release.date()
            titles.append((id, title, year, poster, release.isoformat() if release else None,
                           votes or 0, fingerprint))
        next_id = rows[-1][0] if ids is None and len(rows) == TITLE_PAGE else None
        if through is None or next_id is None or next_id == through:
            break
        cursor = next_id
    page = {"next": through if through is not None else next_id, "rows": titles}
    save_checkpoint(redis, key, page)
    return page


def add_facts(facts, rows, media, scores, today):
    for id, name, year, poster, day, votes, fingerprint in rows:
        key = fmt.BASES[media] + id
        released = day is not None and date.fromisoformat(day) <= today
        facts[key] = fmt.Title(key, name, year, poster, released, votes,
                               {score: value for score, value in zip(scores, fingerprint, strict=True)
                                if value is not None})


def chunk_key(version, index):
    return f"{PREFIX}:artifact:{version}:{index}"


def publish(redis, blob, directory, token, baseline, previous, *, force):
    with gzip.GzipFile(fileobj=BytesIO(blob)) as stream:
        header = json.loads(stream.readline())
    if not force:
        for field in ("titles", "tropes"):
            minimum = previous[field] if previous else baseline[field]
            if header[field] * 100 < minimum * 95:
                raise ShrinkRefused(f"Trope index shrink guard: {field} {minimum} -> {header[field]}; "
                                    "completed sweep retained for force=true")
    chunks = list(groups(blob, CHUNK_BYTES))
    if len(chunks) > MAX_CHUNKS:
        raise ValueError("Trope index exceeds the Redis artifact size limit")
    version = uuid.uuid4().hex
    manifest = {
        "format": fmt.VERSION, "version": version, "chunks": len(chunks), "bytes": len(blob),
        "sha256": sha256(blob).hexdigest(), "titles": header["titles"], "tropes": header["tropes"],
        "previous": previous["version"] if previous else None,
        "built": header["built"], "directory": directory,
    }
    for i, chunk in enumerate(chunks):
        redis.set(chunk_key(version, i), chunk)
    reread = [redis.get(chunk_key(version, i)) for i in range(len(chunks))]
    if any(not chunk for chunk in reread):
        raise ValueError("Trope index is missing a Redis chunk")
    stored = b"".join(reread)
    if sha256(stored).hexdigest() != manifest["sha256"]:
        raise ValueError("Trope index Redis checksum mismatch")
    verified, _, _ = fmt.parse(stored)
    if any(verified[field] != manifest[field] for field in ("built", "titles", "tropes")):
        raise ValueError("Trope index Redis header mismatch")
    if not redis.eval(SWITCH, 3, LOCK_KEY, CURRENT_KEY, SWEEP_ANCHOR,
                      token, json.dumps(manifest), CHECKPOINT_TTL):
        raise RuntimeError("Trope index publisher lost the lock")
    return manifest


def redis_keys(redis, pattern):
    nodes = redis.get_primaries() if hasattr(redis, "get_primaries") else [None]
    for node in nodes:
        options = {"target_nodes": node} if node is not None else {}
        for raw in redis.scan_iter(match=pattern, count=1000, **options):
            yield raw.decode() if isinstance(raw, bytes) else raw


def prune(redis, manifest, cycle, ready_key):
    keep = {manifest["version"], manifest["previous"]}
    for key in redis_keys(redis, f"{PREFIX}:artifact:*"):
        if key.split(":")[2] not in keep:
            redis.delete(key)
    for key in redis_keys(redis, f"{CHECKPOINT}:facts:{cycle}:*"):
        redis.delete(key)
    redis.delete(ready_key)


def run(redis, reads, config, scores, now, *, force=False):
    token = uuid.uuid4().hex
    if not redis.set(LOCK_KEY, token, nx=True, ex=LOCK_SECONDS):
        return {"published": False, "reason": "another trope index run holds the lock"}
    try:
        return advance(redis, reads, config, scores, now, token, force=force)
    finally:
        redis.eval(UNLOCK, 1, LOCK_KEY, token)


def build_facts(redis, reads, cycle, scores, counts, today):
    facts = {}
    for media in fmt.BASES:
        # Keep the boundaries separately so a lost page can be re-read in its original range.
        # If this list is lost, the surviving page keys also carry each next boundary.
        plan_key = f"{CHECKPOINT}:facts:{cycle}:{media}:ranges"
        ranges = get_checkpoint(redis, plan_key, [])
        after = -1
        position = 0
        while True:
            through = ranges[position] if position < len(ranges) else None
            page = fact_page(redis, reads, cycle, media, scores, after=after, through=through)
            add_facts(facts, page["rows"], media, scores, today)
            after = page["next"]
            if position == len(ranges):
                ranges.append(after)
                save_checkpoint(redis, plan_key, ranges)
            elif ranges[position] != after:
                ranges[position] = after  # A refetched tail can gain enough rows to need a new page.
                save_checkpoint(redis, plan_key, ranges)
            if after is None:
                break
            position += 1

    # Lower-vote titles matter only if the well-known candidates don't fill a pickable quota.
    complete = Counter(t.kind for t in facts.values() if t.displayable and counts[t.key] >= fmt.MIN_TROPES)
    for kind, (media, base) in enumerate(fmt.BASES.items()):
        if complete[kind] >= fmt.PICK_LIMITS[kind]:
            continue
        needed = sorted(key - base for key, count in counts.items()
                        if base <= key < base + fmt.MOVIE and count >= fmt.MIN_TROPES and key not in facts)
        for ids in groups(needed, TITLE_PAGE):
            page = fact_page(redis, reads, cycle, media, scores, ids=ids)
            add_facts(facts, page["rows"], media, scores, today)
    return facts


def advance(redis, reads, config, scores, now, token, *, force):
    ids, entities, baseline = (config[key] for key in ("ids", "entities", "baseline"))
    entities_hash = sha256(packed(dict(sorted(entities.items())))).hexdigest()
    directory = directory_hash(ids)
    raw = redis.get(CURRENT_KEY) or redis.get(SWEEP_ANCHOR)
    previous = json.loads(raw) if raw else None
    # The pointer and its expiring copy preserve the sweep ID if either key is evicted.
    cycle = sha256((CHECKPOINT + (previous["version"] if previous else "")).encode()).hexdigest()[:32]
    ready_key = f"{CHECKPOINT}:ready:{cycle}:{directory}:{entities_hash}"
    blob = redis.get(ready_key)
    if blob is None:
        buckets = defaultdict(list)
        for id in sorted(ids):
            buckets[bucket_for(id)].append(id)
        complete = 0
        today = now.date()
        try:
            for number, bucket in sorted(buckets.items()):
                reconcile(redis, reads, number, bucket, cycle, entities, entities_hash, now)
                relink(redis, reads, number, bucket)
                complete += 1
            counts = Counter()
            for _, _, _, members in records(redis, buckets, cycle, entities_hash):
                counts.update(members.keys())
            facts = build_facts(redis, reads, cycle, scores, counts, today)
            index = fmt.build_index(today.isoformat(), scores, facts, counts,
                                    records(redis, buckets, cycle, entities_hash))
            reads.health(force=True)
            blob = fmt.encode(index)
            redis.set(ready_key, blob, ex=CHECKPOINT_TTL)
        except (BudgetSpent, CheckpointMissing) as error:
            reason = str(error) or "daily Crate budget reached"
            return {"published": False, "buckets_complete": complete, "buckets_total": len(buckets),
                    "reason": reason, **reads.report()}

    manifest = publish(redis, blob, directory, token, baseline, previous, force=force)
    try:
        prune(redis, manifest, cycle, ready_key)
    except Exception as error:
        print(f"Trope index published; older artifact cleanup failed: {error}", flush=True)
    return {"published": True, "outcome": "published", **manifest, **reads.report()}


def dry_run(fixture, shipped):
    """Fixture comparisons against the checked-in artifact; no live clients are imported."""
    source = json.loads(Path(fixture).read_text())
    reference, reference_titles, reference_tropes = fmt.parse(Path(shipped).read_bytes())
    facts = {t[0]: fmt.Title(*t) for t in source["facts"]}
    counts = Counter({int(key): n for key, n in source["membership_counts"].items()})
    rows = []
    for id, description, writeups, *rest in source["tropes"]:
        doc = rest[0] if rest else None
        members = defaultdict(lambda: [0, 0])
        for key, head in writeups:
            play = fmt.writeup_play(head, source["entities"])
            members[key][0] += play is not None
            members[key][1] += play not in (None, "straight")
        opening = fmt.opening_of(description)
        rows.append((id, opening, fmt.opening_links(opening, doc, id), members))
    built = fmt.build_index(reference["built"], reference["scores"], facts, counts, rows)
    header, titles, tropes = fmt.parse(fmt.encode(built))
    ref_titles = {t[0]: t for t in reference_titles}
    ref_tropes = {t["id"]: t for t in reference_tropes}
    for title in titles:
        if title != ref_titles[title[0]]:
            raise ValueError(f"Fixture title differs from shipped file: {title[0]}")
    for trope in tropes:
        expected = ref_tropes[trope["id"]]
        for field in source["compare_trope_fields"]:
            actual_value, expected_value = trope.get(field), expected.get(field)
            if field == "titles":
                actual_value = [titles[index][0] for index in actual_value]
                expected_value = [reference_titles[index][0] for index in expected_value]
            if actual_value != expected_value:
                raise ValueError(f"Fixture trope field differs from shipped file: {trope['id']} {field}")
    if not titles or not tropes:
        raise ValueError("Fixture produced an empty artifact")
    return {"dry_run": True, "titles": header["titles"], "tropes": header["tropes"],
            "scores": len(header["scores"]), "compared_trope_fields": source["compare_trope_fields"]}


def main(force: bool = False):
    import psycopg2
    import wmill
    from f.db.redis import RedisConnector
    from f.dna.models import CoreScores

    config = load_inputs(PAGES)
    redis = RedisConnector(decode_responses=False).get_redis()
    connection = None
    cursor = None

    def select(sql, args):
        nonlocal connection, cursor
        if cursor is None:
            # Crate HTTP SQL requests do not share a session. Use one wire connection so
            # statement_timeout actually applies to every data read, with no client retry.
            host = wmill.get_variable("u/Alp/CRATE_HOSTS").split(",")[0].strip()
            host = urlsplit(host if "://" in host else "//" + host).hostname
            connection = psycopg2.connect(
                host=host, port=5432, user=wmill.get_variable("u/Alp/CRATE_USER"),
                password=wmill.get_variable("u/Alp/CRATE_PASS"), dbname="doc", connect_timeout=3,
                keepalives_idle=5, keepalives_interval=2, keepalives_count=3, tcp_user_timeout=8_000,
            )
            connection.autocommit = True
            cursor = connection.cursor()
            cursor.execute(f"SET statement_timeout = '{STATEMENT_TIMEOUT_MS}ms'")
            time.sleep(PAUSE)
        cursor.execute(sql, args)
        return cursor.fetchall()

    reads = Reads(select)
    try:
        result = run(redis, reads, config, list(CoreScores.model_fields), datetime.now(timezone.utc), force=force)
        print(json.dumps(result), flush=True)
        return result
    except Exception:
        print(json.dumps({"published": False, **reads.report()}), flush=True)
        raise
    finally:
        if connection is not None:
            connection.close()
        redis.close()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description="Compute a local fixture without connecting to any services")
    cli.add_argument("--dry-run", required=True, metavar="FIXTURE")
    cli.add_argument("--shipped", required=True)
    args = cli.parse_args()
    print(json.dumps(dry_run(args.dry_run, args.shipped)))
