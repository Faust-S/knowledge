"""Reopen exact public LoRA 0.46 and measure real on/off routing; no training."""
import argparse
import collections
import contextlib
import hashlib
import json
import os
import pathlib
import resource
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/"public-semantic-lora"))
from train import read_corpus, normal, score, MODEL, REV, WEIGHT, FILES, sha, require

CORPUS_SHA = "d4fc4b349380d0105e6b1eacf9db9cbfe88c7d283f9f22732021c39d4cd8c9a5"
RECEIPT_SHA = "40e83603b774627a5a065fcc37669133295f8837c833576d3fa519fc4a6d5a2b"
ADAPTER_SHA = "c3f5244b1c045e449f24a77e4d3b995a6c182c7fe993b14a5c0c189aed226607"
CONFIG_SHA = "056528b644fea6795852cf265f1b521eeb991cc345fe25f747ec56fa988cda2e"
CONTRACTS = {"semantic.polarity.v1":True,"semantic.source.v1":True,"general.v1":False}
FAMILY_CONTRACT = {"polarity":"semantic.polarity.v1","source":"semantic.source.v1","general":"general.v1"}
MAX_NEW = 12
SEED = 20261212

def route(contract):
    if not isinstance(contract,str) or contract not in CONTRACTS: raise ValueError("unknown task contract")
    return CONTRACTS[contract]

def data_rows():
    require(sha(ROOT.parent/"public-semantic-lora"/"corpus.json")==CORPUS_SHA,"prior corpus drift")
    old=read_corpus()
    new=json.loads((ROOT/"fresh.json").read_text(encoding="utf-8"))
    require(new["schema"]=="public-neutral-reload-v1" and len(new["fresh"])==27,"fresh corpus")
    historical=[{**r,"contract":FAMILY_CONTRACT[r["family"]],"split":"historical"} for r in old["development"]+old["retention"]]
    fresh=[{**r,"split":"fresh"} for r in new["fresh"]]
    rows=historical+fresh
    universe=old["train"]+rows
    require(len(rows)==61 and len({r["id"] for r in universe})==len(universe) and len({r["prompt"] for r in universe})==len(universe),"split overlap")
    for r in rows: require(r["contract"]==FAMILY_CONTRACT[r["family"]],"contract drift")
    for s in ("historical","fresh"):
        counts=collections.Counter(r["family"] for r in rows if r["split"]==s)
        require(counts==({"polarity":18,"source":12,"general":4} if s=="historical" else {"polarity":9,"source":6,"general":12}),"split family counts")
    for k in (None,"", "semantic.unknown.v1", "general.v1 ", ["general.v1"]):
        try: route(k)
        except ValueError: pass
        else: raise RuntimeError("unknown route accepted")
    return rows

def param_hash(model,adapter):
    import torch
    h=hashlib.sha256()
    for name,p in model.named_parameters():
        if ("lora_" in name)!=adapter: continue
        h.update(name.encode()); h.update(b"\0")
        h.update(str(tuple(p.shape)).encode()); h.update(str(p.dtype).encode()); h.update(b"\0")
        h.update(memoryview(p.detach().cpu().contiguous().view(torch.uint8).numpy()).cast("B"))
    return h.hexdigest()

def groups_summary(rows):
    filters={
        "historical_semantic":lambda r:r["split"]=="historical" and r["family"]!="general",
        "historical_general":lambda r:r["split"]=="historical" and r["family"]=="general",
        "fresh_semantic":lambda r:r["split"]=="fresh" and r["family"]!="general",
        "fresh_general":lambda r:r["split"]=="fresh" and r["family"]=="general",
        "fresh_near_domain":lambda r:r["split"]=="fresh" and r["domain"]=="near_domain",
        "all_semantic":lambda r:r["family"]!="general",
        "all_general":lambda r:r["family"]=="general",
        "all":lambda r:True,
    }
    return {k:score([r for r in rows if f(r)]) for k,f in filters.items()}

def run(out,prior_dir):
    import torch, transformers, peft, tokenizers, accelerate
    from transformers import AutoTokenizer,AutoModelForCausalLM
    from peft import PeftModel
    rows=data_rows()
    old_path=prior_dir/"lora-receipt.json"
    ad=prior_dir/"adapter"
    require(old_path.stat().st_size==64956 and sha(old_path)==RECEIPT_SHA,"original receipt drift")
    require((ad/"adapter_model.safetensors").stat().st_size==2175168 and sha(ad/"adapter_model.safetensors")==ADAPTER_SHA,"original adapter drift")
    require(sha(ad/"adapter_config.json")==CONFIG_SHA,"original adapter config drift")
    old=json.loads(old_path.read_text())
    require(old["revision"]==REV and old["weight_sha256"]==WEIGHT and old["corpus_sha256"]==CORPUS_SHA,"prior bindings")
    manifest=json.loads((out/"manifest.json").read_text())
    require(manifest==old["manifest"],"original snapshot manifest mismatch")
    modeldir=out/"snapshot"
    for f in FILES:
        p=modeldir/f
        require(p.is_file() and not p.is_symlink() and p.stat().st_size==manifest["files"][f]["bytes"] and sha(p)==manifest["files"][f]["sha256"],"snapshot drift "+f)
    torch.set_num_threads(min(4,os.cpu_count() or 1))
    torch.manual_seed(SEED)
    versions={"torch":torch.__version__,"transformers":transformers.__version__,"peft":peft.__version__,"tokenizers":tokenizers.__version__,"accelerate":accelerate.__version__}
    for k,v in versions.items(): require(v==old["versions"][k],"library drift "+k)
    tok=AutoTokenizer.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False)
    start=time.perf_counter()
    base=AutoModelForCausalLM.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False,use_safetensors=True,dtype=torch.bfloat16)
    base.eval().requires_grad_(False)
    require(sum(p.numel() for p in base.parameters())==494032768,"base size")
    base_load_seconds=time.perf_counter()-start
    def predict(model,r,enabled=None):
        start=time.perf_counter()
        ids=torch.tensor([tok.apply_chat_template([{"role":"user","content":r["prompt"]}],tokenize=True,add_generation_prompt=True)],dtype=torch.long)
        with (model.disable_adapter() if enabled is False else contextlib.nullcontext()):
            with torch.inference_mode():
                y=model.generate(input_ids=ids,attention_mask=torch.ones_like(ids),do_sample=False,max_new_tokens=MAX_NEW,use_cache=True,pad_token_id=tok.pad_token_id)
        gen=y[0,ids.shape[1]:]
        text=tok.decode(gen,skip_special_tokens=True)
        return {**r,"answer":text,"exact":normal(text)==normal(r["expected"]),"input_tokens":ids.shape[1],"output_tokens":len(gen),"token_ids":gen.tolist(),"seconds":time.perf_counter()-start,"hit_limit":len(gen)==MAX_NEW}
    bare=[predict(base,r) for r in rows]
    print("BARE",json.dumps(groups_summary(bare),ensure_ascii=False),flush=True)
    start=time.perf_counter()
    model=PeftModel.from_pretrained(base,ad,is_trainable=False,local_files_only=True)
    model.eval().requires_grad_(False)
    load_seconds=time.perf_counter()-start
    require(not any(p.requires_grad for p in model.parameters()),"trainable parameters")
    require(sum(p.numel() for n,p in model.named_parameters() if "lora_" in n)==540672,"adapter count")
    hashes={"base":param_hash(model,False),"adapter":param_hash(model,True)}
    require(hashes["base"]==old["training"]["base_hash_after"],"loaded base tensor hash")
    require(hashes["adapter"]==old["training"]["adapter_hash_after"],"loaded adapter tensor hash")
    always=[predict(model,r,True) for r in rows]
    print("ALWAYS",json.dumps(groups_summary(always),ensure_ascii=False),flush=True)
    # A disabled context is exercised on every historical prompt, including semantic tasks.
    disabled=[predict(model,r,False) for r in rows if r["split"]=="historical"]
    # Execute rather than calculate the routed policy. Alternate independent requests
    # from each domain; then continue remaining semantic requests in their order.
    special=[r for r in rows if route(r["contract"])]
    ordinary=[r for r in rows if not route(r["contract"])]
    mixed=[]
    for i in range(max(len(special),len(ordinary))):
        if i<len(special): mixed.append(special[i])
        if i<len(ordinary): mixed.append(ordinary[i])
    mixed_result=[]
    for r in mixed:
        t=time.perf_counter()
        enabled=route(r["contract"])
        route_ns=int((time.perf_counter()-t)*1e9)
        pred=predict(model,r,enabled)
        mixed_result.append({**pred,"adapter_enabled":enabled,"dispatch_ns":route_ns})
    by_id={r["id"]:r for r in mixed_result}
    selected=[by_id[r["id"]] for r in rows]
    require(param_hash(model,False)==hashes["base"] and param_hash(model,True)==hashes["adapter"],"inference mutated weights")
    def same(a,b): return a["token_ids"]==b["token_ids"] and a["input_tokens"]==b["input_tokens"] and a["answer"]==b["answer"]
    def old_match(a,b): return a["id"]==b["id"] and a["prompt"]==b["prompt"] and a["expected"]==b["expected"] and a["answer"]==b["answer"] and a["input_tokens"]==b["input_tokens"] and a["output_tokens"]==b["output_tokens"]
    historic=len(old["before"])
    require(historic==34,"historical size")
    checks={
        "prior_base": {"matches":sum(old_match(a,b) for a,b in zip(bare[:historic],old["before"])),"n":historic},
        "prior_adapted":{"matches":sum(old_match(a,b) for a,b in zip(always[:historic],old["after"])),"n":historic},
        "disable_vs_bare":{"matches":sum(same(a,b) for a,b in zip(disabled,bare[:historic])),"n":historic},
        "selected_vs_intended":{"matches":sum(same(r,a if route(r["contract"]) else b) for r,a,b in zip(selected,always,bare)),"n":len(rows)}
    }
    report={
        "schema":"public-neutral-adapter-reload-v1","source_sha256":sha(pathlib.Path(__file__)),"fresh_sha256":sha(ROOT/"fresh.json"),"prior_receipt_sha256":RECEIPT_SHA,"prior_adapter_sha256":ADAPTER_SHA,"prior_adapter_config_sha256":CONFIG_SHA,"model":MODEL,"revision":REV,"weight_sha256":WEIGHT,"versions":versions,"hashes":hashes,"device":"cpu","threads":torch.get_num_threads(),"dtype":"bfloat16","seed":SEED,"max_new_tokens":MAX_NEW,"base_load_seconds":base_load_seconds,"adapter_load_seconds":load_seconds,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"training_steps":0,"route_contracts":CONTRACTS,"unknown_contract_rejected":5,"routing_switches":sum(route(a["contract"])!=route(b["contract"]) for a,b in zip(mixed,mixed[1:])),"dispatch_ns_total":sum(r["dispatch_ns"] for r in selected),"actual_model_calls":len(bare)+len(always)+len(disabled)+len(selected),"checks":checks,"summary":{"bare":groups_summary(bare),"always":groups_summary(always),"selected":groups_summary(selected)},"rows":{"bare":bare,"always":always,"disabled":disabled,"selected":selected},"mixed_order":[r["id"] for r in mixed],"limitations":["Trusted declared task contract, not automatic recognition of intent from free text.","Fresh authored probes share training mechanisms and are not a final independent holdout.","Strict exact matching; small general set does not estimate population retention.","No training or private subject corpus."]
    }
    (out/"reload-receipt.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("RELOAD_COMPLETE",json.dumps({k:v for k,v in report.items() if k not in ("rows","mixed_order")},ensure_ascii=False),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=["check","run"])
    p.add_argument("out",nargs="?",type=pathlib.Path)
    p.add_argument("prior",nargs="?",type=pathlib.Path)
    a=p.parse_args()
    if a.mode=="check": print("CORPUS_CHECK",len(data_rows()))
    else: run(a.out,a.prior)
