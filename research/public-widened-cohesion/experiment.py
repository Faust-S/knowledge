"""Separate widened-BF16 R1 experiment. Same records and schedule; not native BF16 replication."""
import argparse
import base64
import collections
import gc
import gzip
import hashlib
import json
import math
import os
import pathlib
import random
import resource
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/"public-semantic-reload"))
from reload import data_rows, groups_summary, param_hash, read_corpus, normal, MODEL, REV, WEIGHT, FILES, sha, require

SEED=20261213
WIDTH=112
MAX_NEW=12
ORDER=("dispersed","grouped")
BASE_HASH="076a4f8e877ddfea2f0cb5f020a98cae03e994d2f4bf30e9da1c77989b5768d5"
BUDGET={"steps":24,"exposures":120,"effective_tokens":11853,"padded_positions":13440,"loss_tokens":240}

# Use the exact widening implementation qualified on one real Qwen record.
sys.path.insert(0,str(ROOT.parent/"public-cpu-portability"))
from qualify import widened,hardware
from train import score
from reload import groups_summary as original_summary
from reload import data_rows as original_rows

def data_rows():
    old=original_rows()
    extra=json.loads((ROOT/"extra.json").read_text(encoding="utf-8"))
    require(extra["schema"]=="public-widened-cohesion-probes-v1" and extra["origin_design_blob"]=="1c398aa42c762f8acf7cad7ef2a4a8a7b6ee4bed","extra provenance")
    rows=old+extra["rows"]
    all_rows=read_corpus()["train"]+rows
    require(len(rows)==91 and len(extra["rows"])==30 and len({r["id"] for r in all_rows})==len({r["prompt"] for r in all_rows})==131,"control identity")
    require(len({r["group"] for r in extra["rows"]})==12 and all(r["split"]=="replication" for r in extra["rows"]),"new groups")
    return rows

def groups_summary(rows):
    s=original_summary(rows)
    s["replication_semantic"]=score([r for r in rows if r["split"]=="replication"])
    s["old_semantic"]=score([r for r in rows if r["family"]!="general" and r["split"]!="replication"])
    return s

def load_plan():
    p=json.loads((ROOT/"schedule.json").read_text(encoding="utf-8"))
    require(p["schema"]=="public-neutral-cohesion-schedule-v1","schema")
    require(p["protocol"]=={"epochs":3,"batch_size":5,"width":WIDTH,"seed":SEED,"rank":8,"alpha":16,"learning_rate":0.001},"protocol")
    records={r["id"]:r for r in read_corpus()["train"]}
    lengths={r["id"]:r for r in p["measured_lengths"]}
    require(len(records)==len(lengths)==40 and set(records)==set(lengths),"record set")
    require(sum(r["full"] for r in lengths.values())==3951 and all(r["target"]==2 and r["full"]<=WIDTH for r in lengths.values()),"token lengths")
    checks={}
    for arm in ORDER:
        steps=p["arms"][arm]
        tally=collections.Counter()
        counts=collections.Counter()
        co=complete=0
        require(len(steps)==24,"schedule size")
        for i,b in enumerate(steps):
            require(b["step"]==i+1 and b["epoch"]==1+i//8 and len(b["ids"])==5 and len(set(b["ids"]))==5,"schedule index")
            rs=[records[k] for k in b["ids"]]
            require([r["expected"] for r in rs]==["Д","Н","У","1","2"],"class balance")
            g=collections.Counter(r["group"] for r in rs)
            co+=sum(n*(n-1)//2 for n in g.values())
            complete+=sum(n==(3 if k.startswith("TP") else 2) for k,n in g.items())
            effective=sum(lengths[k]["full"] for k in b["ids"])
            require(b["effective_tokens"]==effective and b["positions"]==560 and b["loss_tokens"]==10,"declared step cost")
            counts.update(steps=1,exposures=5,effective_tokens=effective,padded_positions=560,loss_tokens=10)
            tally.update(b["ids"])
        for e in range(3):
            require(collections.Counter(k for b in steps[e*8:e*8+8] for k in b["ids"])==collections.Counter({k:1 for k in records}),"epoch permutation")
        require(dict(counts)==BUDGET and tally==collections.Counter({k:3 for k in records}),"total budget")
        require((co,complete)==((96,48) if arm=="grouped" else (0,0)),"cohesion")
        require(all(p["metrics"][arm][k]==v for k,v in BUDGET.items()),"registered metrics")
        checks[arm]={**counts,"related_pairs":co,"whole_group_presentations":complete}
    return p,records,lengths,checks

def paired(a,b):
    require([r["id"] for r in a]==[r["id"] for r in b],"evaluation row mismatch")
    return {k:{f"{x}->{y}":sum(r["exact"]==x and s["exact"]==y for r,s in zip(a,b) if f(r)) for x in (False,True) for y in (False,True)} for k,f in {"semantic":lambda r:r["family"]!="general","general":lambda r:r["family"]=="general","fresh_semantic":lambda r:r["split"]=="fresh" and r["family"]!="general"}.items()}

def run(out):
    import torch, transformers, peft, tokenizers, accelerate
    from transformers import AutoTokenizer, AutoModelForCausalLM
    from peft import LoraConfig, TaskType, get_peft_model
    p,records,lengths,checks=load_plan()
    evaluation=data_rows()
    modeldir=out/"snapshot"
    manifest=json.loads((out/"manifest.json").read_text())
    require(manifest["model"]==MODEL and manifest["revision"]==REV and manifest["files"]["model.safetensors"]["sha256"]==WEIGHT,"snapshot provenance")
    for n in FILES:
        f=modeldir/n
        require(f.is_file() and not f.is_symlink() and f.stat().st_size==manifest["files"][n]["bytes"] and sha(f)==manifest["files"][n]["sha256"],"snapshot mismatch "+n)
    versions={"torch":torch.__version__,"transformers":transformers.__version__,"peft":peft.__version__,"tokenizers":tokenizers.__version__,"accelerate":accelerate.__version__}
    require(versions=={"torch":"2.10.0+cpu","transformers":"4.57.3","peft":"0.18.0","tokenizers":"0.22.2","accelerate":"1.12.0"},"library drift")
    torch.set_num_threads(min(4,os.cpu_count() or 1))
    torch.set_num_interop_threads(1)
    torch.set_float32_matmul_precision("highest")
    env=hardware()
    env["torch_cpu_capability"]=torch.backends.cpu.get_cpu_capability()
    env["threads"]=torch.get_num_threads()
    print("WIDENED_HARDWARE",json.dumps(env),flush=True)
    evidence=out/"partial"
    evidence.mkdir(exist_ok=False)
    tok=AutoTokenizer.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False)
    def prompt_ids(r):
        return tok.apply_chat_template([{"role":"user","content":r["prompt"]}],tokenize=True,add_generation_prompt=True)
    encoded={}
    for k,r in records.items():
        pre=prompt_ids(r)
        full=tok.apply_chat_template([{"role":"user","content":r["prompt"]},{"role":"assistant","content":r["expected"]}],tokenize=True,add_generation_prompt=False)
        require(full[:len(pre)]==pre and tok.eos_token_id in full[len(pre):],"assistant boundary "+k)
        tail=full[len(pre):]
        target=tail[:tail.index(tok.eos_token_id)+1]
        require(tok.decode(target,skip_special_tokens=True).strip()==r["expected"],"target content "+k)
        seq=pre+target
        require(len(seq)==lengths[k]["full"] and len(target)==lengths[k]["target"],"native length drift "+k)
        encoded[k]={"full":seq,"labels":[-100]*len(pre)+target,"target":len(target)}
    print("NATIVE_LENGTHS_VERIFIED",len(encoded),flush=True)
    prompts={r["id"]:prompt_ids(r) for r in evaluation}
    def evaluate(model,tag):
        model.eval()
        result=[]
        with torch.inference_mode():
            for r in evaluation:
                ids=torch.tensor([prompts[r["id"]]],dtype=torch.long)
                t=time.perf_counter()
                y=model.generate(input_ids=ids,attention_mask=torch.ones_like(ids),do_sample=False,max_new_tokens=MAX_NEW,use_cache=True,pad_token_id=tok.pad_token_id)
                gen=y[0,ids.shape[1]:]
                ans=tok.decode(gen,skip_special_tokens=True)
                result.append({**r,"answer":ans,"exact":normal(ans)==normal(r["expected"]),"input_tokens":ids.shape[1],"output_tokens":len(gen),"token_ids":gen.tolist(),"seconds":time.perf_counter()-t,"hit_limit":len(gen)==MAX_NEW})
        print("EVALUATED",tag,json.dumps(groups_summary(result),ensure_ascii=False),flush=True)
        return result
    def load_base():
        m=AutoModelForCausalLM.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False,use_safetensors=True,dtype=torch.bfloat16)
        require(sum(p.numel() for p in m.parameters())==494032768,"base size")
        return m.eval().requires_grad_(False)
    result={}
    baseline=None
    start_hash=None
    for arm in ORDER:
        torch.manual_seed(SEED)
        random.seed(SEED)
        base=load_base()
        if baseline is None:
            with widened(base,True) as patched:
                require(len(patched)==169,"baseline widened module count")
                baseline=evaluate(base,"baseline")
            (evidence/"baseline.json").write_text(json.dumps({"rows":baseline,"summary":groups_summary(baseline)},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        torch.manual_seed(SEED)
        random.seed(SEED)
        model=get_peft_model(base,LoraConfig(task_type=TaskType.CAUSAL_LM,r=8,lora_alpha=16,lora_dropout=0.0,bias="none",target_modules=["q_proj","v_proj"]))
        trainable=[(n,v) for n,v in model.named_parameters() if v.requires_grad]
        require(len(trainable)==96 and sum(v.numel() for n,v in trainable)==540672 and all("lora_" in n and v.dtype==torch.float32 for n,v in trainable),"trainable set")
        with widened(model,True) as patched:
            require(len(patched)==169,"widened module count")
            initial={"base":param_hash(model,False),"adapter":param_hash(model,True)}
            require(initial["base"]==BASE_HASH,"base tensor hash")
            if start_hash is None: start_hash=initial
            require(initial==start_hash,"initial states differ")
            opt=torch.optim.AdamW([v for n,v in trainable],lr=0.001,weight_decay=0)
            require(not opt.state,"optimizer not fresh")
            model.train()
            model.config.use_cache=False
            history=[]
            measured=collections.Counter()
            t0=time.perf_counter()
            cpu0=time.process_time()
            for b in p["arms"][arm]:
                batch=[encoded[k] for k in b["ids"]]
                ids=torch.tensor([x["full"]+[tok.pad_token_id]*(WIDTH-len(x["full"])) for x in batch],dtype=torch.long)
                mask=torch.tensor([[1]*len(x["full"])+[0]*(WIDTH-len(x["full"])) for x in batch],dtype=torch.long)
                labels=torch.tensor([x["labels"]+[-100]*(WIDTH-len(x["labels"])) for x in batch],dtype=torch.long)
                n_targets=int((labels!=-100).sum())
                require(list(ids.shape)==[5,WIDTH] and n_targets==10 and bool(((labels==-100)|(mask==1)).all()),"mask shape or target count")
                require(int(mask.sum())==b["effective_tokens"],"native step length")
                opt.zero_grad(set_to_none=True)
                t_step=time.perf_counter()
                from torch.nn import functional as F
                shifted=F.pad(labels,(0,1),value=-100)[...,1:].contiguous()
                keep=shifted!=-100
                require(not bool((labels[:,0]!=-100).any()) and int(keep.sum())==10 and bool((~keep|(mask==1)).all()),"causal supervision")
                core=model.get_base_model()
                hidden=core.model(input_ids=ids,attention_mask=mask,use_cache=False,return_dict=True).last_hidden_state
                require(tuple(hidden.shape)==(5,112,896),"hidden shape")
                z=core.lm_head(hidden[keep])
                require(tuple(z.shape)==(10,151936),"selected head shape")
                loss=F.cross_entropy(z.float(),shifted[keep])
                require(bool(torch.isfinite(loss)),"nonfinite loss")
                loss.backward()
                grad=float(torch.nn.utils.clip_grad_norm_([v for n,v in trainable],1.0))
                require(math.isfinite(grad),"nonfinite gradient")
                opt.step()
                counts={"steps":1,"exposures":5,"effective_tokens":int(mask.sum()),"padded_positions":ids.numel(),"loss_tokens":n_targets}
                measured.update(counts)
                h={**b,"actual":counts,"loss":float(loss.detach()),"grad_norm":grad,"step_wall_seconds":time.perf_counter()-t_step}
                history.append(h)
                print("WIDENED_TRAIN_STEP",arm,json.dumps(h),flush=True)
                with (evidence/(arm+"-steps.jsonl")).open("a",encoding="utf-8") as f:f.write(json.dumps(h)+"\n")
                del z,loss,hidden,core
            wall=time.perf_counter()-t0
            cpu=time.process_time()-cpu0
            opt.zero_grad(set_to_none=True)
            require(dict(measured)==BUDGET,"actual budget drift")
            final={"base":param_hash(model,False),"adapter":param_hash(model,True)}
            require(final["base"]==initial["base"] and final["adapter"]!=initial["adapter"],"parameter change boundary")
            model.eval()
            model.config.use_cache=True
            rows=evaluate(model,arm)
            require(final=={"base":param_hash(model,False),"adapter":param_hash(model,True)},"evaluation parameter drift")
            dest=out/("adapter-"+arm)
            model.save_pretrained(dest,safe_serialization=True)
            files={f.name:{"bytes":f.stat().st_size,"sha256":sha(f)} for f in sorted(dest.iterdir()) if f.is_file()}
            result[arm]={"initial":initial,"final":final,"actual_budget":dict(measured),"wall_seconds":wall,"cpu_process_seconds":cpu,"epoch_losses":[sum(h["loss"] for h in history if h["epoch"]==e)/8 for e in (1,2,3)],"history":history,"summary":groups_summary(rows),"rows":rows,"paired_vs_baseline":paired(baseline,rows),"adapter_files":files}
            print("ARM_COMPLETE",arm,json.dumps({k:v for k,v in result[arm].items() if k not in ("rows","history")},ensure_ascii=False),flush=True)
            (evidence/(arm+".json")).write_text(json.dumps(result[arm],ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        del opt,trainable,model,base
        gc.collect()
    require(result["grouped"]["actual_budget"]==result["dispersed"]["actual_budget"] and result["grouped"]["initial"]==result["dispersed"]["initial"],"arm comparability")
    report={"schema":"public-widened-cohesion-r1-v1","scope":"Separate numerical regime; R1 seed and schedule, expanded authored controls; not native BF16 replication","model":MODEL,"revision":REV,"weight_sha256":WEIGHT,"source_sha256":sha(pathlib.Path(__file__)),"schedule_sha256":sha(ROOT/"schedule.json"),"corpus_sha256":sha(ROOT.parent/"public-semantic-lora"/"corpus.json"),"fresh_sha256":sha(ROOT.parent/"public-semantic-reload"/"fresh.json"),"extra_sha256":sha(ROOT/"extra.json"),"widening_source_sha256":sha(ROOT.parent/"public-cpu-portability"/"qualify.py"),"hardware":env,"versions":versions,"execution":{"device":"CPU","threads":torch.get_num_threads(),"dtype":"BF16 stored weights and boundaries, FP32 GEMM for 169 frozen linears; selected head in training; same widening for all evaluation states","seed":SEED,"max_new_tokens":MAX_NEW,"arm_order":ORDER,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"model_generations":273},"native_lengths":p["measured_lengths"],"checks":checks,"baseline":{"rows":baseline,"summary":groups_summary(baseline)},"arms":result,"paired_grouped_to_dispersed":paired(result["grouped"]["rows"],result["dispersed"]["rows"]),"limitations":["One seed and one fixed schedule per arm; order and batch composition jointly differ.","Known development data, no independent final holdout.","Identical positions and target tokens, not identical measured elapsed time.","No private subject data or comparison of data selection.","Widened arithmetic differs from original BF16; no claim of equivalent optimizer trajectory or original 0.49 qualification.","One paired run; additional FP32 temporaries may increase memory."]}
    raw=(json.dumps(report,ensure_ascii=False,indent=2)+"\n").encode("utf-8")
    (out/"cohesion-receipt.json").write_bytes(raw)
    compressed=gzip.compress(raw,compresslevel=9,mtime=0)
    (out/"cohesion-receipt.json.gz").write_bytes(compressed)
    summary={**{k:v for k,v in report.items() if k not in ("baseline","arms","native_lengths")},"baseline":report["baseline"]["summary"],"arms":{k:{a:b for a,b in v.items() if a not in ("rows","history")} for k,v in result.items()},"receipt_sha256":hashlib.sha256(raw).hexdigest(),"gzip_sha256":hashlib.sha256(compressed).hexdigest(),"receipt_bytes":len(raw),"gzip_bytes":len(compressed)}
    print("WIDENED_COHESION_COMPLETE",json.dumps(summary,ensure_ascii=False),flush=True)
    s=base64.b64encode(compressed).decode("ascii")
    for i in range(0,len(s),6000):
        print("WIDENED_COHESION_GZIP",i//6000,s[i:i+6000],flush=True)

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("mode",choices=["check","run"])
    ap.add_argument("out",nargs="?",type=pathlib.Path)
    a=ap.parse_args()
    if a.mode=="check": print("SCHEDULE_CHECK",json.dumps(load_plan()[3]),"evaluation",len(data_rows()))
    else: require(a.out is not None,"output path");run(a.out)
