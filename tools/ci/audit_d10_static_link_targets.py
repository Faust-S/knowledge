"""Read-only inventory of physical link targets before T3 Host assembly.

This is not a replacement for the original link checker. No private routes,
HTML, labels, source paths, or exception messages are emitted.
"""
import argparse
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit

ASSET = re.compile(r"\.(png|jpe?g|svg|webp|gif|ico|css|js|mjs|map|json|xml|txt|pdf|woff2?|ttf|otf|mp4|webm|avif)$", re.I)
GUIDE = re.compile(r"(?:^|/)(?:instructions?|guides?|instruktsii|instrukcii)(?:/|$)", re.I)
# Fixed known public Host document paths; other workspace targets are counted separately.
HOST_DOCUMENTS = frozenset(("/workspace/", "/workspace/exchange/", "/workspace/lifecycle/", "/workspace/studio/"))
CLASSES = ("HOST_DOCUMENT", "OTHER_WORKSPACE", "GUIDE", "OTHER")

class Anchors(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hrefs = []
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            href = dict(attrs).get("href")
            if isinstance(href, str):
                self.hrefs.append(href)

def target_class(route):
    if route.rstrip("/") + "/" in HOST_DOCUMENTS:
        return "HOST_DOCUMENT"
    if route == "/workspace" or route.startswith("/workspace/"):
        return "OTHER_WORKSPACE"
    if GUIDE.search(route):
        return "GUIDE"
    return "OTHER"

def inspect(root):
    root = root.resolve()
    counts = Counter()
    pairs = {k: set() for k in CLASSES}
    targets = {k: set() for k in CLASSES}
    counts["ROOT_PRESENT"] = int(root.is_dir())
    if not root.is_dir():
        return counts, pairs, targets
    for file in sorted(root.rglob("*.html")):
        if not file.is_file() or file.is_symlink():
            continue
        counts["HTML_FILES"] += 1
        source = "/" + file.relative_to(root).as_posix()
        guide_source = bool(GUIDE.search(source))
        counts["GUIDE_HTML_FILES"] += int(guide_source)
        parser = Anchors()
        parser.feed(file.read_text(encoding="utf-8", errors="replace"))
        for href in parser.hrefs:
            if not href.startswith("/") or href.startswith("//"):
                continue
            # Match the original checker: ignore fragments, query, and asset hrefs.
            route = href.split("#", 1)[0].split("?", 1)[0]
            if route == "/" or ASSET.search(route):
                continue
            counts["INTERNAL_LINKS"] += 1
            if not route.endswith("/") and not route.lower().endswith(".html"):
                counts["NO_SLASH_OCCURRENCES"] += 1
            if "//" in route:
                counts["REPEATED_SLASH_OCCURRENCES"] += 1
            try:
                path = root / route.lstrip("/")
                path = path if route.lower().endswith(".html") else path / "index.html"
                valid = path.resolve().is_relative_to(root) and path.is_file()
            except (OSError, ValueError):
                valid = False
            if valid:
                continue
            # This is physical absence, not proof of a broken Apache redirect.
            key = target_class(route)
            counts[key + "_MISSING_OCCURRENCES"] += 1
            counts[key + "_MISSING_FROM_GUIDE"] += int(guide_source)
            pairs[key].add((source, route))
            targets[key].add(route)
    return counts, pairs, targets

def render(root):
    counts, pairs, targets = inspect(root)
    keys = ("ROOT_PRESENT","HTML_FILES","GUIDE_HTML_FILES","INTERNAL_LINKS",
            "NO_SLASH_OCCURRENCES","REPEATED_SLASH_OCCURRENCES")
    result = {key: counts[key] for key in keys}
    for key in CLASSES:
        for suffix in ("_MISSING_OCCURRENCES", "_MISSING_FROM_GUIDE"):
            result[key + suffix] = counts[key + suffix]
        result[key + "_MISSING_PAIRS"] = len(pairs[key])
        result[key + "_MISSING_UNIQUE"] = len(targets[key])
    return "\n".join(f"D10_STATIC_LINK_{k}={v}" for k,v in result.items())

def self_test():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        page = root / "instructions" / "private-sentinel"
        page.mkdir(parents=True)
        (page / "index.html").write_text(
            '<a href="/workspace/">a</a><a href="/workspace/">b</a>'
            '<a href="/workspace/studio?x=1">c</a>'
            '<a href="/private-sentinel/">d</a><a href="/asset.png">e</a>'
            '<a href="/instructions/private-sentinel/">f</a>', encoding="utf8")
        result = render(root)
        expected = {"ROOT_PRESENT":1,"HTML_FILES":1,"GUIDE_HTML_FILES":1,
                    "INTERNAL_LINKS":5,"NO_SLASH_OCCURRENCES":1,
                    "HOST_DOCUMENT_MISSING_OCCURRENCES":3,
                    "HOST_DOCUMENT_MISSING_FROM_GUIDE":3,
                    "HOST_DOCUMENT_MISSING_PAIRS":2,"HOST_DOCUMENT_MISSING_UNIQUE":2,
                    "OTHER_MISSING_UNIQUE":1,"GUIDE_MISSING_UNIQUE":0}
        if not all(f"D10_STATIC_LINK_{k}={v}" in result.splitlines() for k,v in expected.items()):
            raise RuntimeError("D10_STATIC_LINK_SELF_TEST_COUNTS")
        if "private-sentinel" in result:
            raise RuntimeError("D10_STATIC_LINK_SELF_TEST_REDACTION")
        if "D10_STATIC_LINK_ROOT_PRESENT=0" not in render(root / "absent"):
            raise RuntimeError("D10_STATIC_LINK_SELF_TEST_ABSENT")
    print("D10_STATIC_LINK_SELF_TEST=PASS")

def main():
    p = argparse.ArgumentParser()
    p.add_argument("root", nargs="?")
    p.add_argument("--self-test", action="store_true")
    a = p.parse_args()
    if a.self_test:
        self_test()
    elif a.root:
        print(render(Path(a.root)))
    else:
        p.error("root or --self-test required")
if __name__ == "__main__":
    main()
