#!/usr/bin/env python3
"""Report only bounded, public package advisory facts. Do not publish raw reports."""
import json
import re
import sys
from pathlib import Path
scope, name, exit_code = sys.argv[1:]
if scope not in {"prod", "all"}:
    raise SystemExit("D04_DEPENDENCY_AUDIT_INVALID_SCOPE")
try:
    data = json.loads(Path(name).read_text(encoding="utf-8"))
    counts = data["metadata"]["vulnerabilities"]
    findings = data["vulnerabilities"]
    severities = ("info", "low", "moderate", "high", "critical")
    assert isinstance(findings, dict)
    assert all(type(counts[k]) is int and counts[k] >= 0 for k in (*severities, "total"))
    assert counts["total"] == sum(counts[k] for k in severities) == len(findings)
    assert int(exit_code) == (1 if findings else 0)
    observed = {k: 0 for k in severities}
    for package, finding in sorted(findings.items()):
        severity = finding["severity"]
        assert severity in observed
        observed[severity] += 1
        # Report package names only if they are conventional registry identifiers.
        pkg = package if re.fullmatch(r"(?:@[a-z0-9_.-]+/)?[a-z0-9_.-]+", package) else "UNREPORTED"
        fix = finding.get("fixAvailable")
        target = "NONE"
        if fix is True:
            target = "COMPATIBLE"
        elif isinstance(fix, dict):
            version = fix.get("version")
            fix_name = fix.get("name")
            if isinstance(version, str) and re.fullmatch(r"\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?", version) and isinstance(fix_name, str) and re.fullmatch(r"(?:@[a-z0-9_.-]+/)?[a-z0-9_.-]+", fix_name):
                target = fix_name + "@" + version
        print("D04_DEPENDENCY_FINDING=" + scope + ";PACKAGE=" + pkg + ";SEVERITY=" + severity + ";FIX=" + target)
    assert all(observed[k] == counts[k] for k in severities)
except Exception:
    print("D04_DEPENDENCY_AUDIT=" + scope + ";STATUS=UNAVAILABLE")
    sys.exit(1)
print("D04_DEPENDENCY_AUDIT=" + scope + ";STATUS=" + ("FINDINGS" if findings else "PASS") + ";" + ";".join(k.upper() + "=" + str(counts[k]) for k in (*severities, "total")))
