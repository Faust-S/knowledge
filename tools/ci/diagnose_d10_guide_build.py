"""Classify private D10 build failures without emitting log content or paths."""
import argparse
import re
from pathlib import Path

# Labels and expressions are public, fixed and independent of input contents.
CHECKS = {
    "INSTRUCTION_CHECK": r"INSTRUCTION_|D10_GUIDE_|check[-:]instructions?|check[-:]guides?",
    "MATERIALS_CHECK": r"check-materials-dist\.mjs|check:materials:dist",
    "OFFLINE_MANIFEST": r"t3-offline-manifest\.json|INSTRUCTION_OFFLINE|OFFLINE_MANIFEST",
    "MISSING_FILE": r"\bENOENT\b|no such file or directory",
    "ASSERTION": r"AssertionError|ERR_ASSERTION|assertion failed",
    "TYPE_ERROR": r"TypeError|ReferenceError|SyntaxError",
    "RELEASE_GUARD": r"ARTBAZY_(?:LOCAL_)?RELEASE_|D10_T3_(?:INPUT|SHELL|ASSEMBLY)_",
    "UNIFIED_UX": r"D10_UNIFIED_UX_|D10_UX_|check-unified",
    "MISSING_NPM_SCRIPT": r"missing script",
    "INCOMPLETE_GUIDE": r"Instruction release blocked|missing screenshots",
    "INSTRUCTION_STATIC_PASS": r"^D10_INSTRUCTION_STATIC_PAGES=[0-9]+$",
    "INSTRUCTION_OFFLINE_PASS": r"^D10_INSTRUCTION_OFFLINE_PAGES=[0-9]+$",
    "MATERIALS_PASS": r"^D10_MATERIALS_DIST=PASS$",
    "HOME_PASS": r"^D10_HOME_STATIC=PASS$",
    "ASSEMBLY_PHASE": r"D10_T3_(?:BUILD|ASSEMBLY)_PHASE=ASSEMBLY",
}
ERROR = re.compile(
    r"Error:|Error \[|Exception|\bENOENT\b|\bERR_ASSERTION\b|^not ok |"
    r"npm (?:ERR!|error)|(?:^|\s)(?:FAIL|FAILED)(?:\s|$)|=FAIL\b",
    re.I,
)
STACK_FILES = {
    "MATERIALS": "check-materials-dist.mjs",
    "GUIDE": "check-guide-dist.mjs",
    "GUIDES": "check-guides-dist.mjs",
    "INSTRUCTIONS": "check-instructions-dist.mjs",
    "INSTRUCTION": "check-instruction-dist.mjs",
    "UNIFIED_UX": "check-unified-ux.mjs",
    "HOME": "check-home-dist.mjs",
    "BUILD": "build-artbazy-release.mjs",
    "RELEASE": "release-artbazy-local.mjs",
    "ASSEMBLY": "assemble-artbazy-t3-dist.mjs",
}

def diagnose(log):
    lines = log.splitlines()
    indices = [i for i, line in enumerate(lines) if ERROR.search(line)]
    # Merge windows without losing newlines (anchors must match real lines).
    covered = set()
    for i in indices:
        covered.update(range(max(0, i-12), min(len(lines), i+13)))
    window = "\n".join(lines[i] for i in sorted(covered))
    output = {"ERROR_LINES": min(len(indices), 9999)}
    for name, pattern in CHECKS.items():
        output[name] = int(bool(re.search(pattern, log, re.I | re.M)))
        output["NEAR_ERROR_" + name] = int(bool(re.search(pattern, window, re.I | re.M)))
    for name, filename in STACK_FILES.items():
        # Never print matched paths or exception text, only fixed file class
        # and bounded numeric coordinates from the first matching stack line.
        match = re.search(r"(?<![a-zA-Z0-9_-])" + re.escape(filename)
                          + r":([0-9]{1,6}):([0-9]{1,6})\b", log)
        output["STACK_" + name + "_LINE"] = int(match[1]) if match else 0
        output["STACK_" + name + "_COLUMN"] = int(match[2]) if match else 0
    return output

def render(result):
    return "\n".join("D10_GUIDE_DIAG_" + key + "=" + str(value)
                     for key, value in result.items())

def self_test():
    synthetic = "\n".join([
        "D10_MATERIALS_DIST=PASS",
        "D10_HOME_STATIC=PASS",
        "AssertionError [ERR_ASSERTION]: private-sentinel t3-offline-manifest.json",
        " at file:///private-sentinel/scripts/check-materials-dist.mjs:321:9",
        "Error: ENOENT private-sentinel",
        "D10_INSTRUCTION_STATIC_PAGES=97",
    ])
    result = diagnose(synthetic)
    for key in ("MATERIALS_CHECK", "OFFLINE_MANIFEST", "ASSERTION",
                "MISSING_FILE", "MATERIALS_PASS", "HOME_PASS",
                "INSTRUCTION_STATIC_PASS", "NEAR_ERROR_INSTRUCTION_STATIC_PASS"):
        if result[key] != 1:
            raise RuntimeError("D10_DIAGNOSTIC_SELF_TEST_CLASS")
    if result["ERROR_LINES"] != 2 or result["STACK_MATERIALS_LINE"] != 321 or result["STACK_MATERIALS_COLUMN"] != 9:
        raise RuntimeError("D10_DIAGNOSTIC_SELF_TEST_LOCATION")
    if result["ASSEMBLY_PHASE"] or result["INSTRUCTION_OFFLINE_PASS"]:
        raise RuntimeError("D10_DIAGNOSTIC_SELF_TEST_FALSE_POSITIVE")
    if "private-sentinel" in render(result) or not all(
        re.fullmatch(r"D10_GUIDE_DIAG_[A-Z_]+=[0-9]+", line)
        for line in render(result).splitlines()
    ):
        raise RuntimeError("D10_DIAGNOSTIC_SELF_TEST_OUTPUT")
    if diagnose("")["ERROR_LINES"] != 0:
        raise RuntimeError("D10_DIAGNOSTIC_SELF_TEST_EMPTY")
    print("D10_GUIDE_DIAGNOSTIC_SELF_TEST=PASS")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("log", nargs="?")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.log:
        print(render(diagnose(Path(args.log).read_text(encoding="utf-8", errors="replace"))))
    else:
        parser.error("log or --self-test required")

if __name__ == "__main__":
    main()
