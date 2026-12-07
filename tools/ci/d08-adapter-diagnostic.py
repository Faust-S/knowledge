"""Report only approved test paths, numeric locations and fixed error categories."""
import json
import re
import sys
from pathlib import Path

PATH = re.compile(r"tests/[a-zA-Z0-9_.-]+\.test\.mjs")
LOCATION = re.compile(r"(tests/[a-zA-Z0-9_.-]+\.test\.mjs):(\d+):(\d+)")
CODES = {"ERR_ASSERTION", "ERR_TEST_FAILURE", "ERR_MODULE_NOT_FOUND", "ERR_INVALID_ARG_TYPE",
         "ERR_INVALID_ARG_VALUE", "ERR_UNHANDLED_REJECTION", "ERR_TEST_TIMEOUT", "ERR_TEST_RECURSIVE_ASYNC_HOOK"}

def diagnose(log, allowed):
    failures = []
    current = None
    for line in log.splitlines():
        match = re.match(r"^not ok (\d+)(?: - .*)?$", line)
        if match:
            current = {"ordinal": int(match[1]), "locations": [], "code": "OTHER"}
            failures.append(current)
        elif re.match(r"^(?:ok|not ok) \d+", line):
            current = None
        elif current:
            for path, row, column in LOCATION.findall(line):
                if path in allowed and (path, row, column) not in current["locations"]:
                    current["locations"].append((path, row, column))
            match = re.fullmatch(r"\s*code:\s*['\"]?([A-Z0-9_]+)['\"]?\s*", line)
            if match and match[1] in CODES:
                current["code"] = match[1]
    return failures

def self_test():
    allowed = {"tests/control.test.mjs"}
    sample = """not ok 1011 - private test name
  ---
  location: '/private/root/tests/control.test.mjs:12:3'
  code: 'ERR_ASSERTION'
  error: 'private text'
  stack: |
    TestContext.<anonymous> (file:///private/root/tests/control.test.mjs:17:7)
    /private/root/tests/unknown.test.mjs:1:2
  ...
ok 1012 - next test
  /private/root/tests/control.test.mjs:100:1
"""
    assert diagnose(sample, allowed) == [{"ordinal": 1011, "locations": [
        ("tests/control.test.mjs", "12", "3"), ("tests/control.test.mjs", "17", "7")], "code": "ERR_ASSERTION"}]
    assert not diagnose("ok 1 - pass\n", allowed)
    assert diagnose("not ok 2 - hidden\n  code: 'PRIVATE_SECRET'\n", allowed)[0]["code"] == "OTHER"
    print("D08_DIAGNOSTIC_SELF_TEST=3/3")

if __name__ == "__main__":
    if sys.argv[1] == "--self-test":
        self_test()
    else:
        text = Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace")
        package = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        allowed = set(PATH.findall(package["scripts"]["test:d08:adapters"]))
        for key, value in re.findall(r"^# (tests|pass|fail|cancelled|skipped) (\d+)$", text, re.M):
            print(f"D08_ADAPTER_{key.upper()}={value}")
        failures = diagnose(text, allowed)
        print("D08_DIAGNOSTIC_FAILURES=" + str(len(failures)))
        for failure in failures[:20]:
            print(f"D08_FAILED_TEST={failure['ordinal']}:{failure['code']}")
            for path, row, column in failure["locations"][:8]:
                print(f"D08_FAILED_LOCATION={failure['ordinal']}:{path}:{row}:{column}")
