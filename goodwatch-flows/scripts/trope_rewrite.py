"""GoodWatch's own trope descriptions, written by an LLM from the trope's meaning and well-known titles in our catalog.

The model never sees the TV Tropes description: it gets the trope's name, GoodWatch's reviewed one-liner, and the
best-known titles that carry the trope. Every draft then goes through trope_rewrite_guard against the TV Tropes
source and a few house-style checks; a rejected draft is retried with the reasons, up to RETRIES times.

Offline only, and nothing is written anywhere but the output file:

  # 1. inputs: one JSON line per trope (needs CRATE_HOSTS, CRATE_PORT, CRATE_USER, CRATE_PASS; SELECT only)
  python scripts/trope_rewrite.py fetch --ids ChekhovsGun,MirrorScare --lines lines.json --out inputs.jsonl
  # 2. drafts, then the Opus review (needs TROPE_REWRITE_OPENROUTER_KEY)
  python scripts/trope_rewrite.py write --in inputs.jsonl --out drafts.jsonl --tone dry
  python scripts/trope_rewrite.py review --revise --in inputs.jsonl --drafts drafts.jsonl --out reviewed.jsonl
  # 3. the reviewed drafts that passed everything, into the webapp's descriptions file
  python scripts/trope_rewrite.py export --reviewed reviewed.jsonl --tone dry \
    --into ../goodwatch-webapp/app/server/browse/trope-descriptions.json

The key is a dedicated one, never the webapp's OPENROUTER_API_KEY: that key has a small daily cap,
and production search needs that budget to translate non-English queries.

`lines.json` maps a TV Tropes id to [label, one-liner]: GoodWatch's reviewed words (catalog.ts and
server-data/trope-profiles.json.gz). A trope without one is skipped: its meaning would come from nowhere but the
model's memory of TV Tropes.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from trope_rewrite_guard import overlap  # noqa: E402

PROMPT_VERSION = "trope-rewrite-v2"
MODEL = "anthropic/claude-opus-5.5"
# The owner's rule for trope text: nothing unreviewed ships, and the review runs on Opus.
REVIEW_MODEL = "anthropic/claude-opus-5.5"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
KEY_VAR = "TROPE_REWRITE_OPENROUTER_KEY"
MAIN = "https://tvtropes.org/pmwiki/pmwiki.php/Main/"
RETRIES = 2
MIN_WORDS, MAX_WORDS = 60, 150
# How many of the best-known titles (most GoodWatch votes) the model chooses from, per kind.
TITLES_PER_KIND = 12

# Suicide or self-harm, sexual violence, child abuse, slurs, gore: the webapp's sensitive.ts families, read the same
# way (page name as words, label, one-liner), plus corpses and torture, which the review found jokes landing on.
SENSITIVE = re.compile(
    r"suicid|seppuku|self[- ]?harm|self[- ]?mutilat|(?:ends?|ending|takes?|taking) (?:his|her|their) (?:own )?li(?:fe|ves)"
    r"|kills? (?:him|her|them)sel|\brap(?:e|ed|es|ist|ists|ing)\b|sexual(?:ly)? (?:assault|abus|violen|harass|predat)"
    r"|molest|incest|bestiality|necrophil|\bgrop(?:e|es|ed|ing)\b|abusive|\babus(?:e|ed|er|ers|es|ing)\b|pa?edo"
    r"|jail ?bait|statutory|child (?:porn|brid)|\bslurs?\b|n-word|\bgor(?:e|y|n|ier)\b|eye scream|impal|disembowel"
    r"|eviscerat|dismember|mutilat|\bflay|entrails|decapitat|behead|severed|gruesome|torture|corpse|dead (?:guy|body|bodies)",
    re.I,
)

TONES = {
    "wit": """Tone: playful and knowing, the way a friend who has seen everything talks about movies. Wry asides,
gentle teasing of the convention and of the characters stuck inside it, a joke that lands on a specific detail.
At most one joke per two sentences; the description still has to explain the trope.""",
    "dry": """Tone: dry and deadpan. Short declarative sentences. The humor comes from exact observation and
understatement, never from puns, exclamation marks or winks at the reader. It should read like a well-edited
film guide that happens to be funny.""",
}

SYSTEM = """You write the short description at the top of a GoodWatch trope page. GoodWatch is a site for finding
movies and shows; each trope page lists titles that have the trope. Your text tells a reader what the trope is,
how it plays in a few titles they know, and what it does for a story.

Write from your own understanding of the storytelling device. Do not reproduce, paraphrase or imitate the
structure of the TV Tropes article for it, its examples, or its jokes. Write something new.

Rules:
- {min_words} to {max_words} words, one or two paragraphs of plain prose. No headings, lists, quotes from the
  wiki, or markdown.
- Open with what the trope is, in your own framing. Do not start with the trope's name followed by "is".
- Mention two or three titles from the list you are given, the ones you know well. Only describe a scene you are
  sure of; otherwise just name the title. Never name a title that is not on the list.
- No spoilers: never say how a named title ends, who dies, or what a twist reveals.
- No wiki vocabulary: not "trope namer", "subtrope", "supertrope", "truth in television", "the audience is
  invited", "this trope", "examples", or other wiki page names in CamelCase. Everyday terms like "red herring"
  are fine.
- American English. No em dashes; use periods, commas and colons. No rhetorical openers like "Picture this",
  "We've all been there", "Ah, the" or "Enter:".
- Jokes land on the convention, the filmmaking or the characters' choices, never on victims, the dead or real
  suffering.
- Thousands of these pages exist, so avoid stock closers. End on something specific to this trope, never on a
  general line about spotting it, noticing it, or where the fun or pleasure lies.
{tone}"""

SENSITIVE_RULE = """
This trope touches suicide, sexual violence, abuse, slurs or gore. Whatever the tone above says: no jokes about
the act, the people it happens to, or their pain. Be plain and respectful. Say what the device does in a story
and how filmmakers handle it. Any lightness may only touch the filmmaking, and only where it costs no one."""

RETRY = """Your draft was rejected: {reasons}. Write a new one that fixes this. Do not reuse its sentences."""


# The words name one of those, the trope is about something else (sensitive.ts FINE).
NOT_SENSITIVE = frozenset({"LoopholeAbuse", "CameraAbuse", "SensoryAbuse", "SceneryGorn", "DecapitatedArmy",
                           "DecapitationStrike", "GruesomeGoat", "GruesomeGrandparent", "FinancialAbuse", "MuseAbuse"})


def is_sensitive(t: dict) -> bool:
    if t["id"] in NOT_SENSITIVE:
        return False
    name = re.sub(r"([a-z0-9])(?=[A-Z])", r"\1 ", t["id"])  # "DeadGuyOnDisplay" -> "Dead Guy On Display"
    return bool(SENSITIVE.search(" ".join([name, t["label"], t.get("line") or ""])))


def user_prompt(t: dict) -> str:
    titles = "\n".join(
        f"- {x['title']} ({x['release_year']}, {x['kind']})" for x in t["titles"] if x.get("title")
    )
    note = "\nThis is an ending trope: naming a title already hints how it ends, so say nothing more about it." if t.get("spoilers_off") else ""
    return f"""Trope: {t['label']}
GoodWatch's one-liner for it: {t['line']}
Well-known titles in our catalog that have it (most watched first):
{titles}{note}

Write the description now. Reply with the description text only."""


def system_prompt(t: dict, tone: str) -> str:
    rule = TONES[tone] + (SENSITIVE_RULE if is_sensitive(t) else "")
    return SYSTEM.format(min_words=MIN_WORDS, max_words=MAX_WORDS, tone=rule)


WIKI_WORDS = re.compile(
    # Wiki page names run three or more capitalized words together (KickTheDog); two (McQueen, DiCaprio) are names.
    r"(?i:trope namer|sub-?trope|super-?trope|truth in television|this trope|\bexamples?\b|tv tropes)"
    r"|\b[A-Z][a-z]+[A-Z][a-z]+[A-Z][a-z]+\w*\b"
)


# Closers the samples kept repeating (10 of 20 playful drafts said "half the fun"); across thousands of pages they
# read as boilerplate.
STOCK = re.compile(r"half the fun|\bspotting (?:it|them|these|this|the)\b|\bthe (?:fun|pleasure|joy) (?:is|comes|lies)\b", re.I)


def house_style(text: str, t: dict) -> list[str]:
    """Reasons a draft breaks the house rules the prompt states (beyond overlap)."""
    out = []
    n = len(re.findall(r"\b[\w'’-]+\b", text))
    if not MIN_WORDS <= n <= MAX_WORDS:
        out.append(f"{n} words, outside {MIN_WORDS}-{MAX_WORDS}")
    if "—" in text:
        out.append("uses an em dash")
    if not re.search(r"[.!?][”\"')]?\s*$", text):
        out.append("stops mid-sentence")
    hit = WIKI_WORDS.search(text)
    known = {x["title"] for x in t["titles"]}
    if hit and not any(hit.group(0) in k for k in known):
        out.append(f"uses wiki vocabulary ({hit.group(0)!r})")
    stock = STOCK.search(text)
    if stock:
        out.append(f"uses a stock phrase ({stock.group(0)!r})")
    fold = lambda x: x.replace("’", "'")
    if re.match(rf"\s*(?:the |an? )?{re.escape(fold(t['label']))}\s+(is|are|means)\b", fold(text), re.I):
        out.append("opens with the trope's name followed by 'is'")
    return out


def check(text: str, t: dict) -> dict:
    keep = [t["label"], *(x["title"] for x in t["titles"])]
    o = overlap(text, t["source"], keep)
    style = house_style(text, t)
    reasons = [f"it repeats the source ({', '.join(o.failures())}; phrases: {'; '.join(o.shared_phrases[:5]) or 'none'})"] if not o.passed else []
    return {"overlap": o.as_dict(), "style": style, "passed": o.passed and not style, "reasons": reasons + style}


def chat(api_key: str, model: str, messages: list[dict], temperature: float) -> dict:
    """One completion: its text, cost and token counts. A cut-off reply (finish_reason "length") is an error."""
    request = {"model": model, "messages": messages, "max_tokens": 4000, "temperature": temperature}
    if model.startswith("qwen/"):
        request["reasoning"] = {"enabled": False}  # as the title analysis runs it; otherwise the reply comes back empty
    body = json.dumps(request).encode()
    for attempt in range(4):
        req = urllib.request.Request(OPENROUTER_URL, data=body, headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                payload = json.load(r)
            if payload.get("error"):
                raise RuntimeError(str(payload["error"])[:200])
            choice = payload["choices"][0]
            text = (choice["message"].get("content") or "").strip()
            if not text or choice.get("finish_reason") == "length":
                raise RuntimeError(f"empty or cut-off reply ({choice.get('finish_reason')})")
            usage = payload.get("usage") or {}
            return {"text": text, "cost": float(usage.get("cost") or 0), "prompt_tokens": usage.get("prompt_tokens", 0),
                    "completion_tokens": usage.get("completion_tokens", 0)}
        except (urllib.error.URLError, RuntimeError, TimeoutError, KeyError):
            if attempt == 3:
                raise
            time.sleep(2 ** attempt * 3)
    raise AssertionError


def write_one(t: dict, tone: str, model: str, api_key: str, temperature: float = 0.8) -> dict:
    messages = [{"role": "system", "content": system_prompt(t, tone)}, {"role": "user", "content": user_prompt(t)}]
    cost, tokens, tries = 0.0, [0, 0], []
    for _ in range(RETRIES + 1):
        reply = chat(api_key, model, messages, temperature)
        text = reply["text"]
        cost += reply["cost"]
        tokens = [tokens[0] + reply["prompt_tokens"], tokens[1] + reply["completion_tokens"]]
        verdict = check(text, t)
        tries.append({"text": text, **verdict})
        if verdict["passed"]:
            break
        messages += [{"role": "assistant", "content": text}, {"role": "user", "content": RETRY.format(reasons="; ".join(verdict["reasons"]))}]
    final = tries[-1]
    return {
        "id": t["id"], "tone": tone, "model": model, "prompt": PROMPT_VERSION, "text": final["text"],
        "passed": final["passed"], "overlap": final["overlap"], "style": final["style"],
        "attempts": len(tries), "rejected": tries[:-1], "cost_usd": round(cost, 6),
        "prompt_tokens": tokens[0], "completion_tokens": tokens[1],
    }


REVIEW = """You review a short description written for a trope page on GoodWatch, a site for finding movies and
shows. Check it strictly and reply with JSON only: {{"ok": true|false, "issues": ["..."]}}.

Flag as issues:
- A factual claim about a title that is wrong or that you cannot confirm (a scene, a character, a detail).
- A title that is not in the list below.
- A spoiler: how a named title ends, who dies, what a twist reveals. Also a spoiler hint: saying that a named
  title's prop, line or character will matter later, or that a named title ends badly.
- Not saying what the trope is: a reader who knows none of the titles could not tell what the pattern is, or
  the text only narrates one scene or one title.
- A misreading of what the trope means, or a narrow slice of it presented as the whole.
- For tropes about suicide, sexual violence, abuse, slurs or gore: any joke at the expense of the act or the
  people it happens to.
- Writing that is clumsy, smug or confusing for a general reader.
Do not flag style choices that are fine. "ok" is true only when there are no issues.

Trope: {label}
GoodWatch's one-liner: {line}
Titles the writer could choose from: {titles}

Description:
{text}"""


def review_one(draft: dict, t: dict, model: str, api_key: str) -> dict:
    prompt = REVIEW.format(label=t["label"], line=t["line"], text=draft["text"],
                           titles="; ".join(f"{x['title']} ({x['release_year']})" for x in t["titles"]))
    reply = chat(api_key, model, [{"role": "user", "content": prompt}], 0.0)
    match = re.search(r"\{.*\}", reply["text"], re.S)
    try:
        verdict = json.loads(match.group(0)) if match else {"ok": False, "issues": ["unreadable review"]}
    except json.JSONDecodeError:
        verdict = {"ok": False, "issues": ["unreadable review"]}
    return {**draft, "review": {"model": model, **verdict, "cost_usd": round(reply["cost"], 6)}}


REVISE = """A reviewer flagged these problems in your description:
{issues}
Write a corrected description that fixes every one, under the same rules. Where a claim about a title can't be made
accurate, drop it or pick another title from the list. Reply with the description text only."""


def revise_one(draft: dict, t: dict, model: str, review_model: str, api_key: str) -> dict:
    """One revision for a draft the review flagged: rewritten from the issues, guarded, then reviewed again.
    A draft still flagged after it is held back (its page keeps the TV Tropes text and stays noindex)."""
    reviewed = review_one(draft, t, review_model, api_key)
    if reviewed["review"].get("ok") is True:
        return reviewed
    messages = [
        {"role": "system", "content": system_prompt(t, draft["tone"])},
        {"role": "user", "content": user_prompt(t)},
        {"role": "assistant", "content": draft["text"]},
        {"role": "user", "content": REVISE.format(issues="\n".join(f"- {i}" for i in reviewed["review"].get("issues", [])))},
    ]
    reply = chat(api_key, model, messages, 0.7)
    verdict = check(reply["text"], t)
    revised = {**draft, "text": reply["text"], "passed": verdict["passed"], "overlap": verdict["overlap"],
               "style": verdict["style"], "revised_from": {"text": draft["text"], "review": reviewed["review"]},
               "cost_usd": round(draft.get("cost_usd", 0) + reviewed["review"]["cost_usd"] + reply["cost"], 6)}
    if not verdict["passed"]:
        return {**revised, "review": {"model": review_model, "ok": False, "issues": verdict["reasons"], "cost_usd": 0}}
    return review_one(revised, t, review_model, api_key)


def cmd_review(a: argparse.Namespace) -> None:
    api_key = os.environ[KEY_VAR]
    tropes = {t["id"]: t for t in map(json.loads, open(a.input))}
    drafts = [json.loads(line) for line in open(a.drafts)]
    step = (lambda d: revise_one(d, tropes[d["id"]], a.writer, a.model, api_key)) if a.revise else (
        lambda d: review_one(d, tropes[d["id"]], a.model, api_key))
    with ThreadPoolExecutor(a.parallel) as pool, open(a.out, "a") as out:
        for row in pool.map(step, drafts):
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            print(f"{row['id']} {row['tone']} ok={row['review'].get('ok')} {row['review'].get('issues')}", file=sys.stderr)


def cmd_write(a: argparse.Namespace) -> None:
    api_key = os.environ[KEY_VAR]
    tropes = [json.loads(line) for line in open(a.input)]
    tones = list(TONES) if a.tone == "both" else [a.tone]
    jobs = [(t, tone) for t in tropes for tone in tones]
    with ThreadPoolExecutor(a.parallel) as pool, open(a.out, "a") as out:
        for row in pool.map(lambda j: write_one(j[0], j[1], a.model, api_key), jobs):
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            print(f"{row['id']} {row['tone']} passed={row['passed']} attempts={row['attempts']} share5={row['overlap']['share5']} run={row['overlap']['longest_run']} echo={row['overlap']['echo']}", file=sys.stderr)


def exportable(rows: list[dict], tone: str) -> dict[str, str]:
    """id -> text for the drafts of `tone` that passed the guard, the house style and the review."""
    return {r["id"]: r["text"].strip() for r in rows
            if r["tone"] == tone and r["passed"] and (r.get("review") or {}).get("ok") is True}


def cmd_export(a: argparse.Namespace) -> None:
    rows = [json.loads(line) for line in open(a.reviewed)]
    picked = exportable(rows, a.tone)
    into = Path(a.into)
    data = json.loads(into.read_text()) if into.exists() else {}
    data.update(picked)
    into.write_text(json.dumps(dict(sorted(data.items())), ensure_ascii=False, indent="\t") + "\n")
    held = sorted({r["id"] for r in rows if r["tone"] == a.tone} - picked.keys())
    print(f"exported {len(picked)}, held back {len(held)}: {', '.join(held)}", file=sys.stderr)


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


def fetch_one(trope_id: str, label: str, line: str, spoilers_off: bool) -> dict:
    url = MAIN + trope_id
    rows = crate("SELECT substr(description, 1, 4000) AS d FROM trope_catalog_page WHERE url = ? LIMIT 1", [url])
    titles = []
    for kind, table in (("movie", "movie"), ("show", "show")):
        titles += [
            {**r, "kind": kind}
            for r in crate(
                f"SELECT title, release_year FROM {table} WHERE tmdb_id IN "
                "(SELECT media_tmdb_id FROM trope WHERE url = ? AND media_type = ? LIMIT 20000) AND adult = false "
                f"ORDER BY goodwatch_overall_score_voting_count DESC NULLS LAST LIMIT {TITLES_PER_KIND}",
                [url, kind],
            )
        ]
    return {"id": trope_id, "label": label, "line": line, "spoilers_off": spoilers_off,
            "source": rows[0]["d"] if rows else "", "titles": titles}


def cmd_fetch(a: argparse.Namespace) -> None:
    lines = json.load(open(a.lines))
    spoilers = set(a.spoilers_off.split(",")) if a.spoilers_off else set()
    with open(a.out, "a") as out:
        for trope_id in a.ids.split(","):
            if trope_id not in lines:
                print(f"{trope_id}: no reviewed one-liner, skipped", file=sys.stderr)
                continue
            label, line = lines[trope_id]
            out.write(json.dumps(fetch_one(trope_id, label, line, trope_id in spoilers), ensure_ascii=False, default=str) + "\n")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--ids", required=True, help="comma-separated TV Tropes ids")
    f.add_argument("--lines", required=True, help="JSON: id -> [label, one-liner]")
    f.add_argument("--spoilers-off", default="", help="comma-separated ids whose page holds write-ups back (ending tropes)")
    f.add_argument("--out", required=True)
    w = sub.add_parser("write")
    w.add_argument("--in", dest="input", required=True)
    w.add_argument("--out", required=True)
    w.add_argument("--tone", choices=[*TONES, "both"], default="both")
    w.add_argument("--model", default=MODEL)
    w.add_argument("--parallel", type=int, default=6)
    r = sub.add_parser("review")
    r.add_argument("--in", dest="input", required=True, help="the inputs the drafts were written from")
    r.add_argument("--drafts", required=True)
    r.add_argument("--out", required=True)
    r.add_argument("--model", default=REVIEW_MODEL)
    r.add_argument("--revise", action="store_true", help="give a flagged draft one revision and a second review")
    r.add_argument("--writer", default=MODEL, help="the model that revises (--revise)")
    r.add_argument("--parallel", type=int, default=6)
    e = sub.add_parser("export")
    e.add_argument("--reviewed", required=True)
    e.add_argument("--tone", choices=list(TONES), required=True)
    e.add_argument("--into", required=True, help="the webapp's trope-descriptions.json (id -> text); merged")
    a = p.parse_args()
    {"fetch": cmd_fetch, "write": cmd_write, "review": cmd_review, "export": cmd_export}[a.cmd](a)


if __name__ == "__main__":
    main()
