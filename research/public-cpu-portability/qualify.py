"""Native one-record CPU portability diagnostic on the exact public Qwen model.
No optimizer step, no learned-state substitution, no replication-quality claim.
Run each numerical mode in a separately bounded process and retain partial evidence.
"""
import argparse
import contextlib
import hashlib
import json
import math
import os
import pathlib
import platform
import resource
import sys
import time
import types

ROOT=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/"public-batch-cohesion"))
import cohesion as c

MODES=("widened_bf16","masked_bf16","full_bf16")
def require(x,m):
    if not x:raise RuntimeError(m)

def hardware():
    info=pathlib.Path("/proc/cpuinfo").read_text().split("\n\n")[0]
    flags=next((l.split(":",1)[1].split() for l in info.splitlines() if l.startswith("flags")),[])
    cpu=next((l.split(":",1)[1].strip() for l in info.splitlines() if l.startswith("model name")),"unknown")
    paths=["/sys/fs/cgroup/cpu.max","/sys/fs/cgroup/memory.max","/sys/fs/cgroup/cpu/cpu.cfs_quota_us","/sys/fs/cgroup/cpu/cpu.cfs_period_us","/sys/fs/cgroup/memory/memory.limit_in_bytes"]
    return {"cpu":cpu,"flags":{k:k in flags for k in ("avx512f","avx512_bf16","amx_bf16","amx_tile","avx2")},"visible_cpus":os.cpu_count(),"cgroup":{p:pathlib.Path(p).read_text().strip() for p in paths if pathlib.Path(p).is_file()},"python":platform.python_version()}

@contextlib.contextmanager
def widened(model,enabled):
    import torch
    import torch.nn.functional as F
    targets=[(n,m) for n,m in model.named_modules() if isinstance(m,torch.nn.Linear) and not m.weight.requires_grad]
    require(len(targets)==169,"unexpected frozen linear module count")
    require(all(m.weight.dtype==torch.bfloat16 and (m.bias is None or (m.bias.dtype==torch.bfloat16 and not m.bias.requires_grad)) for _,m in targets),"frozen linear dtype")
    if not enabled:
        yield []
        return
    original={}
    def forward(self,x):
        require(x.dtype==torch.bfloat16 and self.weight.dtype==torch.bfloat16,"widened input boundary")
        return F.linear(x.float(),self.weight.float(),None if self.bias is None else self.bias.float()).to(x.dtype)
    try:
        for n,m in targets:
            original[n]=m.forward
            m.forward=types.MethodType(forward,m)
        yield [n for n,m in targets]
    finally:
        for n,m in targets:m.forward=original[n]

def run(out,mode):
    import torch,transformers,peft,tokenizers,accelerate
    import torch.nn.functional as F
    from transformers import AutoTokenizer,AutoModelForCausalLM
    from peft import LoraConfig,TaskType,get_peft_model
    from safetensors.torch import save_file
    versions={"torch":torch.__version__,"transformers":transformers.__version__,"peft":peft.__version__,"tokenizers":tokenizers.__version__,"accelerate":accelerate.__version__}
    require(versions=={"torch":"2.10.0+cpu","transformers":"4.57.3","peft":"0.18.0","tokenizers":"0.22.2","accelerate":"1.12.0"},"library drift")
    env=hardware()
    torch.set_num_threads(min(4,os.cpu_count() or 1));torch.set_num_interop_threads(1)
    torch.set_float32_matmul_precision("highest")
    env["torch_cpu_capability"]=torch.backends.cpu.get_cpu_capability()
    env["threads"]=torch.get_num_threads()
    print("PORTABILITY_HARDWARE",mode,json.dumps(env),flush=True)
    p,records,lengths,_=c.load_plan()
    rid=p["arms"]["grouped"][0]["ids"][0]
    r=records[rid];snap=out/"snapshot"
    manifest=json.loads((out/"manifest.json").read_text())
    require(manifest["model"]==c.MODEL and manifest["revision"]==c.REV and manifest["files"]["model.safetensors"]["sha256"]==c.WEIGHT,"snapshot provenance")
    for n in c.FILES:
        f=snap/n;meta=manifest["files"][n]
        require(f.is_file() and not f.is_symlink() and f.stat().st_size==meta["bytes"] and c.sha(f)==meta["sha256"],"snapshot drift "+n)
    tok=AutoTokenizer.from_pretrained(snap,local_files_only=True,trust_remote_code=False)
    pre=tok.apply_chat_template([{"role":"user","content":r["prompt"]}],tokenize=True,add_generation_prompt=True)
    full=tok.apply_chat_template([{"role":"user","content":r["prompt"]},{"role":"assistant","content":r["expected"]}],tokenize=True,add_generation_prompt=False)
    require(full[:len(pre)]==pre and tok.eos_token_id in full[len(pre):],"assistant boundary")
    tail=full[len(pre):];target=tail[:tail.index(tok.eos_token_id)+1];seq=pre+target
    require(len(seq)==lengths[rid]["full"] and len(target)==2 and tok.decode(target,skip_special_tokens=True).strip()==r["expected"],"native token geometry")
    ids=torch.tensor([seq+[tok.pad_token_id]*(112-len(seq))],dtype=torch.long)
    mask=torch.tensor([[1]*len(seq)+[0]*(112-len(seq))],dtype=torch.long)
    labels=torch.tensor([[-100]*len(pre)+target+[-100]*(112-len(seq))],dtype=torch.long)
    shifted=F.pad(labels,(0,1),value=-100)[...,1:].contiguous();keep=shifted!=-100
    require(int(keep.sum())==2 and bool((~keep|(mask==1)).all()),"causal shift")
    torch.manual_seed(c.SEED)
    base=AutoModelForCausalLM.from_pretrained(snap,local_files_only=True,trust_remote_code=False,use_safetensors=True,dtype=torch.bfloat16)
    require(sum(x.numel() for x in base.parameters())==494032768 and base.config.hidden_size==896 and base.config.vocab_size==151936 and base.config.intermediate_size==4864,"architecture")
    base.requires_grad_(False)
    torch.manual_seed(c.SEED)
    model=get_peft_model(base,LoraConfig(task_type=TaskType.CAUSAL_LM,r=8,lora_alpha=16,lora_dropout=0.0,bias="none",target_modules=["q_proj","v_proj"]))
    model.train();model.config.use_cache=False
    trainable=[(n,v) for n,v in model.named_parameters() if v.requires_grad]
    require(len(trainable)==96 and sum(v.numel() for _,v in trainable)==540672 and all(v.dtype==torch.float32 for _,v in trainable),"adapter geometry")
    require(c.param_hash(model,False)==c.BASE_HASH,"base identity")
    # Nonzero diagnostic B values exercise gradients of both factors. This is
    # not a trained adapter or the original initialization of replication 0.49.
    g=torch.Generator(device="cpu").manual_seed(20261219)
    with torch.no_grad():
        for n,v in trainable:
            if ".lora_B." in n:v.normal_(0.0,0.001,generator=g)
    init=c.param_hash(model,True)
    print("PORTABILITY_MODEL_READY",mode,json.dumps({"base":c.BASE_HASH,"diagnostic_adapter":init,"id":rid,"positions":112,"nonpadding":len(seq),"targets":2}),flush=True)
    base=model.get_base_model()
    t,u=time.perf_counter(),time.process_time()
    with widened(model,mode=="widened_bf16") as patched:
        if mode=="full_bf16":
            z=model(input_ids=ids,attention_mask=mask,labels=labels,use_cache=False)
            loss=z.loss;logits=z.logits[keep].detach().clone()
        else:
            hidden=base.model(input_ids=ids,attention_mask=mask,use_cache=False,return_dict=True).last_hidden_state
            require(tuple(hidden.shape)==(1,112,896),"hidden shape")
            z=base.lm_head(hidden[keep])
            loss=F.cross_entropy(z.float(),shifted[keep]);logits=z.detach().clone()
        require(tuple(logits.shape)==(2,151936) and bool(torch.isfinite(loss)) and bool(torch.isfinite(logits).all()),"loss/logits")
        loss.backward()
    wall,cpu=time.perf_counter()-t,time.process_time()-u
    grads={"grad/"+n:v.grad.detach().cpu().contiguous().clone() for n,v in trainable if v.grad is not None}
    require(len(grads)==96 and all(bool(torch.isfinite(v).all()) for v in grads.values()),"gradients")
    require(c.param_hash(model,True)==init and c.param_hash(model,False)==c.BASE_HASH,"parameter drift")
    dst=out/"portability";dst.mkdir(exist_ok=True)
    path=dst/(mode+".safetensors")
    save_file({"logits":logits.cpu().contiguous(),**grads},path)
    result={"mode":mode,"hardware":env,"versions":versions,"base":c.BASE_HASH,"weight_sha256":c.WEIGHT,"diagnostic_adapter":init,"record_id":rid,"input_ids":ids.tolist(),"attention_mask":mask.tolist(),"labels":labels.tolist(),"loss":float(loss.detach()),"wall_seconds":wall,"cpu_seconds":cpu,"rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"patched_frozen_linear_count":len(patched),"gradient_tensors":len(grads),"optimizer_updates":0,"model_generations":0,"tensor_file":{"bytes":path.stat().st_size,"sha256":c.sha(path)},"source_sha256":c.sha(pathlib.Path(__file__))}
    (dst/(mode+".json")).write_text(json.dumps(result,indent=2)+"\n")
    print("PORTABILITY_MODE_COMPLETE",json.dumps({k:v for k,v in result.items() if k not in ("input_ids","attention_mask","labels")}),flush=True)

def audit(out):
    import torch
    from safetensors.torch import load_file
    dst=out/"portability";dst.mkdir(exist_ok=True)
    reports={};tensors={};statuses={}
    for m in MODES:
        status=dst/(m+".exit")
        statuses[m]=int(status.read_text()) if status.is_file() else None
        p=dst/(m+".json")
        if not p.is_file():continue
        r=json.loads(p.read_text());f=dst/(m+".safetensors")
        require(statuses[m]==0 and r["mode"]==m and f.is_file() and f.stat().st_size==r["tensor_file"]["bytes"] and c.sha(f)==r["tensor_file"]["sha256"],"mode receipt")
        ts=load_file(f);require(len(ts)==97 and "logits" in ts,"tensor payload")
        require(all(bool(torch.isfinite(v).all()) for v in ts.values()),"finite payload")
        reports[m]=r;tensors[m]=ts
    pairs=[]
    for a,b in (("full_bf16","masked_bf16"),("masked_bf16","widened_bf16")):
        if a not in reports or b not in reports:continue
        x,y=reports[a],reports[b]
        require(all(x[k]==y[k] for k in ("base","weight_sha256","diagnostic_adapter","record_id","input_ids","attention_mask","labels","versions")),"paired identity")
        u,v=tensors[a],tensors[b];require(set(u)==set(v),"paired tensor set")
        per={}
        for n in sorted(u):
            require(u[n].shape==v[n].shape and u[n].dtype==v[n].dtype,"tensor geometry")
            z,w=u[n].double(),v[n].double();d=z-w;den=float(torch.sum(z*z));num=float(torch.sum(d*d))
            per[n]={"reference_norm2":den,"error_norm2":num,"relative_l2":math.sqrt(num/max(den,1e-30)),"different_elements":int(torch.count_nonzero(d)),"elements":d.numel(),"bitwise_equal":torch.equal(u[n],v[n])}
        g=[r for n,r in per.items() if n.startswith("grad/")]
        rel=math.sqrt(sum(r["error_norm2"] for r in g)/max(sum(r["reference_norm2"] for r in g),1e-30))
        pairs.append({"reference":a,"candidate":b,"gradient_relative_l2":rel,"exact_gradient_tensors":sum(r["bitwise_equal"] for r in g),"logits":per["logits"],"loss_abs_difference":abs(x["loss"]-y["loss"]),"wall_ratio":x["wall_seconds"]/y["wall_seconds"],"per_tensor":per})
    summary={"schema":"public-cpu-portability-native-v1","scope":"One real original training record, same fixed nonzero diagnostic adapter, no optimizer step; separate numerical modes; not original paired replication","statuses":statuses,"completed_modes":list(reports),"comparisons":pairs,"optimizer_updates":0,"model_generations":0,"limitations":["Single record and diagnostic adapter state, not full batched optimization.","Different execution modes may produce numerically different results; no automatic equivalence or trajectory acceptance.","Separate processes in fixed order, timing descriptive.","Widened mode retains BF16 parameters and boundary values; FP32 intermediate copies may increase memory."]}
    (dst/"summary.json").write_text(json.dumps(summary,indent=2)+"\n")
    print("PORTABILITY_COMPLETE",json.dumps({**summary,"comparisons":[{k:v for k,v in r.items() if k!="per_tensor"} for r in pairs]}),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("action",choices=["hardware","run","audit"]);p.add_argument("out",nargs="?",type=pathlib.Path);p.add_argument("mode",nargs="?",choices=MODES);a=p.parse_args()
    if a.action=="hardware":print("PORTABILITY_HARDWARE",json.dumps(hardware()),flush=True)
    elif a.action=="run":require(a.out is not None and a.mode is not None,"arguments");run(a.out,a.mode)
    else:require(a.out is not None,"arguments");audit(a.out)
