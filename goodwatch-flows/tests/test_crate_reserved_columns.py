import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "windmill"))
from f.sync.models.crate_schemas import SCHEMAS

# CrateDB's reserved keywords (https://cratedb.com/docs/crate/reference/en/latest/sql/general/lexical-structure.html).
# A column named after one makes CREATE TABLE fail to parse, and every statement that names it unquoted fails too.
RESERVED = set(
    """all alter and any array as asc between by called case cast column constraint costs create cross
    current_date current_time current_timestamp current_schema current_user default delete deny desc describe
    directory distinct drop else end escape except exists extract false first for from full function grant group
    having if in index inner input insert intersect into is join last left like limit match natural not null nulls
    object offset on or order outer persistent recursive reset returns revoke right select session_user set some
    stratify table then transient true try_cast unbounded union update user using when where with""".split()
)


class ReservedColumnNames(unittest.TestCase):
    def test_no_column_is_named_after_a_reserved_keyword(self):
        clashes = [
            f"{table}.{column}"
            for table, spec in SCHEMAS.items()
            for column in spec["columns"]
            if column.lower() in RESERVED
        ]
        self.assertEqual(clashes, [])
