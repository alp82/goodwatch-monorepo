import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class UserFollowCase(unittest.TestCase):
    def test_directed_pair(self):
        spec = SCHEMAS["user_follow"]
        self.assertEqual(spec["columns"], {
            "follower_id": "TEXT NOT NULL",
            "followee_id": "TEXT NOT NULL",
            "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        })
        self.assertEqual(spec["primary_key"], ["follower_id", "followee_id"])
        self.assertEqual(spec["shards"], 1)
        self.assertEqual(spec["replicas"], "0-1")
        self.assertIs(spec["timestamps"], False)
