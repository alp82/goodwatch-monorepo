"""Measure saved curl HTML. Supply the guide and sitemap to check discoverability, too."""
import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree

VOID = set("area base br col embed hr img input link meta param source track wbr".split())


class Document(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.raw = path.read_bytes()
        self.stack = []
        self.text = []
        self.outside_noscript = []
        self.raw_body = []
        self.raw_outside_noscript = []
        self.title = []
        self.h1 = []
        self.headings = []
        self.graph = []
        self.footer_guide = []
        self.feed(self.raw.decode())
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in VOID:
            return
        classes = attrs.get("class", "").split()
        hidden = (
            (self.stack and self.stack[-1][1]) or tag in {"head", "script", "style", "svg", "template"}
            or "hidden" in attrs or "inert" in attrs or "sr-only" in classes
            # The homepage explicitly hides both in its noscript stylesheet.
            or bool({"taste", "taste-dock"}.intersection(classes))
        )
        self.stack.append((tag, hidden, attrs))
        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"}:
            self.headings.append(int(tag[1]))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                return

    def handle_data(self, data):
        if not self.stack:
            return
        tag, hidden, attrs = self.stack[-1]
        if tag == "title":
            self.title.append(data)
        if any(parent == "h1" for parent, _, _ in self.stack):
            self.h1.append(data)
        if tag == "script" and attrs.get("type") == "application/ld+json":
            self.graph.extend(json.loads(data).get("@graph", []))
        parents = {parent for parent, _, _ in self.stack}
        if "body" in parents and parents.isdisjoint({"script", "style", "svg", "template"}):
            self.raw_body.append(data)
            if "noscript" not in parents:
                self.raw_outside_noscript.append(data)
        if not hidden:
            if "body" in parents:
                self.text.append(data)
                if "noscript" not in parents:
                    self.outside_noscript.append(data)
            if "footer" in parents and any(
                parent == "a" and attributes.get("href") == "/use-with-ai"
                for parent, _, attributes in self.stack
            ):
                self.footer_guide.append(data)


def check_organization(org):
    assert org["contactPoint"] == {
        "@type": "ContactPoint", "contactType": "customer support",
        "email": "hello@goodwatch.app", "url": "https://goodwatch.app/support",
    }
    assert org["address"] == {
        "@type": "PostalAddress", "addressLocality": "Kassel", "addressCountry": "DE",
    }
    assert "telephone" not in org


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("home", type=Path)
    parser.add_argument("--guide", type=Path)
    parser.add_argument("--sitemap", type=Path)
    args = parser.parse_args()
    home = Document(args.home)
    text = " ".join(" ".join(home.text).split())
    ratio = len(text) / len(home.raw)
    for label, pieces in (
        ("Raw body including noscript", home.raw_body),
        ("Raw body excluding noscript", home.raw_outside_noscript),
        ("Visible including noscript", home.text),
        ("Visible excluding noscript", home.outside_noscript),
    ):
        chars = len(" ".join(" ".join(pieces).split()))
        print(f"{label}: {chars:,} characters / {len(home.raw):,} HTML bytes = {chars / len(home.raw):.2%}")
    if not (args.guide or args.sitemap):
        return
    if not (args.guide and args.sitemap):
        parser.error("--guide and --sitemap must be supplied together")
    guide = Document(args.guide)
    graph = {node["@type"]: node for node in home.graph}
    org, site = graph["Organization"], graph["WebSite"]
    check_organization(org)
    assert org["@id"] == site["publisher"]["@id"]
    for term in ("movie recommendations", "streaming availability", "TV show ratings"):
        assert term in org["knowsAbout"] and term in site["keywords"], term
        assert term.lower() in text.lower(), term
    assert "GoodWatch | Movie recommendations" in "".join(home.title)
    assert home.headings[0] == 1 and home.headings.count(1) == 1
    assert all(b <= a + 1 for a, b in zip(home.headings, home.headings[1:]))
    assert "MCP server" in "".join(home.footer_guide)
    assert "GoodWatch MCP server" in "".join(guide.title)
    assert "".join(guide.h1) == "GoodWatch MCP server"
    urls = ElementTree.parse(args.sitemap).findall(".//{*}loc")
    assert any(url.text == "https://goodwatch.app/use-with-ai" for url in urls)
    assert ratio >= 0.05, "Homepage text/HTML ratio must reach 5%"


if __name__ == "__main__":
    main()
