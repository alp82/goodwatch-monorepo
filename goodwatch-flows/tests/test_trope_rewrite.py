"""Trope rewrite: the source builder, the check, the reply parser, staging and the repeat counts are pure; fixtures are
hand-written."""
from pathlib import Path
import json
import sys
import tempfile
import unittest
from argparse import Namespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import trope_rewrite as tr
from trope_rewrite_guard import LIMITS, overlap

SOURCE = (
    "A gadget is shown to the audience early in the story, lingering on screen for no clear reason. "
    "Much later, at the worst possible moment, the gadget turns out to be exactly what the hero needs. "
    "The rule comes from a playwright who said a rifle on the wall must be fired by the last act."
)
FRESH = (
    "Some props are introduced like guests who will clearly be back for the finale. The camera gives a "
    "flashlight a lingering close-up, a character mentions a weird hobby, and you start counting the minutes "
    "until it matters. Inception does it with a spinning top."
)
W = "https://tvtropes.org/pmwiki/pmwiki.php/"
TROPE = {
    "slug": "planted-gadget", "id": "PlantedGadget", "name": "Planted Gadget", "one_liner": "Shown early, used late.",
    "ending_trope": False, "movies": ["Inception (2010)"], "shows": [],
    "source": "A gadget is shown early. It is a kind of [foreshadowing](Main/Foreshadowing).", "full_source": SOURCE,
}


class GuardTest(unittest.TestCase):
    def test_fresh_text_passes(self):
        o = overlap(FRESH, SOURCE, ["Planted Gadget", "Inception"])
        self.assertTrue(o.passed, o)
        self.assertEqual(o.shared5, 0)

    def test_copied_sentence_fails_every_measure(self):
        draft = FRESH + " Much later, at the worst possible moment, the gadget turns out to be exactly what the hero needs."
        o = overlap(draft, SOURCE)
        self.assertGreater(o.share5, LIMITS["share5"])
        self.assertGreater(o.longest_run, LIMITS["longest_run"])
        self.assertIn("the gadget turns out to", o.shared_phrases)
        self.assertFalse(o.passed)

    def test_swapped_words_paraphrase_is_caught_by_echo(self):
        draft = ("A gizmo appears to the audience early in the story, lingering on screen without clear reason. "
                 "Viewers notice it.")
        o = overlap(draft, SOURCE)
        self.assertGreater(o.echo, LIMITS["echo"])
        self.assertFalse(o.passed)

    def test_kept_names_are_not_copying(self):
        source = "Breaking the Fourth Wall happens when Breaking the Fourth Wall is done."
        draft = "Characters keep Breaking the Fourth Wall in Deadpool, and Breaking the Fourth Wall is the point."
        self.assertEqual(overlap(draft, source, ["Breaking the Fourth Wall"]).longest_run, 1)
        self.assertGreater(overlap(draft, source).longest_run, 4)

    def test_curly_and_straight_apostrophes_match(self):
        o = overlap("It is the hero’s worst possible moment of the night.", "It is the hero's worst possible moment of the night.")
        self.assertEqual(o.share5, 1.0)


class SourceTest(unittest.TestCase):
    def doc(self, *blocks):
        return {"blocks": list(blocks)}

    def test_main_links_and_emphasis_become_markdown_others_stay_plain(self):
        text = "Anton Chekhov said: cut what the story can do without, or it is a Red Herring, very much so."
        at = lambda part: [text.index(part), text.index(part) + len(part)]
        doc = self.doc({"kind": "p", "text": text, "em": [at("much so")], "links": [
            [*at("Anton Chekhov"), W + "Creator/AntonChekhov"], [*at("cut what the story can do without"), W + "Main/TheLawOfConservationOfDetail"],
            [*at("Red Herring"), W + "Main/RedHerring"], [*at("very"), W + "Main/PlantedGadget"]]})
        self.assertEqual(tr.source_markdown(doc, "PlantedGadget"),
                         "Anton Chekhov said: [cut what the story can do without](Main/TheLawOfConservationOfDetail), "
                         "or it is a [Red Herring](Main/RedHerring), very *much so*.")

    def test_starts_past_boilerplate_and_stops_at_housekeeping(self):
        long = "A gadget shows up early in the story and nobody says why, until the end needs it badly."
        doc = self.doc({"kind": "p", "text": "Short."}, {"kind": "p", "text": "This page is about gadgets that show up early, and more words."},
                       {"kind": "p", "text": long}, {"kind": "list", "items": [{"depth": 0, "text": "One  item."}, {"depth": 1, "text": "Two."}]},
                       {"kind": "p", "text": "Compare Foreshadowing, which is different."}, {"kind": "p", "text": long})
        self.assertEqual(tr.source_markdown(doc, "X"), f"{long}\n\n- One item.\n  - Two.")

    def test_whitespace_folding_keeps_link_offsets(self):
        b = tr.norm_block({"text": "  A  b   Red Herring c", "links": [[9, 20, W + "Main/RedHerring"]]})
        self.assertEqual(b["text"], "A b Red Herring c")
        self.assertEqual(b["text"][b["links"][0][0]:b["links"][0][1]], "Red Herring")

    def test_slug_matches_the_webapp(self):
        self.assertEqual(tr.slug_of("HeroicBSOD"), "heroic-bsod")
        self.assertEqual(tr.slug_of("AIIsACrapshoot"), "ai-is-a-crapshoot")


class CheckTest(unittest.TestCase):
    def test_fresh_draft_with_its_link_passes(self):
        c = tr.check(FRESH + " It is cousin to [planting a clue](Main/Foreshadowing).", TROPE, [])
        self.assertTrue(c["passed"], c)
        self.assertEqual(c["links"], [1, 1])

    def test_dropped_stray_and_self_links_fail(self):
        self.assertIn("drops source links: Main/Foreshadowing", tr.check(FRESH, TROPE, [])["reasons"])
        for link in ("Main/RedHerring", "Main/PlantedGadget"):
            c = tr.check(FRESH + f" [x](Main/Foreshadowing) [y]({link}).", TROPE, [])
            self.assertTrue(any("doesn't link" in r for r in c["reasons"]), c)

    def test_markup_outside_the_four_marks_fails(self):
        for extra in ("\n\n- a list item.", " See https://example.com.", " A `code` span.", " An *open emphasis.", " A ||half spoiler."):
            c = tr.check(FRESH + " [x](Main/Foreshadowing)." + extra, TROPE, [])
            self.assertIn("markup outside the four marks", c["reasons"], extra)

    def test_a_spoiler_mark_is_format_and_the_copy_check_reads_its_words(self):
        c = tr.check(FRESH + " ||In the end [the gadget](Main/Foreshadowing) *saves* them.||", TROPE, [])
        self.assertTrue(c["passed"], c)
        self.assertEqual(tr.plain("A ||b *c*|| d."), "A b c d.")
        c = tr.check(FRESH + " [x](Main/Foreshadowing) ||one.\n\ntwo.||", TROPE, [])
        self.assertIn("a spoiler mark spans paragraphs", c["reasons"])

    def test_copy_check_runs_on_plain_text_and_against_the_voice_examples(self):
        copied = FRESH + " [Much later](Main/Foreshadowing), at the worst possible moment, the gadget turns out to be exactly what the hero needs."
        self.assertTrue(any("repeats the source" in r for r in tr.check(copied, TROPE, [])["reasons"]))
        example = [{"name": "Car Fu", "text": "Sometimes the best weapon you could possibly use is the one you drive around town."}]
        lifted = FRESH + " [x](Main/Foreshadowing). Sometimes the best weapon you could possibly use is the one you drive."
        self.assertTrue(any("voice example Car Fu" in r for r in tr.check(lifted, TROPE, example)["reasons"]))


class ReplyTest(unittest.TestCase):
    def test_reads_json_lines_for_the_batch_only(self):
        reply = '```\n{"slug": "a", "text": "One.\\n\\nTwo."}\nnoise\n{"slug": "zz", "text": "Other."}\n{"slug": "b", "text": ""}\n```'
        self.assertEqual(tr.parse_reply(reply, ["a", "b"]), {"a": "One.\n\nTwo."})

    def test_prompt_carries_the_source_and_the_failure_reasons(self):
        p = tr.batch_prompt("METHOD", [TROPE])
        self.assertIn("[foreshadowing](Main/Foreshadowing)", p)
        self.assertNotIn("full_source", p)
        failed = {"planted-gadget": {"text": "Old draft.", "check": {"reasons": ["drops source links: Main/Foreshadowing"]}}}
        self.assertIn("drops source links: Main/Foreshadowing", tr.batch_prompt("METHOD", [TROPE], failed))


class StageTest(unittest.TestCase):
    def test_latest_round_decides_and_failures_go_to_hand_review(self):
        rows = [
            {"slug": "a", "id": "A", "round": 0, "text": "Old.", "check": {"passed": False}},
            {"slug": "a", "id": "A", "round": 1, "text": "New.", "check": {"passed": True}},
            {"slug": "b", "id": "B", "round": 2, "text": "Still copied.", "check": {"passed": False}},
        ]
        with tempfile.TemporaryDirectory() as d:
            pack, drafts, out = (Path(d) / n for n in ("pack.jsonl", "drafts.jsonl", "staging.json"))
            pack.write_text("".join(json.dumps({"slug": s, "id": s.upper()}) + "\n" for s in "abc"))
            drafts.write_text("".join(json.dumps(r) + "\n" for r in rows))
            tr.cmd_stage(Namespace(pack=str(pack), drafts=str(drafts), out=str(out)))
            got = json.loads(out.read_text())
        self.assertEqual(got, {"descriptions": {"A": "New."}, "hand_review": ["b"], "missing": ["c"]})


class RepeatsTest(unittest.TestCase):
    def test_counts_openers_closers_and_tics_with_names_masked(self):
        pack = {s: {**TROPE, "name": n} for s, n in (("a", "Alpha Trope"), ("b", "Beta Trope"))}
        texts = {"a": "Every story needs Alpha Trope. It is rather odd. That's the deal.",
                 "b": "Every story needs Beta Trope. Quite rather odd. That's the deal."}
        r = tr.repeats(texts, pack)
        self.assertEqual(r["openers"][0][:2], ["every story needs", 2])
        self.assertEqual(r["closers"][0][:2], ["that's the deal", 2])
        self.assertIn(["rather", 2], [list(x) for x in r["tics"]])


if __name__ == "__main__":
    unittest.main()
