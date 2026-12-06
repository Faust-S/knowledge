"""Export only verified synthetic raster evidence, encrypted to the review recipient."""
import hashlib
import io
import json
import subprocess
import sys
import zipfile
from pathlib import Path

from d09_real_improvement_summary import read_construction_raster

CERT_SHA256 = "962fa2d58cd3bf987b4ff84f72026c05c60916b0dd1c0eb34155e1484218d633"


def require(condition):
    if not condition:
        raise ValueError("Invalid visual evidence")


def seal(root, destination, certificate):
    root, destination, certificate = map(Path, (root, destination, certificate))
    require(not destination.exists())
    data = json.loads((root / "report.json").read_text(encoding="utf-8"))
    case = json.loads((root / "station-night" / "report.json").read_text(encoding="utf-8"))
    require(data.get("mode") == "improve" and data.get("foundation") in {"canvas","canvas-calm"})
    require(data.get("cases") == [case] and case.get("caseId") == "station-night")
    require(type(case.get("passed")) is bool)
    directory = root / "station-night"
    images = {}
    manifest = {"schema": "hop.synthetic-visual-review/1", "case": "station-night",
                "technicalPassed": case["passed"], "artisticQuality": "NOT_REVIEWED", "images": {}}

    def add(name, expected_metrics=None, expected_hash=None):
        path = directory / name
        require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 262144)
        raster = read_construction_raster(path)
        if expected_metrics is not None:
            require(all(raster[k] == expected_metrics.get(k) for k in ("total", "painted", "colors")))
        if expected_hash is not None:
            require(raster["sha256"] == expected_hash)
        raw = path.read_bytes()
        images[name] = raw
        manifest["images"][name] = {**raster, "pngSha256": hashlib.sha256(raw).hexdigest()}
        return raster

    accepted = add("accepted.png", case["metrics"])
    if not accepted["painted"]:
        return False
    candidate = case.get("construction")
    manifest["nativeStages"] = len(case["stageMetrics"])
    require(type(manifest["nativeStages"]) is int and 1 <= manifest["nativeStages"] <= 5)
    trial = case.get("improvement") or {}
    if candidate is not None:
        require(candidate.get("stages") == 5 and candidate.get("undoVerified") is True)
        add("before-refinement.png", candidate["metrics"], trial.get("commonRasterSha256"))
        manifest["nativeStages"] = 5
    if trial.get("status") == "refined":
        require(candidate is not None and trial.get("originUnchanged") is True and trial.get("replayVerified") is True)
        require(isinstance(trial.get("resultRasterSha256"), str) and trial["resultRasterSha256"] != trial.get("commonRasterSha256"))
        add("improved.png", expected_hash=trial["resultRasterSha256"])
    der = subprocess.run(["openssl", "x509", "-in", str(certificate), "-outform", "DER"],
                         capture_output=True, check=True).stdout
    require(hashlib.sha256(der).hexdigest() == CERT_SHA256)
    memory = io.BytesIO()
    with zipfile.ZipFile(memory, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, sort_keys=True, separators=(",", ":")))
        for name, raw in images.items():
            archive.writestr(name, raw)
    ciphertext = subprocess.run(["openssl", "cms", "-encrypt", "-aes-256-gcm", "-binary",
                                 "-outform", "DER", str(certificate)], input=memory.getvalue(),
                                capture_output=True, check=True).stdout
    require(0 < len(ciphertext) <= 1048576)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("xb") as output:
        output.write(ciphertext)
    return True


if __name__ == "__main__":
    try:
        require(len(sys.argv) == 4)
        ready = seal(*sys.argv[1:])
    except Exception:
        print("D09_VISUAL_REVIEW=INVALID_OR_UNAVAILABLE", flush=True)
        sys.exit(1)
    print("D09_VISUAL_REVIEW=" + ("SEALED" if ready else "NO_VISIBLE_CANDIDATE"), flush=True)
