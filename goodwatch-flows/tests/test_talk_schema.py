import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class TalkSchema(unittest.TestCase):
    def test_posts_are_keyed_by_id_and_soft_delete(self):
        spec = SCHEMAS["talk_post"]
        self.assertEqual(spec["primary_key"], ["id"])
        for column in ("list_id", "parent", "source", "body", "spoiler", "state", "check_result", "deleted_at"):
            self.assertIn(column, spec["columns"])
        self.assertNotIn("check", spec["columns"])
        self.assertFalse(spec["timestamps"])

    def test_one_review_row_per_member_and_title(self):
        spec = SCHEMAS["talk_review"]
        self.assertEqual(spec["primary_key"], ["user_id", "media_type", "tmdb_id"])
        for column in ("published_at", "state", "source", "deleted_at"):
            self.assertIn(column, spec["columns"])

    def test_one_reaction_and_hide_per_member_and_target(self):
        self.assertEqual(SCHEMAS["talk_reaction"]["primary_key"], ["target", "user_id"])
        self.assertIn("target_user_id", SCHEMAS["talk_reaction"]["columns"])
        self.assertEqual(SCHEMAS["talk_hidden"]["primary_key"], ["user_id", "target"])

    def test_first_review_chips_are_claimed_once_per_title_and_member(self):
        spec = SCHEMAS["talk_first_review"]
        self.assertEqual(spec["primary_key"], ["scope", "subject"])
        for column in ("user_id", "media_type", "tmdb_id", "published_at", "scored", "claimed_at", "ended_at"):
            self.assertIn(column, spec["columns"])
        self.assertFalse(spec["timestamps"])

    def test_share_lists_carry_who_can_comment(self):
        self.assertEqual(SCHEMAS["user_list"]["columns"]["comments"], "TEXT")


if __name__ == "__main__":
    unittest.main()
