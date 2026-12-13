import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class MemberEventSchema(unittest.TestCase):
    def test_one_row_per_member_and_event_id(self):
        self.assertEqual(SCHEMAS["member_event"], {
            "columns": {
                "user_id": "TEXT NOT NULL", "id": "TEXT NOT NULL", "kind": "TEXT NOT NULL",
                "media_type": "TEXT", "tmdb_id": "INTEGER", "subject": "TEXT",
                "occurred_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
            },
            "primary_key": ["user_id", "id"], "clustered_by": "user_id",
            "shards": 1, "timestamps": False, "replicas": "0-1",
        })

    def test_stores_no_score_text_or_visibility(self):
        columns = set(SCHEMAS["member_event"]["columns"])
        for leak in ("score", "review", "text", "visibility", "title"):
            self.assertNotIn(leak, columns)


if __name__ == "__main__":
    unittest.main()
