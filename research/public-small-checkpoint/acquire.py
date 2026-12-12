"""Public checkpoint acquisition and CPU smoke test; no nonpublic inputs."""
import hashlib, json, os, pathlib, sys, time
MODEL = "Qwen/Qwen2.5-0.5B-Instruct"
REV = "c89bee90d9f811437d9735454613c35b4a3c4dc8"
WEIGHT = "fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe"
FILES = ("LICENSE","README.md","config.json","generation_config.json","merges.txt","model.safetensors","tokenizer.json","tokenizer_config.json","vocab.json")
def sha(p):
    with p.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()
def require(ok, msg):
    if not ok: raise RuntimeError(msg)
def acquire(out):
    from huggingface_hub import HfApi, snapshot_download
    info = HfApi().model_info(MODEL,revision=REV,files_metadata=True,token=False)
    require(info.sha==REV and info.card_data.license=="apache-2.0","revision or license")
    model = out/"snapshot"
    snapshot_download(MODEL,revision=REV,local_dir=model,allow_patterns=list(FILES),token=False,max_workers=2)
    require("Apache License" in (model/"LICENSE").read_text(),"LICENSE")
    require((model/"model.safetensors").stat().st_size==988097824 and sha(model/"model.safetensors")==WEIGHT,"weights")
    manifest={"model":MODEL,"revision":REV,"license":"apache-2.0","files":{}}
    for name in FILES:
        p=model/name
        require(p.is_file() and not p.is_symlink(),"file:"+name)
        manifest["files"][name]={"bytes":p.stat().st_size,"sha256":sha(p)}
    (out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
    print("PUBLIC_SNAPSHOT_VERIFIED",json.dumps(manifest),flush=True)
def smoke(out):
    import torch, transformers, resource
    from transformers import AutoTokenizer, AutoModelForCausalLM
    modeldir=out/"snapshot"
    require(sha(modeldir/"model.safetensors")==WEIGHT,"weights drift")
    torch.set_num_threads(min(4,os.cpu_count() or 1))
    torch.manual_seed(0)
    t=time.perf_counter()
    tok=AutoTokenizer.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False)
    model=AutoModelForCausalLM.from_pretrained(modeldir,local_files_only=True,trust_remote_code=False,use_safetensors=True,dtype=torch.bfloat16)
    model.eval(); model.requires_grad_(False)
    load=time.perf_counter()-t
    prompts=[("Верни только число: 7 плюс 5.","12"),("Верни только слово: цвет ясного дневного неба.","голубой"),("Переведи на русский одним словом: apple","яблоко"),("Верни только число: сколько букв в слове кот?","3"),("Запиши только результат: 9 минус 4.","5"),("Верни только слово да или нет: 8 больше 10?","нет")]
    prompts += [
        ("Верни только код Д, Н или У. Д: утверждение о событии, Н: отрицание события, У: неизвестно. Сообщение: автобус прибыл.","д"),
        ("Верни только код Д, Н или У. Д: утверждение о событии, Н: отрицание события, У: неизвестно. Сообщение: автобус не прибыл.","н"),
        ("Верни только код Д, Н или У. Д: утверждение о событии, Н: отрицание события, У: неизвестно. Сообщение: неизвестно, прибыл ли автобус.","у"),
        ("Верни только код Д, Н или У. Д: утверждение о событии, Н: отрицание события, У: неизвестно. Сообщение: не исключено, что автобус прибыл.","у"),
        ("Верни только имя говорящего, который утверждает, что лампа горит. Анна говорит: лампа горит. Борис говорит: лампа не горит.","анна"),
        ("Верни только имя говорящего, который утверждает, что лампа горит. Анна говорит: лампа не горит. Борис говорит: лампа горит.","борис"),
    ]
    rows=[]
    with torch.inference_mode():
        for prompt,gold in prompts:
            ids=tok.apply_chat_template([{"role":"user","content":prompt}],tokenize=True,add_generation_prompt=True,return_tensors="pt",return_dict=True)
            start=time.perf_counter()
            y=model.generate(**ids,do_sample=False,max_new_tokens=32)
            generated=y[0,ids["input_ids"].shape[1]:]
            answer=tok.decode(generated,skip_special_tokens=True)
            row={"prompt":prompt,"expected":gold,"answer":answer,"exact":answer.strip().lower().rstrip(".")==gold,"input_tokens":ids["input_ids"].shape[1],"output_tokens":len(generated),"seconds":time.perf_counter()-start,"hit_limit":len(generated)==32}
            rows.append(row); print(json.dumps(row,ensure_ascii=False),flush=True)
    report={"model":MODEL,"revision":REV,"weight_sha256":WEIGHT,"torch":torch.__version__,"transformers":transformers.__version__,"device":"cpu","dtype":"bfloat16","parameters":sum(p.numel() for p in model.parameters()),"frozen":all(not p.requires_grad for p in model.parameters()),"load_seconds":load,"peak_rss_kib":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,"rows":rows,"exact":sum(r["exact"] for r in rows),"n":len(rows),"training":"NOT_RUN","scope":"public neutral smoke only","acquisition_manifest":json.loads((out/"manifest.json").read_text())}
    (out/"smoke.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print("PUBLIC_CPU_SMOKE",json.dumps(report,ensure_ascii=False),flush=True)
if __name__=="__main__":
    mode,path=sys.argv[1:]
    {"acquire":acquire,"smoke":smoke}[mode](pathlib.Path(path))
