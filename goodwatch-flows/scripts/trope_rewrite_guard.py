"""How much of a rewritten trope description repeats its TV Tropes source. Pure; no I/O.

Three measures, each catching a different kind of copying:
- share5: the share of the draft's 5-word sequences that also occur in the source (copied phrases).
- longest_run: the longest run of consecutive words the two texts share (a copied clause or sentence).
- echo: for the draft sentence that leans on the source most, the share of its content words found in a
  single source sentence (a sentence paraphrased by swapping a few words).

The trope's own name and the names of titles the draft is grounded in are masked first: every rewrite says
"Chekhov's gun", and that isn't copying. LIMITS holds the thresholds; docs for them sit with the report
that calibrated them (unrelated TV Tropes text vs deliberate paraphrases of the source).
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass
from difflib import SequenceMatcher

# A draft passes when every measure is at or under its limit.
LIMITS = {"share5": 0.03, "longest_run": 6, "echo": 0.6}

STOP = frozenset(
    """a an the and or but if of to in on at by for with from as is are was were be been being it its this that
    these those they them their there here he she his her him we you your our i me my not no so than then too very
    can could will would should may might must do does did done has have had having just only also into out up down
    over under again once all any some each every more most other such own same both few how what when where which
    who whom why one two about after before because while until through during against between off""".split()
)
MASK = "§"


def words(text: str) -> list[str]:
    """Lowercase words, apostrophes folded so “Chekhov’s” and "Chekhov's" match."""
    text = text.lower().replace("’", "'").replace("‘", "'")
    return re.findall(r"[a-z0-9]+(?:'[a-z0-9]+)*", text)


def masked(tokens: list[str], phrases: list[list[str]]) -> list[str]:
    """Each occurrence of a phrase becomes one MASK token; longer phrases first."""
    phrases = sorted((p for p in phrases if p), key=len, reverse=True)
    out, i = [], 0
    while i < len(tokens):
        hit = next((p for p in phrases if tokens[i : i + len(p)] == p), None)
        if hit:
            out.append(MASK)
            i += len(hit)
        else:
            out.append(tokens[i])
            i += 1
    return out


def shingles(tokens: list[str], n: int = 5) -> list[tuple[str, ...]]:
    """n-word sequences that don't span a mask (a masked name never makes a phrase shared)."""
    return [tuple(tokens[i : i + n]) for i in range(len(tokens) - n + 1) if MASK not in tokens[i : i + n]]


def longest_run(a: list[str], b: list[str]) -> int:
    """Longest run of consecutive equal tokens, masks excluded."""
    a = [t if t != MASK else "\0a" for t in a]
    b = [t if t != MASK else "\0b" for t in b]
    m = SequenceMatcher(None, a, b, autojunk=False).find_longest_match(0, len(a), 0, len(b))
    return m.size


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]


def stem(word: str) -> str:
    for suffix in ("ing", "ed", "es", "s", "ly"):
        if len(word) > len(suffix) + 3 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def content(tokens: list[str]) -> set[str]:
    return {stem(t) for t in tokens if t not in STOP and t != MASK and len(t) > 2}


def echo(draft: str, source: str, phrases: list[list[str]]) -> float:
    """Max over draft sentences (6+ content words) of the share of their content words in one source sentence."""
    src = [content(masked(words(s), phrases)) for s in sentences(source)]
    best = 0.0
    for s in sentences(draft):
        mine = content(masked(words(s), phrases))
        if len(mine) < 6:
            continue
        best = max(best, max((len(mine & o) / len(mine) for o in src), default=0.0))
    return round(best, 3)


@dataclass(frozen=True)
class Overlap:
    shared5: int
    shingles5: int
    share5: float
    longest_run: int
    longest_chars: int
    echo: float
    shared_phrases: tuple[str, ...]

    @property
    def passed(self) -> bool:
        return self.share5 <= LIMITS["share5"] and self.longest_run <= LIMITS["longest_run"] and self.echo <= LIMITS["echo"]

    def failures(self) -> list[str]:
        return [k for k, limit in LIMITS.items() if getattr(self, k) > limit]

    def as_dict(self) -> dict:
        return {**asdict(self), "passed": self.passed, "failures": self.failures()}


def overlap(draft: str, source: str, keep: list[str] = ()) -> Overlap:
    """How much `draft` repeats `source`. `keep`: names that may be shared (the trope's label, title names)."""
    phrases = [words(k) for k in keep]
    d = masked(words(draft), phrases)
    s = masked(words(source), phrases)
    mine = shingles(d)
    theirs = set(shingles(s))
    shared = [g for g in mine if g in theirs]
    norm = lambda t: re.sub(r"\s+", " ", t.lower().replace("’", "'")).strip()
    a, b = norm(draft), norm(source)
    chars = SequenceMatcher(None, a, b, autojunk=False).find_longest_match(0, len(a), 0, len(b)).size
    return Overlap(
        shared5=len(shared),
        shingles5=len(mine),
        share5=round(len(shared) / len(mine), 4) if mine else 0.0,
        longest_run=longest_run(d, s),
        longest_chars=chars,
        echo=echo(draft, source, phrases),
        shared_phrases=tuple(dict.fromkeys(" ".join(g) for g in shared)),
    )
