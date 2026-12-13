import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class UserBlockCase(unittest.TestCase):
    def test_directed_pair(self):
        spec = SCHEMAS["user_block"]
        self.assertEqual(spec["columns"], {
            "blocker_id": "TEXT NOT NULL",
            "blocked_id": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        })
        self.assertEqual(spec["primary_key"], ["blocker_id", "blocked_id"])
        self.assertEqual(spec["shards"], 1)
        self.assertEqual(spec["replicas"], "0-1")
        self.assertIs(spec["timestamps"], False)
