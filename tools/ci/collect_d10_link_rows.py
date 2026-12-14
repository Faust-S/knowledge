"""Extract anchor data only to a private temporary file for the Node resolver."""
import argparse
import json
import os
from pathlib import Path
import tempfile
from audit_d10_static_link_targets import Anchors

def collect(root):
    root = root.resolve(strict=True)
    files = []
    for base, dirs, names in os.walk(root, followlinks=False):
        parent = Path(base)
        for name in [*dirs, *names]:
            if (parent / name).is_symlink():
                raise ValueError("D10_LINK_ROWS_SYMLINK")
        files.extend(parent / name for name in names if name.endswith(".html"))
    rows = []
    for file in sorted(files):
        parser = Anchors()
        parser.feed(file.read_text(encoding="utf8", errors="replace"))
        source = "/" + file.relative_to(root).as_posix()
        rows.append([source, parser.hrefs])
    return rows

def write_private(output, rows):
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf8") as target:
        json.dump(rows, target, ensure_ascii=False)

def self_test():
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        (root / "index.html").write_text('<a href="/a/?x=1&amp;y=2">private-sentinel</a>', encoding="utf8")
        (root / "folder").mkdir()
        (root / "folder" / "index.html").write_text('<a href="/b/">b</a>', encoding="utf8")
        result = collect(root)
        if result != [["/folder/index.html", ["/b/"]], ["/index.html", ["/a/?x=1&y=2"]]]:
            raise RuntimeError("D10_LINK_ROWS_SELF_TEST")
        output = root / "private.json"
        write_private(output, result)
        if json.loads(output.read_text(encoding="utf8")) != result:
            raise RuntimeError("D10_LINK_ROWS_WRITE")
        try:
            write_private(output, [])
        except FileExistsError:
            pass
        else:
            raise RuntimeError("D10_LINK_ROWS_OVERWRITE")
    print("D10_LINK_ROWS_SELF_TEST=PASS")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("root", nargs="?")
    parser.add_argument("output", nargs="?")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.root and args.output:
        write_private(Path(args.output), collect(Path(args.root)))
    else:
        parser.error("root and private output file required")

if __name__ == "__main__":
    main()
