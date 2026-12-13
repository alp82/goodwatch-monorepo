import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class BadgeSchema(unittest.TestCase):
    def test_first_landing_per_visitor(self):
        visit = SCHEMAS["user_share_visit"]
        self.assertEqual(visit["primary_key"], ["visitor_id"])
        self.assertFalse(visit["timestamps"])
        self.assertEqual(set(visit["columns"]), {
            "visitor_id", "owner_id", "source", "item", "landed_at",
            "titles", "first_title", "profile_opened", "invitee_id",
        })

    def test_receipts_and_progress_are_unique_per_member(self):
        for table, key in {
            "user_badge_activity": ["event_id"],
            "user_badge": ["badge"],
            "user_badge_step": ["badge", "step"],
            "user_badge_launch": [],
        }.items():
            spec = SCHEMAS[table]
            self.assertEqual(spec["clustered_by"], "user_id")
            self.assertEqual(spec["primary_key"], ["user_id", *key])
            self.assertFalse(spec["timestamps"])
        self.assertEqual(SCHEMAS["badge_generation"]["primary_key"], ["name"])
        self.assertEqual(SCHEMAS["badge_rarity"]["primary_key"], ["badge", "step"])
