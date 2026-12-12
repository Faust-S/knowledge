"""Replicate the 0.48 experiment using the original native training procedure.
Three preregistered paired initializations/schedules on one verified checkpoint.
No private data. Retain each pair before starting the next.
"""
import argparse
import collections
import contextlib
import json
import pathlib
import sys
import hashlib
import gzip
import base64

ROOT=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/"public-batch-cohesion"))
import cohesion as c
from reload import data_rows as previous_rows
from train import score

DESIGN=json.loads((ROOT/"design.json").read_text(encoding="utf-8"))
ORIGINAL_LOAD=c.load_plan
ORIGINAL_ROOT=c.ROOT
ORIGINAL_ROWS=previous_rows

def require(x,m):
    if not x: raise RuntimeError(m)

def rows():
    old=ORIGINAL_ROWS()
    new=DESIGN["extra"]
    train=c.read_corpus()["train"]
    all_rows=train+old+new
    require(len(old)==61 and len(new)==30 and len(all_rows)==131,"corpus counts")
    require(len({r["id"] for r in all_rows})==len({r["prompt"] for r in all_rows})==131,"overlap")
    for family,n,k in [("polarity",18,6),("source",12,6)]:
        group=[r for r in new if r["family"]==family]
        require(len(group)==n and len({r["group"] for r in group})==k,"new groups")
        for g in {r["group"] for r in group}:
            require(collections.Counter(r["expected"] for r in group if r["group"]==g)==collections.Counter("ДНУ" if family=="polarity" else "12"),"new label balance")
    return old+new

def summary(a):
    s=c_original_summary(a)
    s["replication_semantic"]=score([r for r in a if r["split"]=="replication"])
    s["old_semantic"]=score([r for r in a if r["family"]!="general" and r["split"]!="replication"])
    return s

c_original_summary=c.groups_summary

def prepare(s):
    # The original loader validates every fixed-width batch and budget.
    # Supply the registered schedule via its normal local file interface.
    c.SEED=s["seed"]
    c.ORDER=tuple(s["order"])
    c.ROOT=ROOT
    path=ROOT/"schedule.json"
    path.write_text(json.dumps(s["schedule"],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    return ORIGINAL_LOAD()

def check():
    require(DESIGN["schema"]=="public-neutral-batch-replication-v1","schema")
    require([(s["id"],s["seed"],s["schedule_seed"],s["order"]) for s in DESIGN["spec"]]==[
      ("R1",20261213,481101,["dispersed","grouped"]),
      ("R2",20261214,481102,["grouped","dispersed"]),
      ("R3",20261215,481103,["dispersed","grouped"])],"registered pairs")
    fingerprints=set()
    for s in DESIGN["spec"]:
        p,records,lengths,checks=prepare(s)
        for k,b in p["arms"].items():
            h=hashlib.sha256(json.dumps([x["ids"] for x in b]).encode()).hexdigest()
            require(h not in fingerprints,"duplicate schedule")
            fingerprints.add(h)
        print("REPLICATION_SCHEDULE",s["id"],json.dumps(checks),flush=True)
    require(len(rows())==91,"eval count")
    print("REPLICATION_PREFLIGHT",json.dumps({"pairs":3,"schedules":6,"batches":144,"old_eval":61,"new_eval":30,"new_semantic_groups":12}),flush=True)

def run(out):
    check()
    # The pinned training function uses the same source code as 0.48.
    # The sole change to cohesion.py is its generation-count metadata,
    # derived from the actual evaluation length rather than a constant.
    c.data_rows=rows
    c.groups_summary=summary
    all_pairs=[]
    for s in DESIGN["spec"]:
        prepare(s)
        dest=out/"replication"/s["id"]
        dest.mkdir(parents=True,exist_ok=False)
        # Reuse the already verified original checkpoint with a directory
        # link; individual model files remain ordinary, not symlinks.
        (dest/"snapshot").symlink_to((out/"snapshot").resolve(),target_is_directory=True)
        (dest/"manifest.json").write_bytes((out/"manifest.json").read_bytes())
        c.run(dest)
        path=dest/"cohesion-receipt.json"
        raw=path.read_bytes()
        r=json.loads(raw)
        require(r["execution"]["seed"]==s["seed"] and r["execution"]["arm_order"]==s["order"],"execution settings")
        require(r["arms"]["grouped"]["initial"]==r["arms"]["dispersed"]["initial"],"paired initialization")
        require(r["execution"]["model_generations"]==273 and len(r["baseline"]["rows"])==91 and all(len(a["rows"])==91 for a in r["arms"].values()),"actual eval rows")
        for mode,a in r["arms"].items():
            require(a["actual_budget"]==c.BUDGET and len(a["history"])==24,"actual budget")
        counts={k:{key:{"n":v["n"],"exact":v["exact"],"groups":v["groups"],"whole_groups":v["whole_groups"]} for key,v in a["summary"].items()} for k,a in {"baseline":r["baseline"],**r["arms"]}.items()}
        rec={"id":s["id"],"seed":s["seed"],"schedule_seed":s["schedule_seed"],"order":s["order"],"initial":r["arms"]["grouped"]["initial"],"actual_generations":273,"receipt_sha256":hashlib.sha256(raw).hexdigest(),"receipt_bytes":len(raw),"counts":counts,"training":{k:{v:a[v] for v in ("wall_seconds","cpu_process_seconds","epoch_losses","actual_budget","final")} for k,a in r["arms"].items()}}
        all_pairs.append(rec)
        print("REPLICATION_PAIR_COMPLETE",json.dumps(rec,ensure_ascii=False),flush=True)
    require(len({r["initial"]["adapter"] for r in all_pairs})==3,"independent initialization")
    report={"schema":"public-neutral-batch-replication-result-v1","design_sha256":c.sha(ROOT/"design.json"),"wrapper_sha256":c.sha(pathlib.Path(__file__)),"training_source_sha256":c.sha(ORIGINAL_ROOT/"cohesion.py"),"pairs":all_pairs,"actual_generations":sum(r["actual_generations"] for r in all_pairs),"optimizer_updates":144,"scope":"three new paired seed/schedule combinations; no independent final holdout; not factorial"}
    (out/"replication-summary.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("REPLICATION_COMPLETE",json.dumps(report,ensure_ascii=False),flush=True)

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("mode",choices=["check","run"])
    ap.add_argument("out",nargs="?",type=pathlib.Path)
    a=ap.parse_args()
    if a.mode=="check": check()
    else: require(a.out is not None,"output path");run(a.out)
