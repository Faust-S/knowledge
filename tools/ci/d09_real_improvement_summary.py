"""Fixed public counters only. All model data and images remain runner-local."""
import hashlib
import json
import os
import sys
import traceback
import struct
import zlib
from pathlib import Path

import d09_real_schema_summary as common

common.steps |= {"improvement-choice", "grade-choice", "placement-choice"}
common.primitive_recovery_codes |= {"command_geometry"}
MAIN = ["plan", "stage-1", "stage-2", "stage-3", "stage-4", "stage-5", "refine"]
CHOICES = {"light", "shadow", "texture", "keep", "color", "composition", "uncertain",
           "warm", "cool", "contrast", "first", "center", "last"}
STATUS = {"invalid", "keep", "uncertain", "refined", "unavailable"}
RUNTIME = "9a9704df6b2b41df119827dd357d7ac2058bdd34"

def require(ok):
    if not ok:
        raise ValueError("REPORT_INCONSISTENT")

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def positive(n):
    return type(n) is int and 0 < n <= 10000000

def check_pair(case, directory):
    trial = case.get("improvement")
    review = case.get("blindReview")
    require(isinstance(review, dict))
    if not trial:
        require(review.get("status") == "not-eligible")
        return "unavailable", False, False
    status = trial.get("status")
    require(status in STATUS and type(trial.get("originUnchanged")) is bool
            and type(trial.get("replayVerified")) is bool)
    a, b = trial.get("commonRasterSha256"), trial.get("resultRasterSha256")
    require(common.digest(a) and common.digest(b))
    pair = review.get("status") == "awaiting-independent-review"
    eligible = (status == "refined" and trial["originUnchanged"] and trial["replayVerified"]
                and positive(trial.get("changed")) and positive(trial.get("operations"))
                and a != b)
    require(pair == eligible)
    if pair:
        key = common.read(directory / "review-key.json")
        response = common.read(directory / "blind-review" / "review-response.json")
        require(key["schema"] == "hop.painting-blind-key/1"
                and response["schema"] == "hop.painting-blind-response/1")
        require(common.digest(key["pairId"]) and key["pairId"] == review["pairId"] == response["pairId"])
        require(common.digest(key["goalSha256"]))
        require({key["A"]["branch"], key["B"]["branch"]} == {"common", "improved"})
        mapping = {key[s]["branch"]: key[s]["sha256"] for s in ("A", "B")}
        require(mapping == {"common": a, "improved": b})
        pair_id = hashlib.sha256(("hop-painting-pair/1\n" + key["goalSha256"] + "\n"
                                  + key["A"]["sha256"] + "\n" + key["B"]["sha256"]).encode()).hexdigest()
        require(pair_id == key["pairId"])
        require(response["overall"] is None and response["reason"] == ""
                and set(response["criteria"]) == {"intent", "composition", "color", "finish", "coherence"}
                and all(v is None for v in response["criteria"].values()))
        require((directory / "blind-review" / "review.html").is_file())
        require(all((directory / name).read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
                    for name in ("before-refinement.png", "improved.png")))
    else:
        require(review.get("status") == "not-eligible")
    return status, pair, trial["originUnchanged"]

GEOMETRY_KEYS = {"operations", "axisOutside", "boxOverflow", "boxNonpositive", "objectTooSmall",
                 "polygonMalformed", "polygonRepeated", "polygonCollinear", "brushColorPair"}

def geometry_summary(row, safe):
    if "geometry" not in row:
        require(not (safe["replyVerified"] and safe["step"] in common.drawing_steps
                     and safe["structure"]["operationCount"] is not None))
        return None
    value = row["geometry"]
    require(isinstance(value, dict) and set(value) == GEOMETRY_KEYS)
    require(safe["step"] in common.drawing_steps)
    total = common.count(value["operations"])
    require(total is not None and total == safe["structure"]["operationCount"])
    require(all(common.count(v) is not None and v <= total for v in value.values()))
    return {k: value[k] for k in sorted(GEOMETRY_KEYS)}

def read_construction_raster(path):
    # Only the pinned 192x128 RGBA qualification encoder is supported.
    # Verify bounded chunks and decoded pixels without exposing the image.
    require(path.stat().st_size <= 262144)
    raw=path.read_bytes()
    require(raw[:8]==b"\x89PNG\r\n\x1a\n")
    at=8
    chunks=[]
    for expected in (b"IHDR",b"IDAT",b"IEND"):
        require(at+12<=len(raw))
        size=struct.unpack_from(">I",raw,at)[0]
        end=at+12+size
        require(end<=len(raw) and raw[at+4:at+8]==expected)
        body=raw[at+4:end-4]
        require(zlib.crc32(body)==struct.unpack_from(">I",raw,end-4)[0])
        chunks.append(body[4:])
        at=end
    require(at==len(raw) and chunks[2]==b"")
    require(chunks[0]==struct.pack(">IIBBBBB",192,128,8,6,0,0,0))
    stride=192*4+1
    decoder=zlib.decompressobj()
    pixels=decoder.decompress(chunks[1],stride*128+1)
    require(decoder.eof and not decoder.unused_data and not decoder.unconsumed_tail
            and len(pixels)==stride*128)
    require(all(pixels[y*stride]==0 for y in range(128)))
    rgba=b"".join(pixels[y*stride+1:(y+1)*stride] for y in range(128))
    require(all(alpha in (0,255) for alpha in rgba[3::4]))
    visible=[rgba[i:i+3] for i in range(0,len(rgba),4) if rgba[i+3]]
    return {"total":192*128,"painted":len(visible),"colors":len(set(visible)),
            "sha256":hashlib.sha256(rgba).hexdigest()}

def check_construction(case, directory, sanitized):
    accepted=[row["step"] for row in sanitized
              if row["nativeAccepted"] and row["step"] in MAIN[:-1]]
    require(accepted==MAIN[:len(accepted)] and len(accepted)<=6)
    complete=len(accepted)==6
    native_stages=max(0,len(accepted)-1)
    value=case.get("construction")
    path=directory/"before-refinement.png"
    require((value is not None)==complete and path.is_file()==complete)
    if not complete:
        return {"nativeStages":native_stages,"candidate":False,"rasterVerified":False}
    require(isinstance(value,dict) and set(value)=={"stages","metrics","undoVerified"}
            and type(value["stages"]) is int and value["stages"]==5
            and type(value["undoVerified"]) is bool)
    metrics=value["metrics"]
    require(isinstance(metrics,dict) and set(metrics)=={"total","painted","colors","layers","strongEdges"}
            and all(common.count(v) is not None for v in metrics.values()))
    raster=read_construction_raster(path)
    require(all(metrics[k]==raster[k] for k in ("total","painted","colors"))
            and 0<metrics["painted"]<=metrics["total"] and 1<=metrics["layers"]
            and 1<=metrics["colors"]<=255)
    trial=case.get("improvement")
    if trial:
        require(trial.get("commonRasterSha256")==raster["sha256"])
    verified=all(row["replyVerified"] and row["schemaConformant"] is True
                 for row in sanitized if row["nativeAccepted"] and row["step"] in MAIN[:-1])
    return {"nativeStages":native_stages,"candidate":True,"rasterVerified":True,
            "modelRepliesVerified":verified,"undoVerified":value["undoVerified"],
            "painted":raster["painted"],"total":raster["total"],"colors":raster["colors"],
            "layers":metrics["layers"],"artisticQuality":"NOT_REVIEWED"}

def check_foundation(mode, stages, expected=None):
    require(mode in {"free","canvas","canvas-calm"} and (expected is None or mode == expected))
    if not stages:
        return {"mode":mode,"accepted":False,"painted":None,"total":None}
    first=stages[0]
    require(first["stage"]==1 and first["total"]==192*128)
    if mode in {"canvas","canvas-calm"}:
        require(first["painted"]==first["total"])
    return {"mode":mode,"accepted":True,"painted":first["painted"],"total":first["total"]}

def summarize(root, expected_foundation=None):
    root = Path(root)
    data = common.read(root / "report.json")
    require(data["model"] == os.environ["MODEL_ALIAS"] and data["assistantVersion"] == "1.1.88"
            and data["originalRuntimeBlob"] == RUNTIME and data["mode"] == "improve"
            and data["scope"] == "LOCAL_MODEL_ENDPOINT_WITH_ORIGINAL_T3_PROMPTS"
            and data["responseFormat"] == "json_schema" and data["browserExecuted"] is False
            and data["seed"] == 42 and data["temperature"] == 0.2 and data["maxTokens"] == 4096
            and data["drawingBounds"] == "canvas" and data["stageRetries"] == 1
            and data["stageRecovery"] == "simplify" and data["techniqueGuidance"] == "library"
            and common.probe_ok(data.get("schemaProbe")))
    require(sha(root / "schema-probe.reply.txt") == data["schemaProbe"]["replySha256"])
    require(len(data["cases"]) == 1 and data["cases"][0]["caseId"] == "station-night")
    case = data["cases"][0]
    directory = root / "station-night"
    require(common.read(directory / "report.json") == case)
    checks = common.checks_for(case, common.painting_checks)
    require(type(case["passed"]) is bool and (not case["passed"] or all(checks.values())))
    trial = case.get("improvement") or {}
    rows = case["attempts"] + trial.get("attempts", [])
    exchanges = case["exchanges"]
    # Existing gate checks each original context, allowed retry and chronological order.
    recovery = common.validate_attempt_trace(rows, exchanges, 1, case["passed"], "simplify", allow_focus_retry=True)
    technique = common.technique_trace(exchanges, case["passed"])
    sanitized = []
    for row, ex in zip(rows, exchanges):
        safe = common.exchange(ex)
        name = ex["step"] + ("-retry-1" if ex.get("retryIndex") == 1 else "")
        if ex.get("replySha256"):
            require(sha(directory / (name + ".reply.txt")) == ex["replySha256"])
        if ex.get("promptSha256"):
            require(sha(directory / (name + ".prompt.txt")) == ex["promptSha256"])
        if ex.get("responseSchemaSha256"):
            require(sha(directory / (name + ".schema.json")) == ex["responseSchemaSha256"])
        sanitized.append({**safe, "geometry": geometry_summary(ex, safe), "nativeAccepted": row["accepted"],
                          "rejectionCode": common.attempt(row)["rejectionCode"]})
    construction = check_construction(case, directory, sanitized)
    status, pair, unchanged = check_pair(case, directory)
    metrics = {k: common.count(case["metrics"].get(k)) for k in ("painted", "total", "colors", "layers", "strongEdges")}
    require(all(v is not None for v in metrics.values()) and metrics["painted"] <= metrics["total"])
    trace = case.get("stageMetrics")
    require(isinstance(trace, list) and len(trace) <= 5)
    stages = []
    for i, row in enumerate(trace, 1):
        require(row["stage"] == i)
        values = {k: common.count(row["metrics"].get(k)) for k in ("painted", "total", "colors", "layers", "strongEdges")}
        require(all(v is not None for v in values.values()) and values["painted"] <= values["total"] and values["total"] == metrics["total"])
        stages.append({"stage": i, **values})
    require(bool(stages) == (metrics["painted"] > 0))
    if stages:
        require(all(stages[-1][k] == v for k, v in metrics.items()))
    if checks["fullSequence"]:
        require(len(stages) == 5)
    foundation = check_foundation(data.get("foundation","free"), stages, expected_foundation)
    common.emit("D09_REAL_FOUNDATION", foundation)
    common.emit("D09_REAL_CONSTRUCTION", construction)
    common.emit("D09_REAL_VISIBLE_PALETTE", {"stages": stages, "finalColors": metrics["colors"]})
    replies = sum(x["replyVerified"] for x in sanitized)
    conformant = sum(x["schemaConformant"] is True for x in sanitized)
    verified = bool(sanitized) and all(x["sent"] is True and x["replyVerified"]
                                      and x["schemaBound"] and x["schemaConformant"] is True for x in sanitized)
    common.emit("D09_REAL_IMPROVEMENT", {"case": "station-night", "passed": case["passed"], "checks": checks,
        "metrics": metrics, "status": status, "choice": common.enum(trial.get("choice"), CHOICES),
        "finalChoice": common.enum(trial.get("finalChoice"), CHOICES),
        "changed": common.count(trial.get("changed")), "operations": common.count(trial.get("operations")),
        "originUnchanged": unchanged, "replayVerified": trial.get("replayVerified") is True,
        "blindPairCreated": pair, "artisticQuality": "NOT_REVIEWED",
        "replies": replies, "schemaConformant": conformant, "allVerified": verified,
        "recovery": recovery, "techniqueGuidance": technique, "exchanges": sanitized})
    return (case["passed"] and verified and unchanged and status in {"keep", "uncertain", "refined"}
            and construction["candidate"] and construction["rasterVerified"]
            and construction["modelRepliesVerified"] and construction["undoVerified"])

def report_failure_location(error):
    # Never print exception messages, private paths or source/report lines.
    known={"d09_real_improvement_summary.py":"IMPROVEMENT","d09_real_schema_summary.py":"SCHEMA"}
    for frame in reversed(traceback.extract_tb(error.__traceback__)):
        name=known.get(Path(frame.filename).name)
        if name and frame.name!="require":
            return name+":"+str(frame.lineno)
    return "UNKNOWN"

if __name__ == "__main__":
    try:
        ok = (len(sys.argv) == 2 and summarize(sys.argv[1]) or
              len(sys.argv) == 4 and sys.argv[2] == "--foundation" and sys.argv[3] in {"canvas","canvas-calm"}
              and summarize(sys.argv[1], sys.argv[3]))
    except Exception as error:
        # Only a fixed module identifier and public source line are emitted.
        print("D09_REPORT_FAILURE_LOCATION="+report_failure_location(error), flush=True)
        print("D09_REAL_IMPROVEMENT_GATE=INVALID_REPORT", flush=True)
        sys.exit(1)
    print("D09_REAL_IMPROVEMENT_GATE=" + ("PASS" if ok else "FAIL"), flush=True)
    sys.exit(0 if ok else 1)
