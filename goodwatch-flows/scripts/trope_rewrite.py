"""GoodWatch's own trope introductions: each trope's TV Tropes text rewritten in new words by Codex (the owner's
round 6 pick, gpt-6.3-astra), its cross-references kept as links.

The writer gets the leading paragraphs a trope page shows (as Markdown, links as `[anchor](Main/PageId)`, emphasis as
`*x*`) plus the trope's best-known titles. Every draft goes through `check`: the copy guard against the trope's full
TV Tropes text and against the prompt's voice examples, the four-mark format (links, italics, bold, ||spoilers||), and every source link kept. A draft that
fails gets up to REVISIONS revision rounds with the reasons; one that still fails is listed for hand review, never
dropped. Nothing is written anywhere but the output files; the webapp's descriptions file is a separate step.

  # 1. the pack: one JSON line per trope (needs CRATE_HOSTS, CRATE_PORT, CRATE_USER, CRATE_PASS; SELECT only)
  python scripts/trope_rewrite.py fetch --ids ids.txt --lines lines.json --endings endings.txt --out pack.jsonl
  # 2. drafts and revisions (needs a signed-in Codex CLI; no API key, no spend outside the subscription)
  python scripts/trope_rewrite.py write --pack pack.jsonl --prompt prompt.md --examples examples.json --out drafts.jsonl
  # 3. the last passing draft per trope, and the ones left for hand review
  python scripts/trope_rewrite.py stage --pack pack.jsonl --drafts drafts.jsonl --out staging.json
  # 4. sameness across the whole set: repeated openers, closers, sentence frames and hedging tics
  python scripts/trope_rewrite.py repeats --pack pack.jsonl --staging staging.json

The prompt and the voice examples quote TV Tropes, so they stay outside the repository and are passed in. v6.1 is the
round 6 own-words prompt plus a short "habits to watch" note (hedging words, repeated sentence starts, long work titles
copied from the source), added after the 100-trope pilot showed those habits across most drafts.
`lines.json` maps a TV Tropes id to [label, one-liner] (GoodWatch's reviewed words); a trope without one gets its page
title as the label and no one-liner.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trope_rewrite_guard import MASK, masked, overlap, words  # noqa: E402

PROMPT_VERSION = "trope-intro-v6.1-own"
MODEL = "gpt-6.3-astra"
# Round 6 ran Astra at high effort; the owner picked those drafts.
EFFORT = "high"
MAIN = "https://tvtropes.org/pmwiki/pmwiki.php/Main/"
TITLES_PER_KIND = 12
BATCH = 5
BATCH_CHARS = 12_000
REVISIONS = 2
CODEX_TIMEOUT_S = 1800

LINK = re.compile(r"\[([^\]\n]+)\]\(([^)\s]+)\)")
PAGE_ID = re.compile(r"Main/[A-Za-z0-9]+")


def slug_of(trope_id: str) -> str:
    """The page slug, as the webapp's tropeSlugOf builds it."""
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1-\2", trope_id)
    return re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1-\2", s).lower()


# --- The source a writer gets: the stored description's leading paragraphs (webapp domain/tropes/prose.ts), as Markdown.

HOUSEKEEPING = re.compile(
    r"^(?:compare|contrast|see also|see |not to be confused|sub-?tropes?|super-?tropes?|sister tropes?|related tropes?"
    r"|examples?\b|please |note[:,]|no real life|as (?:this|a) |this (?:is an? |trope is )?(?:death|ending|spoiler)"
    r"|beware|warning|spoilers?\b|truth in television|may overlap|often overlaps|can overlap|a (?:sub|super|sister)[- ]?trope"
    r"|(?:this|these|the following) (?:page|trope|item|example)s? )",
    re.I,
)
BOILERPLATE = re.compile(r"^(?:This|The following) (?:page|trope) ", re.I)
def norm_block(block: dict) -> dict:
    """A block's text with whitespace runs folded, its link and emphasis offsets moved to match."""
    text = block.get("text") or ""
    out, mapping = [], {}
    for i, c in enumerate(text):
        mapping[i] = len(out)
        if c.isspace():
            if out and out[-1] != " ":
                out.append(" ")
        else:
            out.append(c)
    mapping[len(text)] = len(out)
    lead = len(out) - len("".join(out).lstrip())
    s = "".join(out).strip()
    move = lambda i: max(0, min(len(s), mapping[min(i, len(text))] - lead))
    return {"text": s, "links": [[move(a), move(b), u] for a, b, u in block.get("links") or []],
            "em": [[move(a), move(b)] for a, b in block.get("em") or []]}


def markdown(block: dict, upto: int, self_id: str) -> str:
    """The block's first `upto` characters with its Main links as [a](Main/Id) and emphasis as *x*.
    Links to other namespaces, self links and emphasis overlapping a link stay plain."""
    marks = []
    for a, b, url in block["links"]:
        pid = url.split("/pmwiki.php/", 1)[-1] if "/pmwiki.php/" in url else ""
        if b <= upto and a < b and PAGE_ID.fullmatch(pid) and pid != f"Main/{self_id}":
            marks.append((a, b, "link", pid))
    for a, b in block["em"]:
        if b <= upto and a < b and not any(x < b and a < y for x, y, *_ in marks if _[0] == "link"):
            marks.append((a, b, "em", None))
    marks.sort()
    text, out, at = block["text"][:upto], [], 0
    for a, b, kind, pid in marks:
        if a < at:
            continue  # overlapping marks: the first wins
        piece = text[a:b]
        if not piece.strip() or "*" in piece or "]" in piece:
            continue
        out.append(text[at:a])
        out.append(f"[{piece}]({pid})" if kind == "link" else f"*{piece}*")
        at = b
    return "".join(out) + text[at:]


def source_markdown(doc: dict, self_id: str) -> str:
    """The writer's source: the stored description's paragraphs (and lists) from the first one that says something up
    to the first housekeeping paragraph, as Markdown. Like the page's proseOf, without its length cap: round 6 gave the
    writer everything before the related-trope lists."""
    out, started = [], False
    for raw in doc.get("blocks") or []:
        if raw.get("kind") == "list":
            if started:
                items = [norm_block(x) for x in raw.get("items") or []]
                out.append("\n".join(f"{'  ' * int(x.get('depth') or 0)}- {markdown(n, len(n['text']), self_id)}"
                                     for x, n in zip(raw.get("items") or [], items) if n["text"]))
            continue
        b = norm_block(raw)
        p = b["text"]
        if not p:
            continue
        if not started:
            if len(p) <= 60 or BOILERPLATE.match(p):
                continue
            started = True
        elif HOUSEKEEPING.match(p):
            break
        out.append(markdown(b, len(p), self_id))
    return "\n\n".join(x for x in out if x)


def crate(stmt: str, args: list) -> list[dict]:
    if not re.match(r"\s*SELECT\b", stmt, re.I):
        raise ValueError("SELECT only")
    host = re.sub(r"^https?://", "", os.environ["CRATE_HOSTS"].split(",")[0])
    auth = base64.b64encode(f"{os.environ['CRATE_USER']}:{os.environ.get('CRATE_PASS', '')}".encode()).decode()
    req = urllib.request.Request(
        f"http://{host}:{os.environ.get('CRATE_PORT', '4200')}/_sql",
        data=json.dumps({"stmt": stmt, "args": args}).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Basic {auth}"},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        res = json.load(r)
    return [dict(zip(res["cols"], row)) for row in res["rows"]]


def fetch_one(trope_id: str, lines: dict, endings: set[str]) -> dict:
    url = MAIN + trope_id
    rows = crate("SELECT title, substr(description, 1, 4000) AS d, description_doc FROM trope_catalog_page WHERE url = ? LIMIT 1", [url])
    row = rows[0] if rows else {}
    doc = json.loads(row["description_doc"]) if row.get("description_doc") else {}
    titles = {}
    for kind, table in (("movies", "movie"), ("shows", "show")):
        titles[kind] = [
            f"{r['title']} ({r['release_year']})" if r.get("release_year") else r["title"]
            for r in crate(
                f"SELECT title, release_year FROM {table} WHERE tmdb_id IN "
                "(SELECT media_tmdb_id FROM trope WHERE url = ? AND media_type = ? LIMIT 20000) AND adult = false "
                f"ORDER BY goodwatch_overall_score_voting_count DESC NULLS LAST LIMIT {TITLES_PER_KIND}",
                [url, table],
            )
            if r.get("title")
        ]
    label, line = lines.get(trope_id) or [re.sub(r"\s*-\s*TV Tropes$", "", row.get("title") or trope_id).strip(), ""]
    return {"slug": slug_of(trope_id), "id": trope_id, "name": label, "one_liner": line,
            "ending_trope": trope_id in endings, **titles,
            "source": source_markdown(doc, trope_id), "full_source": row.get("d") or ""}


def cmd_fetch(a: argparse.Namespace) -> None:
    ids = [x.strip() for x in open(a.ids) if x.strip()]
    lines = json.load(open(a.lines)) if a.lines else {}
    endings = {x.strip() for x in open(a.endings) if x.strip()} if a.endings else set()
    done = {json.loads(x)["id"] for x in open(a.out)} if os.path.exists(a.out) else set()
    todo = [i for i in ids if i not in done]
    with ThreadPoolExecutor(a.parallel) as pool, open(a.out, "a") as out:
        for row in pool.map(lambda i: fetch_one(i, lines, endings), todo):
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()


# --- The check every draft goes through.

# Round 6 calibration (own-words, light and close controls): with the source in view, facts, definitions and kept
# links share words with it, so the run and echo limits are wider than for a writer that never saw it.
GUARD = {"share5": 0.03, "longest_run": 8, "echo": 0.75}


SPOILER = re.compile(r"\|\|(.+?)\|\|", re.S)


def plain(text: str) -> str:
    text = SPOILER.sub(lambda m: m.group(1), text)
    text = LINK.sub(lambda m: m.group(1), text)
    return re.sub(r"\*\*(.+?)\*\*|\*(.+?)\*", lambda m: m.group(1) or m.group(2), text)


def title_names(t: dict) -> list[str]:
    return [re.sub(r" \(\d{4}\)$", "", x) for x in t.get("movies", []) + t.get("shows", [])]


def format_problems(text: str, t: dict) -> list[str]:
    out = []
    src_ids = {m.group(2) for m in LINK.finditer(t["source"])}
    mine = [m.group(2) for m in LINK.finditer(text)]
    stray = sorted({i for i in mine if i not in src_ids or i == f"Main/{t['id']}"})
    if stray:
        out.append(f"links to pages the source doesn't link: {', '.join(stray[:5])}")
    missing = sorted(src_ids - set(mine))
    if missing:
        out.append(f"drops source links: {', '.join(missing)}")
    rest = re.sub(r"\*\*(.+?)\*\*|\*(.+?)\*", "", LINK.sub("", SPOILER.sub(lambda m: m.group(1), text)))
    if re.search(r"^\s*(?:#|[-*+] |\d+\. |>)|https?://|`|<[a-z/]", rest, re.M | re.I) or "[" in rest or "*" in rest or "|" in rest:
        out.append("markup outside the four marks")
    if any("\n\n" in m.group(1) for m in SPOILER.finditer(text)):
        out.append("a spoiler mark spans paragraphs")
    if not text.strip():
        out.append("empty")
    return out


def check(text: str, t: dict, examples: list[dict]) -> dict:
    """Copy guard (own source and voice examples), format and links. `passed` gates staging."""
    flat = plain(text)
    anchors = [m.group(1) for m in LINK.finditer(text)] + [m.group(1) for m in LINK.finditer(t["source"])]
    # The stored description is read to 4,000 characters; a long writer source runs past it, so both count.
    o = overlap(flat, f"{t['full_source']}\n\n{plain(t['source'])}", [t["name"], *title_names(t), *anchors])
    fails = [k for k, limit in GUARD.items() if getattr(o, k) > limit]
    reasons = [f"repeats the source ({', '.join(fails)}; shared phrases: {'; '.join(o.shared_phrases[:6]) or 'none'})"] if fails else []
    for e in examples:
        oe = overlap(flat, e["text"], title_names(t))
        bad = [k for k, limit in GUARD.items() if getattr(oe, k) > limit]
        if bad:
            reasons.append(f"repeats the voice example {e['name']} ({', '.join(bad)}; {'; '.join(oe.shared_phrases[:3]) or 'no phrase'})")
    reasons += format_problems(text, t)
    src_ids = {m.group(2) for m in LINK.finditer(t["source"])}
    return {"passed": not reasons, "reasons": reasons, "share5": o.share5, "longest_run": o.longest_run, "echo": o.echo,
            "links": [len(src_ids & {m.group(2) for m in LINK.finditer(text)}), len(src_ids)]}


# --- The writer: one `codex exec` per batch of tropes.

WRITER_KEYS = ("slug", "name", "one_liner", "ending_trope", "movies", "shows", "source")

REPLY = """
## This run

Write the introductions yourself, from this message alone: don't run commands, read files or browse. The tropes are
below, one JSON object per line. Reply with exactly one JSON line per trope, in the same order, and nothing else:
{{"slug": "<slug>", "text": "<introduction>"}}, paragraphs separated by \\n\\n.
{extra}
{tropes}
"""

REVISE = """
These drafts failed the check that keeps our text clear of the source. For each trope: its draft, then why it failed.
Write a new introduction that fixes every reason. Shared phrases must go entirely (say the thing another way), a dropped
link must come back with its exact `Main/PageId`, and a link the source doesn't have must go. Keep everything else the
prompt asks for, and don't reuse the failed draft's sentences where they caused the failure.
"""


class CodexError(RuntimeError):
    pass


def codex(prompt: str, model: str = MODEL, effort: str = EFFORT) -> str:
    """The final message of one non-interactive Codex run, in an empty read-only directory."""
    with tempfile.TemporaryDirectory(prefix="trope-intro-") as tmp:
        last = Path(tmp) / "last.txt"
        cmd = ["codex", "exec", "-m", model, "-c", f'model_reasoning_effort="{effort}"', "--sandbox", "read-only",
               "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules", "-C", tmp, "-o", str(last), "-"]
        # The prompt goes in on stdin ("-"), which then closes: codex never waits on an open terminal.
        p = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=CODEX_TIMEOUT_S)
        if p.returncode != 0 or not last.exists():
            raise CodexError((p.stderr or p.stdout)[-600:])
        return last.read_text()


def parse_reply(reply: str, slugs: list[str]) -> dict[str, str]:
    out = {}
    for line in reply.splitlines():
        line = line.strip().strip("`")
        if not line.startswith("{"):
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if row.get("slug") in slugs and isinstance(row.get("text"), str) and row["text"].strip():
            out[row["slug"]] = row["text"].strip()
    return out


def writer_row(t: dict) -> str:
    return json.dumps({k: t[k] for k in WRITER_KEYS}, ensure_ascii=False)


def batch_prompt(method: str, batch: list[dict], failed: dict[str, dict] | None = None) -> str:
    if not failed:
        return method + REPLY.format(extra="", tropes="\n".join(writer_row(t) for t in batch))
    notes = "\n".join(
        f"\n### {t['slug']}\nDraft: {json.dumps(failed[t['slug']]['text'], ensure_ascii=False)}\n"
        f"Why it failed: {'; '.join(failed[t['slug']]['check']['reasons'])}" for t in batch)
    return method + REPLY.format(extra=REVISE + notes + "\n\nThe tropes:", tropes="\n".join(writer_row(t) for t in batch))


def run_batch(method: str, batch: list[dict], examples: list[dict], round_: int, failed: dict | None, log) -> list[dict]:
    slugs = [t["slug"] for t in batch]
    for attempt in range(4):
        try:
            started = time.time()
            got = parse_reply(codex(batch_prompt(method, batch, failed)), slugs)
            secs = round(time.time() - started)
            break
        except (CodexError, subprocess.TimeoutExpired) as e:
            print(f"codex failed ({', '.join(slugs)}), try {attempt + 1}: {str(e)[-300:]}", file=log, flush=True)
            if attempt == 3:
                return []
            time.sleep(60 * (attempt + 1))
    rows = []
    for t in batch:
        if t["slug"] not in got:
            print(f"{t['slug']}: no line in the reply", file=log, flush=True)
            continue
        text = got[t["slug"]]
        rows.append({"slug": t["slug"], "id": t["id"], "round": round_, "model": MODEL, "effort": EFFORT,
                     "prompt": PROMPT_VERSION, "text": text, "check": check(text, t, examples), "batch_secs": secs})
    return rows


def latest(drafts_path: str) -> dict[str, dict]:
    out = {}
    if os.path.exists(drafts_path):
        for line in open(drafts_path):
            r = json.loads(line)
            if r["slug"] not in out or r["round"] >= out[r["slug"]]["round"]:
                out[r["slug"]] = r
    return out


def batched(todo: list[dict], size: int) -> list[list[dict]]:
    """Up to `size` tropes per Codex run, fewer when their sources together pass BATCH_CHARS (a long one runs alone)."""
    out, cur, chars = [], [], 0
    for t in todo:
        n = len(t["source"])
        if cur and (len(cur) >= size or chars + n > BATCH_CHARS):
            out.append(cur)
            cur, chars = [], 0
        cur.append(t)
        chars += n
    return out + [cur] * bool(cur)


def cmd_write(a: argparse.Namespace) -> None:
    """Drafts every trope without one, then revises failed drafts up to REVISIONS rounds. Resumable: it appends."""
    pack = [json.loads(x) for x in open(a.pack)]
    if a.limit:
        pack = pack[: a.limit]
    method = Path(a.prompt).read_text()
    method = re.sub(r"\n[^\n]*Write one JSON line per trope[^\n]*\n", "\n", method)
    examples = json.load(open(a.examples)) if a.examples else []
    by_slug = {t["slug"]: t for t in pack}
    log = sys.stderr
    for round_ in range(0, REVISIONS + 1):
        have = latest(a.out)
        if round_ == 0:
            todo = [t for t in pack if t["slug"] not in have]
            failed = None
        else:
            todo = [by_slug[s] for s, r in have.items() if s in by_slug and r["round"] == round_ - 1 and not r["check"]["passed"]]
            failed = {s: r for s, r in have.items()}
        batches = batched(todo, a.batch)
        print(f"round {round_}: {len(todo)} tropes in {len(batches)} batches", file=log, flush=True)
        with ThreadPoolExecutor(a.parallel) as pool, open(a.out, "a") as out:
            for rows in pool.map(lambda b: run_batch(method, b, examples, round_, failed, log), batches):
                for r in rows:
                    out.write(json.dumps(r, ensure_ascii=False) + "\n")
                    print(f"r{round_} {r['slug']} {'pass' if r['check']['passed'] else 'FAIL ' + '; '.join(r['check']['reasons'])[:200]}", file=log, flush=True)
                out.flush()


def cmd_stage(a: argparse.Namespace) -> None:
    """id -> text for every passing latest draft, plus the hand-review list (latest draft failed after all rounds)."""
    pack = {json.loads(x)["slug"]: json.loads(x) for x in open(a.pack)}
    have = latest(a.drafts)
    staged = {pack[s]["id"]: r["text"] for s, r in have.items() if s in pack and r["check"]["passed"]}
    review = sorted(s for s, r in have.items() if s in pack and not r["check"]["passed"])
    missing = sorted(set(pack) - set(have))
    Path(a.out).write_text(json.dumps({"descriptions": dict(sorted(staged.items())), "hand_review": review,
                                       "missing": missing}, ensure_ascii=False, indent="\t") + "\n")
    print(f"staged {len(staged)}, hand review {len(review)}, missing {len(missing)}", file=sys.stderr)


# --- Sameness across the set.

# Hedged-understatement tics Astra leaned on in earlier rounds: fine once, a voice tic across thousands of pages.
TICS = re.compile(r"\b(?:a fair amount|pretty good|pretty far|quite a bit|quite|considerabl[ey]|perfectly (?:good|reasonable|innocent|ordinary)"
                  r"|a good deal|rather|fairly|a little|remarkably|somewhat|of course|naturally|obligingly|oh, dear|funny how)\b", re.I)


def sentences(text: str) -> list[str]:
    return [x for x in re.split(r"(?<=[.!?])\s+|\n+", text.strip()) if x.strip()]


def repeats(texts: dict[str, str], pack: dict[str, dict]) -> dict:
    """Openers (a draft's first three words), closers (its last sentence's first three words), sentence frames (any
    sentence's first three words) and tic words, counted across drafts; trope and title names masked."""
    first, last, frames, tics = defaultdict(set), defaultdict(set), defaultdict(set), Counter()
    for s, text in texts.items():
        t = pack[s]
        names = [words(n) for n in [t["name"], *title_names(t)]]
        tok = lambda x: [w for w in masked(words(x), names)]
        ss = sentences(plain(text))
        if not ss:
            continue
        first[" ".join(tok(ss[0])[:3])].add(s)
        last[" ".join(tok(ss[-1])[:3])].add(s)
        for x in ss:
            frames[" ".join(tok(x)[:3])].add(s)
        tics.update(m.group(0).lower() for m in TICS.finditer(plain(text)))
    top = lambda d, n: [[k, len(v), sorted(v)] for k, v in sorted(d.items(), key=lambda kv: -len(kv[1]))[:n] if k and MASK not in k.split()[:1]]
    return {"drafts": len(texts), "openers": top(first, 25), "closers": top(last, 25), "frames": top(frames, 40),
            "tics": tics.most_common(), "tic_drafts": sum(1 for x in texts.values() if TICS.search(plain(x)))}


def cmd_repeats(a: argparse.Namespace) -> None:
    pack = {json.loads(x)["slug"]: json.loads(x) for x in open(a.pack)}
    by_id = {t["id"]: s for s, t in pack.items()}
    texts = {by_id[i]: x for i, x in json.load(open(a.staging))["descriptions"].items() if i in by_id}
    print(json.dumps(repeats(texts, pack), ensure_ascii=False, indent=1))


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--ids", required=True, help="file: one TV Tropes id per line, in run order")
    f.add_argument("--lines", help="JSON: id -> [label, one-liner]")
    f.add_argument("--endings", help="file: ids whose page holds write-ups back (ending and death tropes)")
    f.add_argument("--out", required=True)
    f.add_argument("--parallel", type=int, default=6)
    w = sub.add_parser("write")
    w.add_argument("--pack", required=True)
    w.add_argument("--prompt", required=True, help="the round 6 method (prompt-v6-own.md)")
    w.add_argument("--examples", help="the prompt's voice examples as JSON [{name, text}], checked like the source")
    w.add_argument("--out", required=True)
    w.add_argument("--limit", type=int, default=0, help="only the first N tropes of the pack")
    w.add_argument("--batch", type=int, default=BATCH)
    w.add_argument("--parallel", type=int, default=4)
    s = sub.add_parser("stage")
    s.add_argument("--pack", required=True)
    s.add_argument("--drafts", required=True)
    s.add_argument("--out", required=True)
    r = sub.add_parser("repeats")
    r.add_argument("--pack", required=True)
    r.add_argument("--staging", required=True)
    a = p.parse_args()
    {"fetch": cmd_fetch, "write": cmd_write, "stage": cmd_stage, "repeats": cmd_repeats}[a.cmd](a)


if __name__ == "__main__":
    main()
