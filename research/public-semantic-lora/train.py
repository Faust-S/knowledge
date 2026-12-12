"""Public neutral paired frozen/LoRA CPU pilot. No private inputs."""
import argparse
import collections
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
sys.path.insert(0, str(ROOT.parent / "public-small-checkpoint"))
from acquire import MODEL, REV, WEIGHT, FILES, sha, require

SEED = 20261212
EPOCHS = 3
BATCH = 4
RANK = 8
LR = 0.001
MAX_NEW = 12

def normal(s):
    return s.strip().lower().rstrip(".")

def read_corpus():
    data = json.loads((ROOT / "corpus.json").read_text(encoding="utf-8"))
    require(data["schema"] == "public-neutral-contrast-v1", "corpus schema")
    expected = {"train": 40, "development": 30, "retention": 4}
    groups = {}
    ids = set()
    texts = set()
    for split, n in expected.items():
        require(len(data[split]) == n, "split count")
        for row in data[split]:
            require(set(row) == {"id", "group", "family", "domain", "prompt", "expected"}, "row keys")
            require(row["id"] not in ids and row["prompt"] not in texts, "duplicate")
            ids.add(row["id"]); texts.add(row["prompt"])
            g = groups.setdefault(row["group"], {"split": split, "family": row["family"], "labels": []})
            require(g["split"] == split and g["family"] == row["family"], "group crossing split")
            g["labels"].append(row["expected"])
    for g in groups.values():
        if g["family"] == "polarity": require(sorted(g["labels"]) == ["Д","Н","У"], "polarity group")
        elif g["family"] == "source": require(sorted(g["labels"]) == ["1","2"], "source group")
        else: require(g["split"] == "retention" and len(g["labels"]) == 1, "retention group")
    return data

def score(rows):
    groups = collections.defaultdict(list)
    for r in rows: groups[r["group"]].append(r)
    semantic = [r for r in rows if r["family"] != "general"]
    return {
        "n": len(rows),
        "exact": sum(r["exact"] for r in rows),
        "groups": len(groups),
        "whole_groups": sum(all(r["exact"] for r in g) for g in groups.values()),
        "distinct_response_groups": sum(len({normal(r["answer"]) for r in g}) == len(g) for g in groups.values()),
        "false_unknown": sum(r["family"] == "polarity" and r["expected"] != "У" and normal(r["answer"]) == "у" for r in semantic),
        "false_determinate": sum(r["family"] == "polarity" and r["expected"] == "У" and normal(r["answer"]) in ("д","н") for r in semantic),
        "invalid_semantic_format": sum((r["family"] == "polarity" and normal(r["answer"]) not in ("д","н","у")) or (r["family"] == "source" and normal(r["answer"]) not in ("1","2")) for r in semantic),
        "input_tokens": sum(r["input_tokens"] for r in rows),
        "output_tokens": sum(r["output_tokens"] for r in rows),
        "seconds": sum(r["seconds"] for r in rows),
        "hit_limit": sum(r["hit_limit"] for r in rows),
    }

def summarized(rows):
    return {k: score(v) for k,v in {
        "development": [r for r in rows if r["family"] != "general"],
        "polarity": [r for r in rows if r["family"] == "polarity"],
        "source": [r for r in rows if r["family"] == "source"],
        "lexical": [r for r in rows if r["domain"] == "lexical"],
        "paraphrase": [r for r in rows if r["domain"] == "paraphrase"],
        "retention": [r for r in rows if r["family"] == "general"],
    }.items()}

def tensor_digest(model, trainable):
    import torch
    h = hashlib.sha256()
    for name, p in model.named_parameters():
        if p.requires_grad != trainable: continue
        h.update(name.encode()); h.update(b"\0")
        h.update(str(tuple(p.shape)).encode()); h.update(str(p.dtype).encode()); h.update(b"\0")
        a = p.detach().cpu().contiguous().view(torch.uint8).numpy()
        h.update(memoryview(a).cast("B"))
    return h.hexdigest()

def run(out):
    import torch
    import transformers
    import peft
    import tokenizers
    import accelerate
    from transformers import AutoTokenizer, AutoModelForCausalLM
    from peft import LoraConfig, TaskType, get_peft_model

    data = read_corpus()
    modeldir = out / "snapshot"
    manifest = json.loads((out / "manifest.json").read_text())
    require(manifest["model"] == MODEL and manifest["revision"] == REV and manifest["license"] == "apache-2.0", "checkpoint manifest")
    require(manifest["files"]["model.safetensors"]["sha256"] == WEIGHT, "weight manifest")
    for name in FILES:
        p = modeldir / name
        require(p.is_file() and not p.is_symlink() and p.stat().st_size == manifest["files"][name]["bytes"] and sha(p) == manifest["files"][name]["sha256"], "snapshot drift: "+name)
    torch.set_num_threads(min(4, os.cpu_count() or 1))
    torch.manual_seed(SEED)
    random.seed(SEED)
    t = time.perf_counter()
    tok = AutoTokenizer.from_pretrained(modeldir, local_files_only=True, trust_remote_code=False)
    model = AutoModelForCausalLM.from_pretrained(modeldir, local_files_only=True, trust_remote_code=False, use_safetensors=True, dtype=torch.bfloat16)
    model.eval().requires_grad_(False)
    base_parameters = sum(p.numel() for p in model.parameters())
    load_seconds = time.perf_counter() - t
    require(base_parameters == 494032768, "model size drift")
    require(tok.eos_token_id is not None and tok.pad_token_id is not None, "tokens")
    def prompt_ids(row):
        return tok.apply_chat_template([{"role":"user","content":row["prompt"]}], tokenize=True, add_generation_prompt=True)
    def encode(row):
        prefix = prompt_ids(row)
        full = tok.apply_chat_template([{"role":"user","content":row["prompt"]},{"role":"assistant","content":row["expected"]}], tokenize=True, add_generation_prompt=False)
        require(full[:len(prefix)] == prefix and len(full) > len(prefix), "assistant prefix mismatch "+row["id"])
        tail = full[len(prefix):]
        require(tok.eos_token_id in tail, "missing assistant eos")
        end = tail.index(tok.eos_token_id)+1
        target = tail[:end]
        require(tok.decode(target,skip_special_tokens=True).strip() == row["expected"], "assistant target mismatch "+row["id"])
        full = prefix+target
        require(len(full) <= 256, "context overflow")
        return {"id":row["id"],"prefix":len(prefix),"full":full,"labels":[-100]*len(prefix)+target,"target":len(target)}
    encoded = {r["id"]:encode(r) for r in data["train"]}
    def eval_rows(m):
        m.eval()
        rows = []
        with torch.inference_mode():
            for r in data["development"] + data["retention"]:
                ids = torch.tensor([prompt_ids(r)], dtype=torch.long)
                start = time.perf_counter()
                y = m.generate(input_ids=ids,attention_mask=torch.ones_like(ids),do_sample=False,max_new_tokens=MAX_NEW,use_cache=True,pad_token_id=tok.pad_token_id)
                gen = y[0,ids.shape[1]:]
                answer = tok.decode(gen,skip_special_tokens=True)
                rows.append({**r,"answer":answer,"exact":normal(answer)==normal(r["expected"]),"input_tokens":ids.shape[1],"output_tokens":len(gen),"seconds":time.perf_counter()-start,"hit_limit":len(gen)==MAX_NEW})
        return rows
    before = eval_rows(model)
    print("BASELINE",json.dumps(summarized(before),ensure_ascii=False),flush=True)
    model = get_peft_model(model,LoraConfig(task_type=TaskType.CAUSAL_LM,r=RANK,lora_alpha=2*RANK,lora_dropout=0.0,bias="none",target_modules=["q_proj","v_proj"]))
    trainable = [(n,p) for n,p in model.named_parameters() if p.requires_grad]
    require(bool(trainable) and all("lora_" in n for n,p in trainable), "non-adapter trainable")
    n_trainable = sum(p.numel() for n,p in trainable)
    base_hash0 = tensor_digest(model,False)
    adapter_hash0 = tensor_digest(model,True)
    optimizer = torch.optim.AdamW([p for n,p in trainable],lr=LR,weight_decay=0)
    model.train()
    model.config.use_cache = False
    history = []
    effective_tokens = 0
    padded_tokens = 0
    loss_tokens = 0
    order = []
    t0 = time.perf_counter()
    cpu0 = time.process_time()
    rng = random.Random(SEED)
    for epoch in range(EPOCHS):
        indices = list(encoded)
        rng.shuffle(indices)
        order.extend(indices)
        for k in range(0,len(indices),BATCH):
            batch = [encoded[x] for x in indices[k:k+BATCH]]
            width = max(len(x["full"]) for x in batch)
            input_ids = torch.tensor([x["full"]+[tok.pad_token_id]*(width-len(x["full"])) for x in batch],dtype=torch.long)
            attention = torch.tensor([[1]*len(x["full"])+[0]*(width-len(x["full"])) for x in batch],dtype=torch.long)
            labels = torch.tensor([x["labels"]+[-100]*(width-len(x["labels"])) for x in batch],dtype=torch.long)
            n_targets = sum(x["target"] for x in batch)
            require(int((labels!=-100).sum())==n_targets and bool(((labels==-100)|(attention==1)).all()), "loss mask")
            optimizer.zero_grad(set_to_none=True)
            result = model(input_ids=input_ids,attention_mask=attention,labels=labels,use_cache=False)
            loss = result.loss
            require(bool(torch.isfinite(loss)), "nonfinite loss")
            loss.backward()
            norm = float(torch.nn.utils.clip_grad_norm_([p for n,p in trainable],1.0))
            require(math.isfinite(norm),"nonfinite gradient")
            optimizer.step()
            effective_tokens += int(attention.sum())
            padded_tokens += input_ids.numel()
            loss_tokens += n_targets
            rec = {"step":len(history)+1,"epoch":epoch+1,"ids":[x["id"] for x in batch],"loss":float(loss.detach()),"grad_norm":norm,"effective_tokens":int(attention.sum()),"positions":input_ids.numel(),"loss_tokens":n_targets}
            history.append(rec)
            if len(history)%5==0 or len(history)==1: print("TRAIN_STEP",json.dumps(rec),flush=True)
            del result,loss
    train_wall = time.perf_counter()-t0
    train_cpu = time.process_time()-cpu0
    optimizer.zero_grad(set_to_none=True)
    require(len(history)==EPOCHS*math.ceil(len(encoded)/BATCH),"incomplete optimizer schedule")
    require(collections.Counter(order)==collections.Counter({i:EPOCHS for i in encoded}),"exposure drift")
    base_hash1 = tensor_digest(model,False)
    adapter_hash1 = tensor_digest(model,True)
    require(base_hash0==base_hash1,"frozen parameters changed")
    require(adapter_hash0!=adapter_hash1,"adapter unchanged")
    model.eval()
    model.config.use_cache=True
    after = eval_rows(model)
    print("ADAPTED",json.dumps(summarized(after),ensure_ascii=False),flush=True)
    adapter = out/"adapter"
    model.save_pretrained(adapter,safe_serialization=True)
    adapter_manifest = {p.name:{"bytes":p.stat().st_size,"sha256":sha(p)} for p in sorted(adapter.iterdir()) if p.is_file()}
    require("adapter_model.safetensors" in adapter_manifest and "adapter_config.json" in adapter_manifest,"adapter export")
    def transitions(a,b):
        require([x["id"] for x in a]==[x["id"] for x in b],"paired evaluation drift")
        return {f"{x}->{y}":sum(r["exact"]==x and s["exact"]==y for r,s in zip(a,b)) for x in (False,True) for y in (False,True)}
    n_dev=len(data["development"])
    report = {"schema":"public-neutral-lora-paired-v1","model":MODEL,"revision":REV,"weight_sha256":WEIGHT,"manifest":manifest,"corpus_sha256":sha(ROOT/"corpus.json"),"source_sha256":sha(pathlib.Path(__file__)), "versions":{"torch":torch.__version__,"transformers":transformers.__version__,"peft":peft.__version__,"tokenizers":tokenizers.__version__,"accelerate":accelerate.__version__,"python":sys.version},"execution":{"device":"cpu","dtype":"bfloat16 frozen base","threads":torch.get_num_threads(),"seed":SEED,"load_seconds":load_seconds,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"max_new_tokens":MAX_NEW,"decode":"greedy"},
    "training":{"epochs":EPOCHS,"batch_size":BATCH,"rank":RANK,"alpha":2*RANK,"target_modules":["q_proj","v_proj"],"learning_rate":LR,"optimizer":"AdamW","base_parameters":base_parameters,"trainable_parameters":n_trainable,"steps":len(history),"examples":len(encoded),"exposures":len(order),"effective_tokens":effective_tokens,"positions":padded_tokens,"loss_tokens":loss_tokens,"wall_seconds":train_wall,"cpu_process_seconds":train_cpu,"base_hash_before":base_hash0,"base_hash_after":base_hash1,"adapter_hash_before":adapter_hash0,"adapter_hash_after":adapter_hash1,"history":history,"lengths":[{"id":x["id"],"prefix":x["prefix"],"full":len(x["full"]),"target":x["target"]} for x in encoded.values()]},
    "before":before,"after":after,"before_summary":summarized(before),"after_summary":summarized(after),"paired_development":transitions(before[:n_dev],after[:n_dev]),"paired_retention":transitions(before[n_dev:],after[n_dev:]),"adapter_files":adapter_manifest,"scope":"public authored neutral development, single seed, not independent final holdout"}
    (out/"lora-receipt.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("PUBLIC_LORA_COMPLETE",json.dumps({"summary_before":report["before_summary"],"summary_after":report["after_summary"],"training":{k:v for k,v in report["training"].items() if k not in ("history","lengths")},"adapter_files":adapter_manifest},ensure_ascii=False),flush=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=["check","run"])
    parser.add_argument("out",nargs="?",type=pathlib.Path)
    args=parser.parse_args()
    if args.mode=="check":
        data=read_corpus()
        print("CORPUS_CHECK",json.dumps({s:len(data[s]) for s in ("train","development","retention")}))
    else:
        require(args.out is not None,"output")
        run(args.out)
