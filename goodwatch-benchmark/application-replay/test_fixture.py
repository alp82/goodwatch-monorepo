import json
from pathlib import Path
import tempfile
import unittest
from fixture import Fixture


class FixtureSafetyTests(unittest.TestCase):
    def test_member_records_and_unrelated_tables_cannot_be_imported(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "input.json"
            for name in ["user_score", "auth_user", "unrelated"]:
                path.write_text(
                    json.dumps(
                        {
                            name: {
                                "ddl": 'CREATE TABLE IF NOT EXISTS "doc"."'
                                + name
                                + '"',
                                "cols": [],
                                "rows": [["private"]],
                            }
                        }
                    )
                )
                with self.assertRaises(ValueError):
                    Fixture.read_export(path)

    def test_owned_cleanup_refuses_a_mismatched_container(self):
        fixture = Fixture.__new__(Fixture)
        fixture.name = "owned"
        fixture.owned = ["other"]
        fixture.network_created = False
        fixture.inspect = lambda name: {
            "Config": {"Labels": {"goodwatch.application-replay": "different"}}
        }
        calls = []

        def docker(*args):
            calls.append(args)
            return "other" if args[0] == "ps" else ""

        fixture.docker = docker
        with self.assertRaises(RuntimeError):
            fixture.close()
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], "ps")

    def test_empty_member_schema_is_accepted_without_records(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "schema.json"
            value = {
                "user_score": {
                    "ddl": 'CREATE TABLE IF NOT EXISTS "doc"."user_score"',
                    "cols": [],
                    "rows": [],
                }
            }
            path.write_text(json.dumps(value))
            self.assertEqual(Fixture.read_export(path), value)

    def test_cleanup_attempts_remaining_owned_containers_after_failure(self):
        fixture = Fixture.__new__(Fixture)
        fixture.name = "owned"
        fixture.owned = ["healthy", "failed"]
        fixture.network_created = False
        fixture.inspect = lambda name: {
            "Config": {"Labels": {"goodwatch.application-replay": "owned"}}
        }
        calls = []

        def docker(*args):
            calls.append(args)
            if args[0] == "ps":
                return "healthy\nfailed"
            if args[0] == "stop" and args[-1] == "failed":
                raise RuntimeError("Injected stop failure")
            return ""

        fixture.docker = docker
        with self.assertRaises(RuntimeError):
            fixture.close()
        self.assertIn(("rm", "-v", "healthy"), calls)
