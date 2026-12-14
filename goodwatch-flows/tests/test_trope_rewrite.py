"""Trope rewrite: the overlap guard, house style and export are pure; fixtures are hand-written."""
from pathlib import Path
import sys
import unittest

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
TROPE = {"id": "PlantedGadget", "label": "Planted Gadget", "line": "Shown early, used late.",
         "titles": [{"title": "Inception", "release_year": 2010, "kind": "movie"}], "source": SOURCE}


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


class HouseStyleTest(unittest.TestCase):
    def words(self, n):
        return " ".join(["word"] * (n - 1)) + " end."

    def test_length_dash_wiki_words_and_cut_off(self):
        self.assertEqual(tr.house_style(self.words(80), TROPE), [])
        self.assertIn("40 words, outside 60-150", tr.house_style(self.words(40), TROPE))
        self.assertIn("uses an em dash", tr.house_style(self.words(80) + " A — B.", TROPE))
        self.assertTrue(any("wiki" in r for r in tr.house_style(self.words(80) + " See KickTheDog too.", TROPE)))
        self.assertTrue(any("wiki" in r for r in tr.house_style(self.words(80) + " This trope rules.", TROPE)))
        self.assertIn("stops mid-sentence", tr.house_style(self.words(80) + " and then the", TROPE))
        self.assertIn("opens with the trope's name followed by 'is'", tr.house_style("Planted Gadget is " + self.words(80), TROPE))

    def test_stock_closers_are_rejected(self):
        for closer in ("Spotting it is half the fun.", "The pleasure is in the gap."):
            self.assertTrue(any("stock phrase" in r for r in tr.house_style(self.words(80) + " " + closer, TROPE)))

    def test_name_is_opener_matches_curly_apostrophes_and_articles(self):
        t = {**TROPE, "label": "Chekhov's Gun"}
        for opener in ("Chekhov’s gun is a detail. ", "The Chekhov's Gun means this. "):
            self.assertIn("opens with the trope's name followed by 'is'", tr.house_style(opener + self.words(80), t))

    def test_two_hump_names_are_not_wiki_words(self):
        self.assertEqual(tr.house_style(self.words(80) + " DiCaprio and McConaughey agree.", TROPE), [])


class PromptTest(unittest.TestCase):
    def test_sensitive_tropes_get_the_care_rule_in_every_tone(self):
        dark = {**TROPE, "id": "DrivenToSuicide", "label": "Driven to Suicide"}
        for tone in tr.TONES:
            self.assertIn("no jokes about", tr.system_prompt(dark, tone))
            self.assertNotIn("no jokes about", tr.system_prompt(TROPE, tone))

    def test_user_prompt_never_carries_the_source(self):
        self.assertNotIn("gadget turns out", tr.user_prompt(TROPE))
        self.assertIn("Inception (2010, movie)", tr.user_prompt(TROPE))


class ExportTest(unittest.TestCase):
    def test_only_passed_and_reviewed_drafts_of_the_tone(self):
        rows = [
            {"id": "A", "tone": "dry", "text": "Good. ", "passed": True, "review": {"ok": True}},
            {"id": "B", "tone": "dry", "text": "Flagged.", "passed": True, "review": {"ok": False}},
            {"id": "C", "tone": "dry", "text": "Copied.", "passed": False, "review": {"ok": True}},
            {"id": "D", "tone": "dry", "text": "Unreviewed.", "passed": True},
            {"id": "E", "tone": "wit", "text": "Other tone.", "passed": True, "review": {"ok": True}},
        ]
        self.assertEqual(tr.exportable(rows, "dry"), {"A": "Good."})


if __name__ == "__main__":
    unittest.main()
