"""Report only allowlisted, bounded process events from the D10 build trace."""
import argparse
from collections import Counter
from pathlib import Path
import re

KINDS = "EXECFILESYNC|EXECSYNC|SPAWNSYNC|SPAWN|EXECFILE|EXEC"
LABELS = ("MATERIALS_DIST|HOME_DIST|GUIDE_DIST|UNIFIED_UX|SITEMAP|LINKS|"
          "PRERENDER|VITE|STATIC_BUILD|ASSEMBLY|RELEASE|TYPECHECK|OTHER")
RECORD = re.compile(rf"({KINDS}):({LABELS}):(START|PASS|FAIL):([0-9]{{1,3}})")

def report(text):
    records = []
    for line in text.splitlines():
        match = RECORD.fullmatch(line)
        if match and (int(match[4]) <= 255 or match[4] == "999"):
            records.append(match.groups())
    output = ["D10_GUIDE_TRACE_EVENTS=" + str(len(records))]
    counts = Counter((label, state) for _, label, state, _ in records)
    for (label, state), n in sorted(counts.items()):
        output.append(f"D10_GUIDE_TRACE_{label}_{state}={n}")
    failures = [(label, code) for _, label, state, code in records if state == "FAIL"]
    for i, (label, code) in enumerate(failures[:24], 1):
        output.append(f"D10_GUIDE_TRACE_FAILURE_{i}={label}:{code}")
    return "\n".join(output)

def self_test():
    trace = "\n".join([
        "EXECFILESYNC:MATERIALS_DIST:START:0",
        "EXECFILESYNC:MATERIALS_DIST:PASS:0",
        "SPAWNSYNC:GUIDE_DIST:FAIL:7",
        "SPAWN:RELEASE:FAIL:1",
        "SPAWN:OTHER:FAIL:999",
        "SPAWN:OTHER:FAIL:998",
        "SPAWN:private-sentinel:FAIL:1",
        "SPAWN:OTHER:FAIL:1 private-sentinel",
    ])
    result = report(trace)
    expected = [
        "D10_GUIDE_TRACE_EVENTS=5",
        "D10_GUIDE_TRACE_MATERIALS_DIST_PASS=1",
        "D10_GUIDE_TRACE_FAILURE_1=GUIDE_DIST:7",
        "D10_GUIDE_TRACE_FAILURE_2=RELEASE:1",
        "D10_GUIDE_TRACE_FAILURE_3=OTHER:999",
    ]
    if not all(x in result.splitlines() for x in expected) or "private-sentinel" in result:
        raise RuntimeError("D10_TRACE_REPORT_SELF_TEST")
    if report("") != "D10_GUIDE_TRACE_EVENTS=0":
        raise RuntimeError("D10_TRACE_REPORT_EMPTY")
    print("D10_GUIDE_TRACE_REPORT_SELF_TEST=PASS")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("trace", nargs="?")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.trace:
        print(report(Path(args.trace).read_text(encoding="utf-8", errors="replace")))
    else:
        parser.error("trace or --self-test required")

if __name__ == "__main__":
    main()
