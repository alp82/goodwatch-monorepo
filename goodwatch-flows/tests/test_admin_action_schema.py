import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS


class AdminActionCase(unittest.TestCase):
    def test_columns_the_webapp_writes(self):
        spec = SCHEMAS["admin_action"]
        self.assertEqual(
            list(spec["columns"]),
            ["id", "actor", "action", "target", "detail", "state", "created_at", "undone_at"],
        )
        self.assertEqual(spec["primary_key"], ["id"])
        self.assertEqual(spec["replicas"], "0-1")
        self.assertIs(spec["timestamps"], False)
