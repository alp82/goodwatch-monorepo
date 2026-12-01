"""Pure version 1 trope index computation, shared by Windmill and the fixture dry run."""

import gzip
import json
import math
import re
from collections import Counter
from dataclasses import dataclass
from datetime import date

FORMAT = "goodwatch-trope-index"
VERSION = 1
MAX_UNPACKED = 64 * 1024 * 1024
MAX_TROPES = 100_000
MOVIE = 10**12
SHOW = 2 * MOVIE
BASES = {"movie": MOVIE, "show": SHOW}
MIN_VOTES = 1_000
MIN_TROPES = 20
PICK_LIMITS = (6_000, 3_000)

PLAY_WORDS = tuple((re.compile(pattern, re.I | re.ASCII), play) for pattern, play in (
    (r"^(?:double[- ]?|partially |somewhat |briefly )?subvert", "subverted"),
    (r"^(?:partially |somewhat )?invert", "inverted"),
    (r"^(?:partially |somewhat |mostly )?avert", "averted"),
    (r"^lampshade", "lampshaded"),
    (r"^exaggerat", "exaggerated"),
    (r"^downplay", "downplayed"),
    (r"^(?:played with|zig[- ]?zag|deconstruct|parodied|discussed|defied|justified)", "played-with"),
))
# JavaScript trim and \s (including BOM and excluding Python's extra control whitespace).
SPACE = "\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
SPACES = re.compile(f"[{SPACE}]+")
LEADING = re.compile(f"""^[{SPACE}"'“(]+""")
ENTITY = re.compile(r"&(#x[\da-f]+|#\d+|[a-z][\da-z]+);", re.I | re.ASCII)
HTML_BLOCK = re.compile(rf"<(script|style)\b[^>]*>[\s\S]*?</\1[{SPACE}]*>", re.I | re.ASCII)


def play_of(text):
    head = LEADING.sub("", text)
    return next((play for pattern, play in PLAY_WORDS if pattern.match(head)), "straight")


def writeup_play(head, entities):
    """Same 96-character SQL prefix and HTML-to-text rules as Browse's trope-members.server.ts."""
    if not head:
        return None

    def decode(match):
        entity = match[1]
        if not entity.startswith("#"):
            return entities.get(entity, match[0])
        hex_code = entity[1].lower() == "x"
        code = int(entity[2:] if hex_code else entity[1:], 16 if hex_code else 10)
        return chr(code) if 0 < code <= 0x10ffff and not 0xd800 <= code <= 0xdfff else "�"

    head = re.sub(r"<[^>]*$", "", head)
    head = re.sub(r"<!--[\s\S]*?-->", " ", head)
    head = HTML_BLOCK.sub(" ", head)
    head = re.sub(r"<[^>]*>", " ", head)
    return play_of(SPACES.sub(" ", ENTITY.sub(decode, head)).strip(" "))


def opening_of(description, *, truncated=False):
    paragraphs = re.split(r"\r?\n[^\S\r\n]*\r?\n", description or "")
    for number, paragraph in enumerate(paragraphs):
        text = SPACES.sub(" ", paragraph).strip(" ")
        if len(text) <= 60 or re.match(r"^(?:This|The following) (?:page|trope)\b", text, re.I):
            continue
        if len(text) <= 400:
            if truncated and number == len(paragraphs) - 1:
                break
            return text
        if text[400] == " ":
            return text[:400]
        return text[:400].rsplit(" ", 1)[0]
    return None


@dataclass(frozen=True)
class Title:
    key: int
    title: str | None
    year: int | None
    poster: str | None
    released: bool
    votes: int
    scores: dict

    @property
    def kind(self):
        return int(self.key >= SHOW)

    @property
    def displayable(self):
        return self.released and bool(self.poster and self.title)


def ranked(titles):
    return sorted(titles, key=lambda title: (-title.votes, title.key))


def by_kind(titles):
    return ([t for t in titles if t.kind == 0], [t for t in titles if t.kind == 1], titles)


def averages(titles, scores):
    sums = {}
    counts = Counter()
    for title in titles:
        for score, value in title.scores.items():
            if isinstance(value, (int, float)) and math.isfinite(value) and 0 <= value <= 10:
                sums[score] = sums.get(score, 0) + value
                counts[score] += 1
    return [sums[score] / counts[score] if counts[score] else None for score in scores]


def rounded(value, places=0):
    scale = 10**places
    result = math.floor(value * scale + 0.5)
    return result / scale if places else result


def feels_of(titles, scores, usual):
    if len(titles) < 8:
        return []
    elevated = [
        (value - baseline, i, value)
        for i, (value, baseline) in enumerate(zip(averages(titles, scores), usual))
        if value is not None and baseline is not None and value - baseline >= 0.35 - 1e-12
    ]
    elevated.sort(key=lambda feel: (-feel[0], feel[1]))
    return [[i, rounded(value, 1)] for _, i, value in elevated[:4]] if len(elevated) >= 2 else []


def build_index(built, scores, facts, membership_counts, records):
    """Records yield (page id, opening, {title key: play flags}).

    Each flag vector is (number of write-ups with a head, number bent). A title can
    have multiple write-ups under different source names for one canonical URL.
    """
    well_known = [t for t in facts.values() if t.votes >= MIN_VOTES]
    usual = [averages(group, scores) for group in by_kind(well_known)]
    eligible = ranked(t for t in facts.values() if t.displayable and membership_counts[t.key] >= MIN_TROPES)
    pickable = [t for group, limit in zip(by_kind(eligible), PICK_LIMITS) for t in group[:limit]]
    picks = {t.key for t in pickable}

    tropes = []
    other = set()
    for trope_id, opening, members in records:
        known = [facts[key] for key in members if key in facts and facts[key].votes >= MIN_VOTES]
        if not known:
            continue
        examples = []
        for group in by_kind(ranked(facts[key] for key in members if key in facts))[:2]:
            selected = [t.key for t in group if t.key in picks]
            if not selected:
                selected = [t.key for t in group if t.displayable and t.votes >= MIN_VOTES]
            examples.extend(selected[:12])
        other.update(key for key in examples if key not in picks)
        heads = sum(heads for heads, _ in members.values())
        bent = sum(bends for _, bends in members.values())
        movies, shows, all_titles = by_kind(known)
        trope = {
            "id": trope_id, "known": [len(movies), len(shows)],
            "bent": rounded(100 * bent / heads) if heads else 0,
            "titles": examples,
        }
        if opening:
            trope["opening"] = opening
        feels = [feels_of(group, scores, base) for group, base in zip((movies, shows, all_titles), usual)]
        if any(feels):
            trope["feels"] = feels
        tropes.append(trope)

    tropes.sort(key=lambda trope: trope["id"])
    titles = pickable + [facts[key] for key in sorted(other)]
    positions = {t.key: i for i, t in enumerate(titles)}
    for trope in tropes:
        trope["titles"] = [positions[key] for key in trope["titles"]]
    header = {
        "format": FORMAT, "version": VERSION, "built": built, "scores": list(scores),
        "usual": [[rounded(v, 1) if v is not None else 0 for v in group] for group in usual],
        "titles": len(titles), "tropes": len(tropes),
    }
    return header, [(t.key, t.title, t.year, t.poster, int(t.key in picks)) for t in titles], tropes


def encode(index):
    header, titles, tropes = index
    lines = (json.dumps(row, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
             for rows in ([header], titles, tropes) for row in rows)
    text = ("\n".join(lines) + "\n").encode()
    if len(text) > MAX_UNPACKED:
        raise ValueError("Trope index exceeds the app's unpacked size limit")
    return gzip.compress(text, mtime=0)


def parse(blob):
    """Validate the version 1 envelope and each record when re-reading Redis."""
    text = gzip.decompress(blob).decode().removesuffix("\n")
    header, *lines = map(json.loads, text.split("\n"))
    n, m = header["titles"], header["tropes"]
    scores = header["scores"]

    def score(value):
        return type(value) in (int, float) and 0 <= value <= 10

    if (header["format"] != FORMAT or header["version"] != VERSION
            or date.fromisoformat(header["built"]).isoformat() != header["built"]
            or not 0 < n <= 0xffff or not 0 < m <= MAX_TROPES or len(lines) != n + m
            or not isinstance(scores, list) or len(scores) > 200
            or not all(isinstance(s, str) for s in scores)
            or len(header["usual"]) != 3
            or any(len(group) != len(scores) or not all(map(score, group)) for group in header["usual"])):
        raise ValueError("Invalid trope index header or counts")
    titles, tropes = lines[:n], lines[n:]
    for key, title, year, poster, pickable in titles:
        if (type(key) is not int or not MOVIE < key < 3 * MOVIE or key == SHOW
                or not isinstance(title, str) or (year is not None and type(year) is not int)
                or (poster is not None and not isinstance(poster, str)) or pickable not in (0, 1)):
            raise ValueError("Invalid trope index title")
    if len({t[0] for t in titles}) != n or any(not a[4] and b[4] for a, b in zip(titles, titles[1:])):
        raise ValueError("Invalid trope index title order or duplicate")
    for trope in tropes:
        known, bent, refs = trope["known"], trope["bent"], trope["titles"]
        feels = trope.get("feels", [[], [], []])
        if (not isinstance(trope["id"], str) or len(known) != 2 or not sum(known)
                or any(type(v) is not int or v < 0 for v in known)
                or type(bent) is not int or not 0 <= bent <= 100
                or any(type(i) is not int or not 0 <= i < n for i in refs)
                or ("opening" in trope and not isinstance(trope["opening"], str))
                or len(feels) != 3 or any(len(group) > 4 or any(
                    type(i) is not int or not 0 <= i < len(scores) or not score(value)
                    for i, value in group) for group in feels)):
            raise ValueError("Invalid trope index trope")
    if len({t["id"] for t in tropes}) != m:
        raise ValueError("Duplicate trope index trope")
    return header, titles, tropes
