import json
import tempfile
import unittest
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import Mock, patch

import googlebot_fetches as bots

END = datetime(2026, 12, 13, tzinfo=UTC)


class Fetches(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    @patch("ipaddress.ip_address", new=lambda address: address)
    def test_domain_and_forward_match_required(self):
        with (
            patch("socket.gethostbyaddr") as reverse,
            patch("socket.getaddrinfo") as forward,
        ):
            forward.return_value = [(None,) * 4 + (("client",),)]
            for domain, result in [
                ("crawl.googlebot.com.", "googlebot"),
                ("x.google.com", "googlebot"),
                ("x.search.msn.com", "bingbot"),
                ("badgooglebot.com", None),
                ("x.googlebot.com.example", None),
            ]:
                reverse.return_value = (domain, [], [])
                self.assertEqual(bots.identity("client"), result)
            reverse.return_value = ("crawl.googlebot.com", [], [])
            self.assertIsNone(bots.identity("other"))
            forward.side_effect = OSError
            self.assertIsNone(bots.identity("client"))

    def test_families_and_types(self):
        self.assertEqual(bots.family("Mobile Googlebot/2"), "googlebot-smartphone")
        self.assertEqual(bots.family("Googlebot-Image"), "googlebot-image")
        self.assertEqual(bots.family("Googlebot/2"), "googlebot-desktop")
        self.assertEqual(bots.family("BingBot/2"), "bingbot")
        paths = [
            "/show/1",
            "/person/2",
            "/movies/genre",
            "/movie/1/tropes",
            "/assets/file",
        ]
        self.assertEqual(
            list(map(bots.page_type, paths)),
            ["title", "person", "hub", "trope", "other"],
        )

    def test_archive_and_join(self):
        row = {
            "clientIP": "client",
            "userAgent": "Googlebot",
            "clientRequestPath": "/movie/1",
            "clientRequestHTTPHost": bots.DOMAIN,
            "datetime": "stamp",
            "verifiedBotCategory": "Crawler",
        }
        with patch.object(bots, "identity", return_value="googlebot") as lookup:
            bots.archive(
                self.root,
                bots.windows(
                    END - 7 * bots.DAY,
                    END,
                    lambda a, b: [
                        row,
                        row,
                        dict(row, userAgent="bingbot"),
                        dict(row, clientRequestPath="/u/private"),
                    ],
                ),
            )
            lookup.assert_called_once_with("client")
        data = json.loads((self.root / "2026-12-12.json").read_text())
        self.assertFalse(data["events"][2]["verified"])
        self.assertIsNone(data["events"][0]["status"])
        states = {
            "https://goodwatch.app/movie/1": "indexed",
            "https://goodwatch.app/u/private": "indexed",
        }
        bots.write(
            self.root / "inspection-2026-12-05.json", dict.fromkeys(states, "unknown")
        )
        with (
            patch.object(bots, "REPORTS", self.root),
            patch.object(bots, "inspect", return_value=states) as inspect,
        ):
            bots.report(self.root, END)
            inspect.assert_called_once_with(self.root, set(states), "2026-12-12")
        raw = (self.root / "googlebot-index-2026-12-12.json").read_text()
        self.assertNotIn("/u/", raw)
        self.assertNotIn("client", raw)
        result = json.loads(raw)
        self.assertEqual(result["verified_google_fetches"], 21)
        self.assertEqual(len(result["changes"]), 2)
        self.assertEqual(result["page_coverage"], {"indexed": 1})

    def test_quota_and_resume(self):
        gsc = Mock()
        gsc.inspect_url.return_value = {
            "inspectionResult": {"indexStatusResult": {"coverageState": "indexed"}}
        }
        with (
            patch.dict("sys.modules", {"gsc": gsc}),
            patch.object(bots, "LIMIT", 1),
            patch("time.sleep"),
        ):
            for day in ("first", "first", "second"):
                result = bots.inspect(self.root, {"a", "b"}, day)
                self.assertEqual(len(result), int(day == "first"))
            gsc.inspect_url.assert_called_once_with("a")

    def test_windows_are_contiguous(self):
        start = END - bots.DAY * 1.5
        windows = list(bots.windows(start, END, lambda a, b: []))
        self.assertEqual(len(windows), 2)
        self.assertEqual(windows[0][1], windows[1][0])
        self.assertEqual(windows[-1][1], END.isoformat())
