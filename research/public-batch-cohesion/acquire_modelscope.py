"""Acquire the original Qwen release from its independent official ModelScope repository.
No Hugging Face requests, no credentials, no alternate retry endpoints. Every
execution-relevant byte must match the previous experiment's pinned manifest."""
import argparse
import hashlib
import json
import pathlib
import shutil
import tempfile
import urllib.error
import urllib.parse
import urllib.request

from acquire_verified import load_manifest, verify_payload, digest, require, MODEL, REV

ROOT = pathlib.Path(__file__).resolve().parent
ENDPOINT = "https://modelscope.cn/api/v1/models/Qwen/Qwen2.5-0.5B-Instruct/repo"
SOURCE_REV = "master"
DOCS = {"LICENSE", "README.md"}
ALLOWED = ("modelscope.cn", "modelscope.ai", "aliyuncs.com", "alibabacloud.com", "alicdn.com", "alibaba.com")
def allowed(url):
    p = urllib.parse.urlsplit(url)
    host = p.hostname or ""
    return p.scheme == "https" and p.username is None and p.password is None and p.port in (None,443) and any(host == d or host.endswith("." + d) for d in ALLOWED)

class OfficialRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        require(allowed(newurl), "unexpected redirect destination")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def request(url):
    require(allowed(url), "unexpected request destination")
    opener = urllib.request.build_opener(OfficialRedirect())
    req = urllib.request.Request(url, headers={"User-Agent":"Iwxa public model verification/0.48", "Accept-Encoding":"identity"})
    try:
        return opener.open(req, timeout=90)
    except urllib.error.HTTPError as e:
        raise RuntimeError("Official ModelScope HTTP status " + str(e.code) + "; stopped without retry") from None
    except urllib.error.URLError:
        raise RuntimeError("Official ModelScope transport failed; stopped without retry") from None

def fetch(url, path, limit):
    h = hashlib.sha256()
    count = 0
    with request(url) as r, path.open("xb") as f:
        require(r.status == 200 and allowed(r.geturl()), "unexpected response")
        host = urllib.parse.urlsplit(r.geturl()).hostname
        while True:
            b = r.read(4*1024*1024)
            if not b: break
            count += len(b)
            require(count <= limit, "file exceeds pinned size limit: " + path.name)
            h.update(b); f.write(b)
    return {"bytes":count, "sha256":h.hexdigest()}, host

def preflight():
    ref = load_manifest()
    with request(ENDPOINT + "/files?" + urllib.parse.urlencode({"Revision":SOURCE_REV,"Recursive":"True"})) as r:
        require(r.status==200 and allowed(r.geturl()),"listing response")
        payload = r.read(2*1024*1024+1)
        require(len(payload)<=2*1024*1024,"listing too large")
    obj = json.loads(payload)
    require(obj.get("Code")==200 and isinstance(obj.get("Data",{}).get("Files"),list),"listing schema")
    by = {f.get("Path") or f.get("Name"):f for f in obj["Data"]["Files"]}
    records = {}
    for name, expected in ref["files"].items():
        item = by.get(name)
        records[name] = {"listed":item is not None,"bytes":item.get("Size") if item else None,"sha256":item.get("Sha256") if item else None,"revision":item.get("Revision") if item else None}
    print("MODELSCOPE_LISTING", json.dumps(records,ensure_ascii=False),flush=True)
    for name, expected in ref["files"].items():
        item = records[name]
        require(item["listed"],"missing official file: "+name)
        if name not in DOCS:
            require(int(item["bytes"])==expected["bytes"],"listed runtime size mismatch: "+name)
            if item["sha256"]:
                require(item["sha256"].lower()==expected["sha256"],"listed runtime SHA-256 mismatch: "+name)
    return ref, records

def acquire(out):
    ref, listing = preflight()
    require(not (out/"snapshot").exists(),"snapshot already exists")
    out.mkdir(parents=True,exist_ok=True)
    stage=pathlib.Path(tempfile.mkdtemp(prefix="ms-stage-",dir=out))
    try:
        actual={}
        hosts={}
        # Weight file last: fail early on smaller execution-relevant files.
        order=sorted(ref["files"],key=lambda n:(n=="model.safetensors",n in DOCS,n))
        for name in order:
            expected=ref["files"][name]
            url=ENDPOINT+"?"+urllib.parse.urlencode({"Revision":SOURCE_REV,"FilePath":name})
            item,host=fetch(url,stage/name,131072 if name in DOCS else expected["bytes"])
            actual[name]=item;hosts[name]=host
            if name not in DOCS:
                require(item==expected,"runtime file mismatch: "+name)
            print("MODELSCOPE_FILE",name,json.dumps({"actual":item,"reference_match":item==expected,"host":host}),flush=True)
        require("Apache License" in (stage/"LICENSE").read_text(encoding="utf-8"),"license text")
        verify_payload(stage,actual)
        require(all(actual[n]==ref["files"][n] for n in actual if n not in DOCS),"runtime identity")
        # 'revision' is the pinned reference identity, not a claim about the ModelScope git revision.
        manifest={**ref,"files":actual}
        provenance={"source":"https://modelscope.cn/models/"+MODEL,"source_revision":SOURCE_REV,"reference_hf_revision":REV,"reference_manifest_sha256":digest(ROOT/"checkpoint-manifest.json"),"listing":listing,"download_hosts":hosts,"verified_runtime_files":sorted(set(actual)-DOCS),"documentary_differences":sorted(n for n in DOCS if actual[n]!=ref["files"][n]),"actual_manifest":manifest,"reference_matches":sum(actual[n]==ref["files"][n] for n in actual)}
        (out/"modelscope-provenance.json").write_text(json.dumps(provenance,indent=2)+"\n",encoding="utf-8")
        stage.rename(out/"snapshot")
        (out/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
        print("MODELSCOPE_CHECKPOINT_VERIFIED",json.dumps(provenance,ensure_ascii=False),flush=True)
    finally:
        if stage.exists(): shutil.rmtree(stage)

def check():
    ref=load_manifest()
    require(len(set(ref["files"])-DOCS)==7,"runtime set")
    for url,expect in [("https://modelscope.cn/a",True),("https://cdn-lfs.modelscope.cn/a",True),("https://x.oss-cn-beijing.aliyuncs.com/a",True),("https://huggingface.co/a",False),("http://modelscope.cn/a",False),("https://modelscope.cn.evil.com/a",False),("https://user@modelscope.cn/a",False)]:
        require(allowed(url)==expect,"redirect gate")
    print("MODELSCOPE_POLICY_CHECK 8",flush=True)

if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("mode",choices=["check","acquire"])
    ap.add_argument("out",nargs="?",type=pathlib.Path)
    a=ap.parse_args()
    if a.mode=="check": check()
    else: require(a.out is not None,"output directory");acquire(a.out)
