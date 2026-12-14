#!/usr/bin/env python3
"""Build a minimal archive receipt from exact successful GitHub CI evidence.

No checkout, upload, or private logs are persisted by this tool.
The output is deliberately exclusive-create: a previously recorded receipt
cannot be silently replaced.
"""
import argparse
import json
import re
import subprocess
from pathlib import Path

REPO = "Faust-S/knowledge"
RUN = 49395145142
JOB = 152029583937
REQUEST = "ced6aeea0d2d42a1c01f2d18727445e9d98b4fa3"
SITE = "7d42a172c714ed947066fecfb9ae89a8be1b205e"
TREE = "90fd275b57831e2442fbb472b47f0ab49ecbfea6"
GATES = {
    "routerRelease": "ROUTER_RELEASE",
    "endpoints": "ENDPOINTS",
    "archive": "ARCHIVE",
    "guideBrowser": "GUIDE_BROWSER",
    "guideEntry": "GUIDE_ENTRY",
    "cold": "COLD",
    "existingProjectBrowser": "EXISTING_PROJECT_BROWSER",
    "t0": "T0",
    "d03ForeignPreview": "D03_FOREIGN_PREVIEW",
}
# Only literal timestamped output, not echoed shell commands or ANSI markup.
LINE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z (D08_[A-Z0-9_]+)=([^\r\n]+)$")
HEX64 = re.compile(r"[a-f0-9]{64}")
DECIMAL = re.compile(r"[1-9][0-9]*")


def require(ok, code):
    if not ok:
        raise ValueError(code)


def receipt(run, job, log):
    require(run.get("id") == RUN and run.get("head_sha") == REQUEST,
            "RUN_IDENTITY")
    require(run.get("status") == "completed" and run.get("conclusion") == "success",
            "RUN_NOT_SUCCESS")
    require(job.get("id") == JOB and job.get("run_id") == RUN and
            job.get("head_sha") == REQUEST, "JOB_IDENTITY")
    require(job.get("status") == "completed" and job.get("conclusion") == "success",
            "JOB_NOT_SUCCESS")
    steps = [s for s in job.get("steps", [])
             if s.get("name") == "Require each independent release gate"]
    require(len(steps) == 1 and steps[0].get("conclusion") == "success",
            "FINAL_GATE")
    seen = {}
    for line in log.splitlines():
        match = LINE.fullmatch(line)
        if match:
            key, value = match.groups()
            seen.setdefault(key, []).append(value)

    def single(key, pattern=None):
        values = seen.get(key, [])
        require(len(values) == 1, "LOG_COUNT_" + key)
        value = values[0]
        require(pattern is None or pattern.fullmatch(value),
                "LOG_VALUE_" + key)
        return value

    gates = {key: single("D08_GATE_" + suffix) for key, suffix in GATES.items()}
    require(all(value == "success" for value in gates.values()), "RELEASE_GATES")
    require(single("D08_CLEANUP") == "PASS", "CLEANUP")
    require(single("D08_STRICT_ENDPOINTS") == "PASS", "ENDPOINTS")
    require(single("D08_PRIVATE_ZIP_READBACK_REPEAT") == "PASS", "ZIP_REPEAT")
    require(single("D08_GUIDE_RELEASE") == "PASS", "GUIDE_RELEASE")
    return {
        "schema": "marketops.qualified-hosting-archive.v1",
        "site": SITE,
        "tree": TREE,
        "qualificationRun": RUN,
        "qualificationJob": JOB,
        "request": REQUEST,
        "conclusion": "success",
        "gates": gates,
        "archiveSha256": single("D08_QUALIFIED_ZIP_SHA256", HEX64),
        "archiveBytes": int(single("D08_QUALIFIED_ZIP_BYTES", DECIMAL)),
        "fileCount": int(single("D08_QUALIFIED_ZIP_FILES", DECIMAL)),
        "offlineManifestSha256": single("D08_QUALIFIED_OFFLINE_MANIFEST_SHA256", HEX64),
        "publicationAuthorized": False,
        "ownerAcceptanceClaimed": False,
    }


def api(path):
    return subprocess.check_output(["gh", "api", f"repos/{REPO}/{path}"],
                                   encoding="utf-8", stderr=subprocess.DEVNULL)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        run = json.loads(api(f"actions/runs/{RUN}"))
        job = json.loads(api(f"actions/jobs/{JOB}"))
        require(run.get("status") == "completed" and run.get("conclusion") == "success",
                "RUN_NOT_SUCCESS")
        data = receipt(run, job, api(f"actions/jobs/{JOB}/logs"))
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(data, output, indent=2)
            output.write("\n")
    except (OSError, ValueError, subprocess.CalledProcessError, KeyError, TypeError):
        raise SystemExit("D08_QUALIFIED_ARCHIVE_RECEIPT=REFUSED")
    print("D08_QUALIFIED_ARCHIVE_RECEIPT=PASS")


if __name__ == "__main__":
    main()
