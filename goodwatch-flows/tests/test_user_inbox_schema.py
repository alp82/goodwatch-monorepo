import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class UserInboxSchema(unittest.TestCase):
    def test_one_gathered_line_per_member_and_id(self):
        spec = SCHEMAS["user_inbox"]
        self.assertEqual(spec["primary_key"], ["user_id", "id"])
        self.assertEqual(spec["clustered_by"], "user_id")
        self.assertEqual(
            set(spec["columns"]),
            {
                "user_id", "id", "kind", "subject", "actor_ids", "reactions", "counts",
                "created_at", "updated_at", "read_at",
            },
        )
        self.assertEqual(spec["columns"]["actor_ids"], "ARRAY(TEXT)")
        # Any emoji can be a reaction; a dynamic object would turn each one into a column.
        self.assertEqual(spec["columns"]["reactions"], "OBJECT(IGNORED)")
        self.assertFalse(spec["timestamps"])

    def test_weekly_email_sent_once_per_member_and_week(self):
        spec = SCHEMAS["user_weekly_email"]
        self.assertEqual(spec["primary_key"], ["user_id", "week"])
        self.assertEqual(spec["clustered_by"], "user_id")
        self.assertEqual(set(spec["columns"]), {"user_id", "week", "sent_at", "lines", "state"})
        self.assertFalse(spec["timestamps"])

    def test_a_premiere_is_told_once_per_member_and_title(self):
        spec = SCHEMAS["user_weekly_premiere"]
        self.assertEqual(spec["primary_key"], ["user_id", "title_key"])
        self.assertEqual(spec["clustered_by"], "user_id")
        self.assertEqual(set(spec["columns"]), {"user_id", "title_key", "week", "service_ids"})
        self.assertEqual(spec["columns"]["title_key"], "LONG NOT NULL")
        self.assertFalse(spec["timestamps"])

    def test_weekly_picks_are_keyed_by_member_week_and_position(self):
        spec = SCHEMAS["user_weekly_pick"]
        self.assertEqual(spec["primary_key"], ["user_id", "week", "slot"])
        self.assertEqual(spec["clustered_by"], "user_id")
        self.assertEqual(spec["columns"]["title_key"], "LONG NOT NULL")
        self.assertFalse(spec["timestamps"])
