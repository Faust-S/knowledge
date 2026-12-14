"""Report structural link failures from D10 without disclosing paths or text."""
import argparse
from collections import Counter
import re
from pathlib import Path

CATEGORIES = {
    "NO_SLASH": r"^\[links:fail\] no-slash: ",
    "REPEATED_SLASH": r"^\[links:fail\] repeated-slash: ",
    "BROKEN": r"^\[links:fail\] broken: ",
    "OG_MISMATCH": r"^\[og:fail\] ",
    "REWRITE_SHADOW": r"^\[htaccess:fail\] literal rewrite shadows published route: ",
    "SPA_FALLBACK": r"^\[htaccess:fail\] dist/\.htaccess contains an SPA fallback",
}
SUMMARY = {
    "HTML_FILES": r"^\[check:links\] inspecting ([0-9]+) HTML files\.\.\.$",
    "NO_SLASH": r"^\[check:links\] internal href without trailing slash: ([0-9]+) occurrences, ([0-9]+) source/target pairs \(([0-9]+) unique paths\)$",
    "BROKEN": r"^\[check:links\] broken internal links: ([0-9]+) occurrences, ([0-9]+) source/target pairs \(([0-9]+) unique targets\)$",
    "OG_MISMATCH": r"^\[check:links\] og:url mismatch: ([0-9]+)$",
    "GUIDE_STATIC_PAGES": r"^D10_INSTRUCTION_STATIC_PAGES=([0-9]+)$",
}
ANSI = re.compile(r"\x1b\[[0-9;]*m")
PATH = re.compile(r"^(/[a-z0-9/_%.-]*)(?=\s|$)", re.I)
# Classify, do not print, the internal path. In particular a workspace
# URL might contain identifiers. No labels, URLs or exception text leave CI.
GUIDE = re.compile(r"(?:^|/)(?:instructions?|guides?|instruktsii|instrukcii)(?:/|$)", re.I)

def report(log):
    lines = ANSI.sub("", log).splitlines()
    counts = Counter()
    summaries = {}
    for line in lines:
        for name, pattern in CATEGORIES.items():
            m = re.match(pattern, line)
            if m:
                counts[name] += 1
                target = PATH.match(line[m.end():])
                if target and GUIDE.search(target[1]):
                    counts[name + "_GUIDE_TARGET"] += 1
                # Source examples are classified but never emitted.
                if GUIDE.search(line[m.end():]):
                    counts[name + "_GUIDE_RELATED"] += 1
                break
        for name, pattern in SUMMARY.items():
            m = re.fullmatch(pattern, line)
            if m:
                summaries[name] = tuple(min(int(v), 10000000) for v in m.groups())
    out = {}
    for name in CATEGORIES:
        for suffix in ("", "_GUIDE_TARGET", "_GUIDE_RELATED"):
            out[name + suffix] = counts[name + suffix]
    for name in SUMMARY:
        values = summaries.get(name)
        out[name + "_SUMMARY_PRESENT"] = int(values is not None)
        if values is None:
            continue
        if len(values) == 3:
            for suffix, value in zip(("OCCURRENCES","PAIRS","UNIQUE"),values):
                out[name + "_" + suffix] = value
        else:
            out[name + "_VALUE"] = values[0]
    return "\n".join(f"D10_LINK_DIAG_{key}={value}" for key,value in out.items())

def self_test():
    sample = "\n".join([
        "[check:links] inspecting 521 HTML files...",
        "[links:fail] no-slash: /materials/instructions/private-sentinel (3 occurrences on 2 pages, e.g. /private-sentinel)",
        "[links:fail] broken: /workspace/private-sentinel/ -> no dist file (1 occurrences on 1 pages: /instructions/private-sentinel: text)",
        "[og:fail] /private-sentinel og:url=secret canonical=secret",
        "[htaccess:fail] literal rewrite shadows published route: /private-sentinel/",
        "[check:links] internal href without trailing slash: 3 occurrences, 2 source/target pairs (1 unique paths)",
        "[check:links] broken internal links: 1 occurrences, 1 source/target pairs (1 unique targets)",
        "[check:links] og:url mismatch: 1",
        "D10_INSTRUCTION_STATIC_PAGES=97",
    ])
    result = report(sample)
    expected = {
        "NO_SLASH": 1, "NO_SLASH_GUIDE_TARGET": 1, "NO_SLASH_OCCURRENCES": 3,
        "BROKEN": 1, "BROKEN_GUIDE_TARGET": 0, "BROKEN_GUIDE_RELATED": 1,
        "OG_MISMATCH": 1, "REWRITE_SHADOW": 1, "SPA_FALLBACK": 0,
        "HTML_FILES_VALUE": 521, "GUIDE_STATIC_PAGES_VALUE": 97,
        "BROKEN_UNIQUE": 1,
    }
    if not all(f"D10_LINK_DIAG_{k}={v}" in result.splitlines() for k,v in expected.items()):
        raise RuntimeError("D10_LINK_DIAG_SELF_TEST_COUNTS")
    if "private-sentinel" in result or "secret" in result:
        raise RuntimeError("D10_LINK_DIAG_SELF_TEST_REDACTION")
    if "D10_LINK_DIAG_HTML_FILES_SUMMARY_PRESENT=0" not in report(""):
        raise RuntimeError("D10_LINK_DIAG_SELF_TEST_EMPTY")
    print("D10_LINK_DIAG_SELF_TEST=PASS")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("log", nargs="?")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.log:
        print(report(Path(args.log).read_text(encoding="utf-8", errors="replace")))
    else:
        parser.error("log or --self-test required")

if __name__ == "__main__":
    main()
