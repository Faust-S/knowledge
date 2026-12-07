"""Check the built and optionally packaged guide catalogue against its source.
Only fixed diagnostic codes and counts are printed; no private content leaves the job.
"""
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ORIGIN = "https://market-ops.ru"
PREFIX = "/instructions/"
IMAGE = re.compile(r"/assets/instructions/[a-z0-9/-]+\.webp")

def need(ok, code):
    if not ok:
        raise ValueError("D08_GUIDE_" + code)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def normalized(value):
    return " ".join(value.split())

class Page(HTMLParser):
    def __init__(self, data):
        super().__init__(convert_charrefs=True)
        self.canonicals = []
        self.slugs = []
        self.steps = []
        self.images = []
        self.links = []
        self.text = []
        self.in_main = False
        self.ignored = None
        self.feed(data.decode("utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel") == "canonical":
            self.canonicals.append(a.get("href"))
        if tag == "main":
            self.in_main = True
            if "data-marketops-instruction" in a:
                self.slugs.append(a["data-marketops-instruction"])
        if not self.in_main:
            return
        if tag in ("script", "style"):
            self.ignored = tag
        if tag == "section" and re.fullmatch(r"step-\d+", a.get("id", "")):
            self.steps.append(a["id"])
        if tag == "img" and IMAGE.fullmatch(a.get("src", "")):
            self.images.append(tuple(a.get(k) for k in ("src", "width", "height", "alt", "loading")))
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])

    def handle_endtag(self, tag):
        if tag == "main":
            self.in_main = False
        if tag == self.ignored:
            self.ignored = None

    def handle_data(self, data):
        if self.in_main and self.ignored is None:
            self.text.append(data)

def inspect(site, archive=None):
    records = json.loads((site / "src/data/instructions.json").read_text(encoding="utf-8"))
    dist = site / "dist"
    need([a["number"] for a in records] == list(range(1, 69)), "NUMBERS")
    slugs = [a["slug"] for a in records]
    need(len(set(slugs)) == 68 and all(re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", x) for x in slugs), "SLUGS")
    paths = [PREFIX] + [PREFIX + slug + "/" for slug in slugs]
    members = set()
    z = zipfile.ZipFile(archive) if archive else None
    try:
        if z:
            members = set(z.namelist())
            need(len(members) == len(z.namelist()), "ZIP_DUPLICATE")
        def read(path):
            rel = path.lstrip("/")
            data = (dist / rel).read_bytes()
            if z:
                need(rel in members and z.read(rel) == data, "ZIP_BYTES")
            return data
        manifest = json.loads(read("/t3-offline-manifest.json"))
        need(manifest.get("domain_origin") == ORIGIN and manifest.get("complete_static_tree") is True, "MANIFEST")
        rows = manifest["files"]
        by_path = {r["path"]: r for r in rows}
        need(len(by_path) == len(rows), "MANIFEST_DUPLICATE")
        def covered(path, data, source=None):
            row = by_path.get(path, {})
            need(row.get("source") == source and row.get("bytes") == len(data) and row.get("sha256") == digest(data), "OFFLINE_COVERAGE")
        actual_pages = {"/" + p.relative_to(dist).as_posix() for p in (dist / "instructions").rglob("index.html")}
        need(actual_pages == {p + "index.html" for p in paths}, "PAGE_INVENTORY")
        sitemap = ET.fromstring(read("/sitemap.xml"))
        locs = Counter(x.text for x in sitemap.iter() if x.tag.split("}")[-1] == "loc")
        need(all(locs[ORIGIN + p] == 1 for p in paths), "SITEMAP")
        llms = read("/llms-full.txt").decode("utf-8")
        catalog = llms.split("URL: " + ORIGIN + PREFIX + "\n", 1)
        need(len(catalog) == 2, "LLMS_INDEX")
        guide_text = catalog[1].split("\n## ", 1)[0]
        index = Page(read(PREFIX + "index.html"))
        need(index.canonicals == [ORIGIN + PREFIX], "INDEX_CANONICAL")
        need({p for p in index.links if p.startswith(PREFIX) and p != PREFIX} == set(paths[1:]), "INDEX_LINKS")
        index_bytes = read(PREFIX + "index.html")
        covered(PREFIX + "index.html", index_bytes)
        covered(PREFIX, index_bytes, PREFIX + "index.html")
        screenshots = {}
        steps = placements = links = 0
        for i, a in enumerate(records):
            path = paths[i + 1]
            data = read(path + "index.html")
            covered(path + "index.html", data)
            covered(path, data, path + "index.html")
            page = Page(data)
            need(page.canonicals == [ORIGIN + path] and page.slugs == [a["slug"]], "PAGE_IDENTITY")
            need(page.steps == ["step-" + str(j) for j in range(1, len(a["steps"]) + 1)], "STEP_ORDER")
            expected_images = []
            text = normalized(" ".join(page.text))
            need(normalized(a["title"]) in text, "TITLE")
            marker = "URL: " + ORIGIN + path + "\n"
            need(guide_text.count(marker) == 1, "LLMS_ROUTE")
            block = guide_text.split(marker, 1)[1].split("\n### ", 1)[0]
            for paragraph in [a["summary"], *a["intro"], *a["outcome"], *(p for s in a["steps"] for p in s["paragraphs"])]:
                need(normalized(paragraph) in text and paragraph in block, "ARTICLE_TEXT")
            for question in a["questions"]:
                for value in (question["question"], question["answer"]):
                    need(normalized(value) in text and value in block, "FAQ_TEXT")
            for j, step in enumerate(a["steps"], 1):
                need("#step-" + str(j) in page.links, "CONTENTS")
                need(str(j) + ". " + step["title"] in block, "LLMS_STEP")
                image = step.get("image")
                if image:
                    src = image["src"]
                    need(IMAGE.fullmatch(src), "IMAGE_PATH")
                    expected_images.append((src, str(image["width"]), str(image["height"]), image["alt"], "lazy"))
                    need(src in page.links, "IMAGE_LINK")
                    identity = (image["bytes"], image["sha256"])
                    need(src not in screenshots or screenshots[src] == identity, "IMAGE_IDENTITY")
                    if src not in screenshots:
                        payload = read(src)
                        need((len(payload), digest(payload)) == identity, "IMAGE_BYTES")
                        covered(src, payload)
                        screenshots[src] = identity
                steps += 1
            need(page.images == expected_images, "IMAGE_ATTRIBUTES")
            placements += len(expected_images)
            expected_links = [l["href"] for l in a["links"]] + [s["action"]["href"] for s in a["steps"] if s.get("action")]
            need(all(h in page.links for h in expected_links), "ACTION_LINK")
            links += len(expected_links)
            need(PREFIX in page.links and (i == 0 or paths[i] in page.links) and (i == len(records)-1 or paths[i+2] in page.links), "PREV_NEXT")
        need((steps, len(screenshots), placements, links) == (487, 179, 193, 534), "EXPECTED_TOTALS")
        for name, value in [("PAGES", len(paths)), ("STEPS", steps), ("UNIQUE_IMAGES", len(screenshots)), ("IMAGE_PLACEMENTS", placements), ("LINKS", links), ("IMAGE_BYTES", sum(x[0] for x in screenshots.values()))]:
            print("D08_GUIDE_" + name + "=" + str(value))
        print("D08_GUIDE_RELEASE=PASS")
    finally:
        if z:
            z.close()

if __name__ == "__main__":
    try:
        inspect(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else None)
    except Exception as error:
        code = str(error)
        print(code if re.fullmatch(r"D08_GUIDE_[A-Z_]+", code) else "D08_GUIDE_READ_OR_PARSE_ERROR")
        sys.exit(1)
