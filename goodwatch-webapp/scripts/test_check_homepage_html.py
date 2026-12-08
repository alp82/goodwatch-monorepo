import tempfile
import unittest
from pathlib import Path

from check_homepage_html import Document


class HomepageTextTest(unittest.TestCase):
    def test_counts_noscript_separately_and_ignores_non_content(self):
        html = """<html><head><title>Title</title></head><body>Movies 🎬
            <noscript><style>.x{color:red}</style><p>Reading view</p></noscript>
            <script>hydration()</script><template>Later</template><svg><title>Icon</title></svg>
            <span class="sr-only">Accessible label</span></body></html>"""
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "home.html"
            path.write_bytes(html.encode())
            doc = Document(path)
        for pieces, expected in (
            (doc.raw_body, "Movies 🎬 Reading view Accessible label"),
            (doc.raw_outside_noscript, "Movies 🎬 Accessible label"),
            (doc.text, "Movies 🎬 Reading view"),
            (doc.outside_noscript, "Movies 🎬"),
        ):
            self.assertEqual(" ".join(" ".join(pieces).split()), expected)
        self.assertEqual(len(doc.raw), len(html.encode()))


if __name__ == "__main__":
    unittest.main()
