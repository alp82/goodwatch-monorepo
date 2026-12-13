import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class LeaderboardSchema(unittest.TestCase):
    def test_one_value_per_member_category_and_period(self):
        spec = SCHEMAS["leaderboard_value"]
        self.assertEqual(spec["primary_key"], ["period", "period_start", "category", "user_id"])
        self.assertEqual(
            set(spec["columns"]),
            {"period", "period_start", "category", "user_id", "value", "updated_at"},
        )
        self.assertFalse(spec["timestamps"])
