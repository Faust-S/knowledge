"""Store only the original CMS-encrypted archive as bounded transport chunks.
No private repository write, private checkout, plaintext or owner key.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import urllib.request

def need(ok):
    if not ok:
        raise ValueError("EXACT_CIPHERTEXT_TRANSPORT_REFUSED")

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def main():
    token=os.environ.pop("TRANSPORT_TOKEN")
    repo=os.environ["GITHUB_REPOSITORY"]
    head=os.environ["GITHUB_SHA"]
    ref=os.environ["GITHUB_REF"]
    need(repo=="Faust-S/knowledge" and re.fullmatch("[a-f0-9]{40}",head)
         and re.fullmatch(r"refs/heads/ci/once/k036-protected-security-archive/[a-f0-9]{40}",ref))
    root=Path(os.environ["RUNNER_TEMP"])/"encrypted-input"
    f=root/"k036-agent0613.cms"
    need(list(root.iterdir())==[f] and f.is_file() and not f.is_symlink())
    raw=f.read_bytes()
    need(1655637<len(raw)<1655637+8192)
    # OpenSSL validates the standard CMS structure; no decryption key is present.
    check=subprocess.run(["openssl","cms","-cmsout","-inform","DER","-in",str(f),"-noout"],
                         stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    need(check.returncode==0)
    def api(path,value):
        request=urllib.request.Request("https://api.github.com/repos/Faust-S/knowledge"+path,
            data=json.dumps(value).encode(),method="POST",
            headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json",
                     "Content-Type":"application/json","X-GitHub-Api-Version":"2022-11-28"})
        with urllib.request.urlopen(request,timeout=60) as response:
            return json.load(response)
    manifest={"schema":"IWXA_CMS_CIPHERTEXT_TRANSPORT/1","request":head,
        "archiveSha256":"fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e","archiveBytes":1655637,
        "recipientSha256":"8813ffab923514d805de2d5b0814cca9d83892c6405bc30d96d06a3cbce3146a","cmsSha256":digest(raw),"cmsBytes":len(raw),
        "format":"OpenSSL CMS DER AES-256-GCM","parts":[]}
    entries=[]
    for index,offset in enumerate(range(0,len(raw),131072)):
        part=raw[offset:offset+131072]
        name=f"ciphertext/part-{index:04d}.cms"
        result=api("/git/blobs",{"content":base64.b64encode(part).decode(),"encoding":"base64"})
        sha=result["sha"]
        need(sha==hashlib.sha1(b"blob "+str(len(part)).encode()+bytes([0])+part).hexdigest())
        entries.append({"path":name,"mode":"100644","type":"blob","sha":sha})
        manifest["parts"].append({"path":name,"bytes":len(part),"sha256":digest(part),"blob":sha})
    data=json.dumps(manifest,indent=2)+"\n"
    entries.append({"path":"transport.json","mode":"100644","type":"blob","content":data})
    tree=api("/git/trees",{"tree":entries})["sha"]
    commit=api("/git/commits",{"message":"Temporary CMS-only exact K036 transport [skip ci]",
                              "tree":tree,"parents":[head]})["sha"]
    branch="refs/heads/transport/agent0613-k036/"+head
    result=api("/git/refs",{"ref":branch,"sha":commit})
    need(result["ref"]==branch and result["object"]["sha"]==commit)
    print("EXACT_CMS_TRANSPORT_REF="+branch)
    print("EXACT_CMS_TRANSPORT_COMMIT="+commit)
    print("EXACT_CMS_SHA256="+manifest["cmsSha256"])
    print("EXACT_CMS_PARTS="+str(len(manifest["parts"])))
    print("PRIVATE_REPOSITORY_WRITE=false")
    print("PROTECTED_WRITE_ACTIVATION=false")

if __name__=="__main__":
    try:
        main()
    except Exception:
        print("EXACT_CMS_TRANSPORT=FAIL")
        raise SystemExit(1)
