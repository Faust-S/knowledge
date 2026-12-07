"""Isolated positive and negative controls for the release checker.
The generated fixture deliberately has no product code or real screenshots.
"""
import contextlib
import html
import importlib.util
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("checker", Path(__file__).with_name("d08-guide-release-check.py"))
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

class GuideReleaseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.site = Path(self.tmp.name)
        self.dist = self.site / "dist"
        self.records = []
        self.paths = ["/instructions/"] + [f"/instructions/guide-{i}/" for i in range(1, 69)]
        self.make_fixture()

    def write(self, path, data):
        p = self.dist / path.lstrip("/")
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data.encode("utf-8") if isinstance(data, str) else data)

    @staticmethod
    def link(href):
        return '<a href="' + html.escape(href, quote=True) + '">Link</a>'

    def seal(self):
        rows = []
        for p in sorted(self.dist.rglob("*")):
            if not p.is_file() or p.name == "t3-offline-manifest.json":
                continue
            data = p.read_bytes()
            path = "/" + p.relative_to(self.dist).as_posix()
            row = {"path": path, "bytes": len(data), "sha256": checker.digest(data)}
            rows.append(row)
            if path.endswith("/index.html"):
                rows.append({**row, "path": path[:-len("index.html")], "source": path})
        self.write("t3-offline-manifest.json", json.dumps({"domain_origin": checker.ORIGIN, "complete_static_tree": True, "files": rows}))

    def make_fixture(self):
        O = checker.ORIGIN
        image_ordinal = 0
        llms = ["## Instructions", "URL: " + O + self.paths[0], ""]
        self.write(self.paths[0] + "index.html", '<link rel="canonical" href="' + O + self.paths[0] + '"><main>' + "".join(map(self.link, self.paths[1:])) + "</main>")
        for i in range(1, 69):
            path = self.paths[i]
            slug = "guide-" + str(i)
            a = {"number": i, "slug": slug, "title": f"Title {i}", "summary": f"Summary {i}", "intro": [f"Intro {i}"], "outcome": [f"Outcome {i}"], "questions": [{"question": f"Question {i}", "answer": f"Answer {i}"}], "steps": [], "links": []}
            parts = ['<link rel="canonical" href="' + O + path + '"><main data-marketops-instruction="' + slug + '">', f"<h1>{a['title']}</h1>", "<p>" + a["summary"] + "</p><p>" + a["intro"][0] + "</p>"]
            llms.extend(["### " + a["title"], "URL: " + O + path, a["summary"], *a["intro"]])
            for j in range(1, 9 if i <= 11 else 8):
                s = {"title": f"Step {i}.{j}", "paragraphs": [f"Paragraph {i}.{j} & details"]}
                parts.append(self.link("#step-" + str(j)) + '<section id="step-' + str(j) + '"><h2>' + s["title"] + "</h2><p>" + html.escape(s["paragraphs"][0]) + "</p>")
                llms.extend([str(j) + ". " + s["title"], *s["paragraphs"]])
                if j <= (2 if i <= 11 else 3):
                    image_ordinal += 1
                    k = (image_ordinal - 1) % 179 + 1
                    src = f"/assets/instructions/control/image-{k}.webp"
                    data = f"synthetic image bytes {k}".encode()
                    self.write(src, data)
                    image = {"src": src, "width": 120, "height": 50, "alt": f"Control {k}", "bytes": len(data), "sha256": checker.digest(data)}
                    s["image"] = image
                    parts.append(self.link(src) + f'<img src="{src}" width="120" height="50" alt="Control {k}" loading="lazy">')
                if j == 1:
                    s["action"] = {"href": f"/tools/action-{i}/", "label": "Action"}
                    parts.append(self.link(s["action"]["href"]))
                parts.append("</section>")
                a["steps"].append(s)
            for j in range(7 if i <= 58 else 6):
                a["links"].append({"href": f"/tools/related-{i}-{j}/", "label": "Related"})
            parts.extend(self.link(l["href"]) for l in a["links"])
            parts.extend(self.link(p) for p in [self.paths[0], *([self.paths[i-1]] if i > 1 else []), *([self.paths[i+1]] if i < 68 else [])])
            parts.extend(f"<p>{html.escape(t)}</p>" for t in [*a["outcome"], a["questions"][0]["question"], a["questions"][0]["answer"]])
            parts.append("</main>")
            llms.extend([*a["outcome"], a["questions"][0]["question"], a["questions"][0]["answer"], ""])
            self.write(path + "index.html", "".join(parts))
            self.records.append(a)
        llms.append("## Glossary")
        self.write("llms-full.txt", "\n".join(llms))
        self.write("sitemap.xml", '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join("<url><loc>" + O + p + "</loc></url>" for p in self.paths) + "</urlset>")
        source = self.site / "src/data/instructions.json"
        source.parent.mkdir(parents=True)
        source.write_text(json.dumps(self.records), encoding="utf-8")
        self.seal()

    def inspect(self, archive=None):
        with contextlib.redirect_stdout(io.StringIO()):
            checker.inspect(self.site, archive)

    def modify(self, path, before, after):
        p = self.dist / path.lstrip("/")
        data = p.read_text(encoding="utf-8")
        self.assertIn(before, data)
        p.write_text(data.replace(before, after, 1), encoding="utf-8")
        self.seal()

    def archive(self, corrupt=False):
        path = self.site / "test.zip"
        with zipfile.ZipFile(path, "w") as z:
            for p in sorted(self.dist.rglob("*")):
                if p.is_file():
                    name = p.relative_to(self.dist).as_posix()
                    data = p.read_bytes()
                    if corrupt and name == "instructions/guide-1/index.html":
                        data += b"wrong"
                    z.writestr(name, data)
        return path

    def test_complete_tree_and_zip(self):
        self.inspect()
        self.inspect(self.archive())

    def test_hidden_script_cannot_replace_visible_paragraph(self):
        self.modify("instructions/guide-1/index.html", "<p>Paragraph 1.1 &amp; details</p>", "<script>Paragraph 1.1 & details</script>")
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_ARTICLE_TEXT$"):
            self.inspect()

    def test_image_bytes_even_with_updated_offline_manifest(self):
        self.write(self.records[0]["steps"][0]["image"]["src"], b"wrong bytes")
        self.seal()
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_IMAGE_BYTES$"):
            self.inspect()

    def test_missing_offline_alias(self):
        p = self.dist / "t3-offline-manifest.json"
        m = json.loads(p.read_text())
        m["files"] = [r for r in m["files"] if r["path"] != self.paths[1]]
        p.write_text(json.dumps(m))
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_OFFLINE_COVERAGE$"):
            self.inspect()

    def test_missing_sitemap_entry(self):
        self.modify("sitemap.xml", "<url><loc>" + checker.ORIGIN + self.paths[1] + "</loc></url>", "")
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_SITEMAP$"):
            self.inspect()

    def test_missing_llms_step(self):
        self.modify("llms-full.txt", "1. Step 1.1\n", "")
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_LLMS_STEP$"):
            self.inspect()

    def test_zip_must_match_dist(self):
        with self.assertRaisesRegex(ValueError, "^D08_GUIDE_ZIP_BYTES$"):
            self.inspect(self.archive(corrupt=True))

if __name__ == "__main__":
    unittest.main()
