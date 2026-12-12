"""Bounded native qualification of selective vocabulary projection on real Qwen.
Diagnostic only: two matched backward comparisons, one reference AdamW update.
No training replication or claim of model-quality preservation.
"""
import argparse
import json
import math
import os
import pathlib
import platform
import resource
import sys
import time
ROOT=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/"public-batch-cohesion"))
import cohesion as c

def require(x,m):
    if not x: raise RuntimeError(m)

def hardware():
    info=pathlib.Path("/proc/cpuinfo").read_text().split("\n\n")[0]
    flags=next((l.split(":",1)[1].split() for l in info.splitlines() if l.startswith("flags")),[])
    cpu=next((l.split(":",1)[1].strip() for l in info.splitlines() if l.startswith("model name")),"unknown")
    cg={}
    for f in ("cpu.max","memory.max"):
        p=pathlib.Path("/sys/fs/cgroup")/f
        cg[f]=p.read_text().strip() if p.exists() else None
    env={"cpu":cpu,"flags":{k:k in flags for k in ("avx512f","avx512_bf16","amx_bf16","amx_tile","avx2")},"visible_cpus":os.cpu_count(),"cgroup":cg,"python":platform.python_version()}
    print("MASKED_HEAD_HARDWARE",json.dumps(env),flush=True)
    require("avx512_bf16" in flags or "amx_bf16" in flags,"native BF16 instruction gate failed; no acquisition or training")
    return env

def selected_forward(model,ids,mask,labels):
    import torch
    import torch.nn.functional as F
    base=model.get_base_model()
    require(type(base).__name__=="Qwen2ForCausalLM","base class")
    require(not base.lm_head.weight.requires_grad,"frozen lm_head")
    require(not bool((labels[:,0]!=-100).any()),"first label")
    shifted=F.pad(labels,(0,1),value=-100)[...,1:].contiguous()
    keep=shifted!=-100
    require(int(keep.sum())==10 and bool(((labels==-100)|(mask==1)).all()) and bool((~keep|(mask==1)).all()),"supervision geometry")
    # Ordinary injected LoRA modules remain active inside the unchanged decoder.
    hidden=base.model(input_ids=ids,attention_mask=mask,use_cache=False,return_dict=True).last_hidden_state
    require(tuple(hidden.shape)==(5,112,896),"hidden shape")
    logits=base.lm_head(hidden[keep])
    return F.cross_entropy(logits.float(),shifted[keep]),logits

def main(out):
    env=hardware()
    import torch,transformers,peft,tokenizers,accelerate
    import torch.nn.functional as F
    from transformers import AutoModelForCausalLM,AutoTokenizer
    from peft import LoraConfig,TaskType,get_peft_model
    versions={"torch":torch.__version__,"transformers":transformers.__version__,"peft":peft.__version__,"tokenizers":tokenizers.__version__,"accelerate":accelerate.__version__}
    require(versions=={"torch":"2.10.0+cpu","transformers":"4.57.3","peft":"0.18.0","tokenizers":"0.22.2","accelerate":"1.12.0"},"library drift")
    torch.set_num_threads(min(4,os.cpu_count() or 1))
    torch.set_num_interop_threads(1)
    torch.manual_seed(c.SEED)
    p,records,lengths,_=c.load_plan()
    snap=out/"snapshot";manifest=json.loads((out/"manifest.json").read_text())
    require(manifest["model"]==c.MODEL and manifest["revision"]==c.REV and manifest["files"]["model.safetensors"]["sha256"]==c.WEIGHT,"manifest identity")
    for n in c.FILES:
        f=snap/n;meta=manifest["files"][n]
        require(f.is_file() and not f.is_symlink() and f.stat().st_size==meta["bytes"] and c.sha(f)==meta["sha256"],"snapshot drift "+n)
    tok=AutoTokenizer.from_pretrained(snap,local_files_only=True,trust_remote_code=False)
    encoded={}
    for k,r in records.items():
        pre=tok.apply_chat_template([{"role":"user","content":r["prompt"]}],tokenize=True,add_generation_prompt=True)
        full=tok.apply_chat_template([{"role":"user","content":r["prompt"]},{"role":"assistant","content":r["expected"]}],tokenize=True,add_generation_prompt=False)
        require(full[:len(pre)]==pre and tok.eos_token_id in full[len(pre):],"assistant boundary")
        tail=full[len(pre):];target=tail[:tail.index(tok.eos_token_id)+1];seq=pre+target
        require(len(seq)==lengths[k]["full"] and len(target)==2 and tok.decode(target,skip_special_tokens=True).strip()==r["expected"],"token length/content drift")
        encoded[k]=(seq,[-100]*len(pre)+target)
    print("MASKED_HEAD_NATIVE_LENGTHS",len(encoded),flush=True)
    base=AutoModelForCausalLM.from_pretrained(snap,local_files_only=True,trust_remote_code=False,use_safetensors=True,dtype=torch.bfloat16)
    require(sum(x.numel() for x in base.parameters())==494032768 and base.config.hidden_size==896 and base.config.vocab_size==151936,"original shape")
    base.requires_grad_(False)
    torch.manual_seed(c.SEED)
    model=get_peft_model(base,LoraConfig(task_type=TaskType.CAUSAL_LM,r=8,lora_alpha=16,lora_dropout=0.0,bias="none",target_modules=["q_proj","v_proj"]))
    model.train();model.config.use_cache=False
    trainable=[(n,v) for n,v in model.named_parameters() if v.requires_grad]
    require(len(trainable)==96 and sum(v.numel() for _,v in trainable)==540672 and all(v.dtype==torch.float32 for _,v in trainable),"trainable set")
    require(c.param_hash(model,False)==c.BASE_HASH,"base hash")
    init=c.param_hash(model,True)
    print("MASKED_HEAD_MODEL_READY",json.dumps({"base":c.BASE_HASH,"initial_adapter":init,"versions":versions,"threads":torch.get_num_threads()}),flush=True)
    opt=torch.optim.AdamW([v for _,v in trainable],lr=0.001,weight_decay=0)
    results=[]
    def run_one(mode,ids,mask,labels):
        opt.zero_grad(set_to_none=True)
        t,u=time.perf_counter(),time.process_time()
        if mode=="full":
            z=model(input_ids=ids,attention_mask=mask,labels=labels,use_cache=False)
            loss=z.loss
            keep=F.pad(labels,(0,1),value=-100)[...,1:]!=-100
            logits=z.logits[keep].detach().clone()
        else:
            loss,z=selected_forward(model,ids,mask,labels)
            logits=z.detach().clone()
        require(bool(torch.isfinite(loss)),"nonfinite loss")
        loss.backward()
        grads={n:v.grad.detach().clone() for n,v in trainable if v.grad is not None}
        require(len(grads)==96 and all(bool(torch.isfinite(g).all()) for g in grads.values()),"invalid gradients")
        metrics={"loss":float(loss.detach()),"wall_seconds":time.perf_counter()-t,"cpu_seconds":time.process_time()-u,"gradient_tensors":len(grads),"selected_logit_elements":logits.numel()}
        print("MASKED_HEAD_PATH",mode,json.dumps(metrics),flush=True)
        return metrics,logits,grads
    for i,arm in enumerate(("grouped","dispersed")):
        b=p["arms"][arm][0];seq=[encoded[k] for k in b["ids"]]
        ids=torch.tensor([x+[tok.pad_token_id]*(112-len(x)) for x,_ in seq],dtype=torch.long)
        mask=torch.tensor([[1]*len(x)+[0]*(112-len(x)) for x,_ in seq],dtype=torch.long)
        labels=torch.tensor([y+[-100]*(112-len(y)) for _,y in seq],dtype=torch.long)
        require(int(mask.sum())==b["effective_tokens"],"actual batch")
        state=c.param_hash(model,True)
        order=("full","selected") if i==0 else ("selected","full")
        a={m:run_one(m,ids,mask,labels) for m in order}
        f,fl,fg=a["full"];s,sl,sg=a["selected"]
        require(state==c.param_hash(model,True),"parameter drift during comparison")
        den=sum(float(torch.sum(g.double()**2)) for g in fg.values())
        err=sum(float(torch.sum((g.double()-sg[n].double())**2)) for n,g in fg.items())
        rel=math.sqrt(err/max(den,1e-30))
        equal=sum(torch.equal(g,sg[n]) for n,g in fg.items())
        diff=abs(f["loss"]-s["loss"])
        logits_equal=torch.equal(fl,sl)
        qual="BITWISE_GRAD_PASS" if equal==96 and logits_equal and diff<=1e-5 else "TOLERANCE_ONLY" if rel<=1e-5 and diff<=1e-5 else "DIFFERENCE_EXCEEDS_TOLERANCE"
        result={"case":arm,"batch":b,"state_adapter_sha256":state,"order":list(order),"full":f,"selected":s,"loss_abs_difference":diff,"relative_gradient_error":rel,"bitwise_gradient_tensors":equal,"bitwise_selected_logits":logits_equal,"qualification":qual}
        results.append(result)
        print("MASKED_HEAD_COMPARISON",json.dumps(result),flush=True)
        if i==0:
            # One original reference update puts the second comparison at nonzero B.
            opt.zero_grad(set_to_none=True)
            for n,v in trainable:v.grad=fg[n].clone()
            norm=float(torch.nn.utils.clip_grad_norm_([v for _,v in trainable],1.0))
            require(math.isfinite(norm),"gradient norm")
            opt.step();require(c.param_hash(model,True)!=init,"diagnostic update")
            print("MASKED_HEAD_REFERENCE_UPDATE",json.dumps({"count":1,"raw_grad_norm":norm}),flush=True)
        del a,fg,sg,fl,sl
    require(c.param_hash(model,False)==c.BASE_HASH,"frozen base changed")
    report={"schema":"public-masked-head-native-qualification-v1","scope":"Two comparisons at initial and one-updated adapter, diagnostic only; no replication or evaluation generations","hardware":env,"versions":versions,"source_sha256":c.sha(pathlib.Path(__file__)),"reference_training_sha256":c.sha(c.ROOT/"cohesion.py"),"initial_adapter":init,"final_adapter":c.param_hash(model,True),"base_sha256":c.BASE_HASH,"comparisons":results,"diagnostic_optimizer_updates":1,"model_generations":0,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"strict_pass":all(r["qualification"]=="BITWISE_GRAD_PASS" for r in results)}
    (out/"masked-head-native.json").write_text(json.dumps(report,indent=2)+"\n")
    print("MASKED_HEAD_COMPLETE",json.dumps(report),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("mode",choices=["hardware","run"]);p.add_argument("out",nargs="?",type=pathlib.Path);a=p.parse_args()
    if a.mode=="hardware":hardware()
    else:require(a.out is not None,"output directory");main(a.out)
