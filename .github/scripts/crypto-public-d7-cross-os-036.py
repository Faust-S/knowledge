#!/usr/bin/env python3
"""Public synthetic qualification only. No private repositories, keys or products."""
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

request=json.loads(Path(".github/ci-requests/crypto-public-d7-cross-os-036.json").read_text(encoding="utf-8"))
expected=json.loads('{"workflow_id":"crypto-public-d7-cross-os-036","source_sha":"5b50bd36870de1f2469fa919f63a2d3ad02981b8","source_tree":"7eaf9b5dc13b34c37e9a7db4bfa123ed4c2ba831","public_candidate":"93b8b6700df822ccf4dcf943c6259cca5775942f","public_candidate_tree":"d2e89f2d3bdcd03d0a6e8e686b0442e42fbf2a88","pins":{"packages/t3-core/scripts/probe-k036-d7-final-release-cross-os.mjs":"35e515ceb6a7662eaf9cb6b7031609cdb66a96d7","packages/t3-core/tests/support/public-age-release-fixture.mjs":"0d9c261832a2cc4aceb0719b210c23add0b8afcb","packages/t3-core/tests/t3-d7-hybrid-native-interop.test.mjs":"2489e0b369e0cd01c24de143b9cd3a12313f74e5","packages/t3-core/scripts/probe-public-windows-d7-dpapi-k036.mjs":"ec47fca53c665ed33f6db0048ca7c9090720582b"},"purpose":"Identical public D7 native test assertions on Windows x64, Linux x64 and macOS ARM64, real public K036/age witness, Windows system DPAPI. No private code or data."}')
expected["prepared_sha"]=os.environ["BEFORE"]
assert request==expected
assert os.environ["BRANCH"]=="ci/once/crypto-public-d7-cross-os-036/"+request["prepared_sha"]
assert git("rev-list","--parents","-n","1","HEAD").split()[1:]==[request["prepared_sha"]]
assert git("diff","--name-status",request["prepared_sha"],"HEAD")=="A\t.github/ci-requests/crypto-public-d7-cross-os-036.json"
assert git("rev-parse",request["source_sha"]+"^{tree}")==request["source_tree"]
assert git("rev-parse",request["public_candidate"]+"^{tree}")==request["public_candidate_tree"]
assert git("rev-parse","HEAD:packages/t3-core/src")==git("rev-parse",request["public_candidate"]+":packages/t3-core/src")
assert git("rev-parse","HEAD:packages/t3-core/qualified-runtime")==git("rev-parse",request["public_candidate"]+":packages/t3-core/qualified-runtime")
assert git("rev-parse","HEAD:packages/t3-core/qualified-runtime-source")==git("rev-parse",request["public_candidate"]+":packages/t3-core/qualified-runtime-source")
assert set(git("diff","--name-only",request["public_candidate"],request["source_sha"]).splitlines())==set(request["pins"])
for name,pin in request["pins"].items():
    assert git("hash-object","--no-filters",name)==pin,name
assert git("hash-object","--no-filters","packages/t3-core/src/t3/access/core.mjs")=="02c43828926ba1c02ed48cba5c4d4fe47c26cc0b"
assert git("hash-object","--no-filters","packages/t3-core/qualified-runtime/iwxa-kernel-k036-security-20261204-qualified.1.zip")=="a0b5068344c4ac56da4f72ae374ad206af999a0c"
print("EXACT_CROSS_OS_PUBLIC_SOURCE=PASS",flush=True)
root=Path("packages/t3-core").resolve()
node=json.loads(subprocess.check_output(["node","-p","JSON.stringify({platform:process.platform,arch:process.arch,version:process.version})"],text=True))
platform=node["platform"]+":"+node["arch"]
assert platform==os.environ["EXPECTED_PLATFORM"] and int(node["version"][1:].split(".")[0])>=22,node
releases={
    "linux:x64":("age-v1.4.0-linux-amd64.tar.gz","63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd"),
    "win32:x64":("age-v1.4.0-windows-amd64.zip","127128b0b996b289f83515cf623665c720260cbfbb3546fbf5954e5f50b7b45f"),
    "darwin:arm64":("age-v1.4.0-darwin-arm64.tar.gz","4df1e454ac5385da12332df159e74c1c834cd59aac80dc084d0dcac3a9ce4876"),
}
name,pin=releases[platform]
def sha(b): return hashlib.sha256(b).hexdigest()
def fetch(url,path):
    subprocess.run(["curl","--proto","=https","--tlsv1.2","--fail","--silent","--show-error","--location","--max-time","90",url,"-o",str(path)],check=True,timeout=110)
def run(args,env,timeout=240):
    p=subprocess.run(["node",*args],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding="utf-8",errors="replace",timeout=timeout)
    print(p.stdout,flush=True)
    return p
def tap(label,args,expected,env):
    p=run(["--test","--test-reporter=tap",*args],env)
    counts={k:int(v) for k,v in re.findall(r"^# (tests|pass|fail|skipped|cancelled|todo) (\d+)\s*$",p.stdout,re.M)}
    ok=p.returncode==0 and counts=={"tests":expected,"pass":expected,"fail":0,"skipped":0,"cancelled":0,"todo":0}
    print("PUBLIC_CROSS_OS_TAP "+json.dumps({"suite":label,"platform":platform,"counts":counts,"pass":ok}),flush=True)
    return {"counts":counts,"pass":ok}
fixture=root/"node_modules"/"fake-indexeddb"
assert not fixture.exists()
with tempfile.TemporaryDirectory(prefix="iwxa-public-d7-os-",dir=os.environ["RUNNER_TEMP"]) as tmp:
    temp=Path(tmp)
    archive=temp/name
    fetch("https://github.com/FiloSottile/age/releases/download/v1.4.0/"+name,archive)
    assert sha(archive.read_bytes())==pin,"OFFICIAL_RELEASE_ARCHIVE_PIN"
    age_dir=temp/"age-bin";age_dir.mkdir()
    names=["age.exe","age-keygen.exe"] if platform.startswith("win32:") else ["age","age-keygen"]
    hashes={}
    if name.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            for n in names:
                rows=[x for x in z.infolist() if PurePosixPath(x.filename).name==n and not x.is_dir()]
                assert len(rows)==1 and rows[0].file_size<=40*1024*1024
                data=z.read(rows[0]);(age_dir/n).write_bytes(data);hashes[n]=sha(data)
    else:
        with tarfile.open(archive,"r:gz") as t:
            for n in names:
                rows=[x for x in t.getmembers() if PurePosixPath(x.name).name==n and x.isfile()]
                assert len(rows)==1 and rows[0].size<=40*1024*1024
                data=t.extractfile(rows[0]).read();(age_dir/n).write_bytes(data);(age_dir/n).chmod(0o700);hashes[n]=sha(data)
    print("PUBLIC_CROSS_OS_OFFICIAL_RELEASE "+json.dumps({"platform":platform,"archiveSha256":pin,"members":hashes}),flush=True)
    tar=temp/"fake-indexeddb-6.2.5.tgz"
    fetch("https://registry.npmjs.org/fake-indexeddb/-/fake-indexeddb-6.2.5.tgz",tar)
    lock=json.loads((root/"qualified-runtime-source/k036-security-20261204/package-lock.json").read_text(encoding="utf-8"))["packages"]["node_modules/fake-indexeddb"]
    assert lock["version"]=="6.2.5" and "sha512-"+base64.b64encode(hashlib.sha512(tar.read_bytes()).digest()).decode()==lock["integrity"]
    fixture.mkdir(parents=True)
    try:
        with tarfile.open(tar,"r:gz") as t:
            for m in t.getmembers():
                parts=PurePosixPath(m.name).parts
                assert parts and parts[0]=="package" and all(x not in ("..",".") for x in parts) and "\\" not in m.name
                if not m.isfile():
                    assert m.isdir()
                    continue
                assert len(parts)>1
                out=fixture.joinpath(*parts[1:]);out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(t.extractfile(m).read())
        env=dict(os.environ)
        for key in ["IWXA_D7_OBSERVE_UNCORRECTED_RELEASE"]:
            env.pop(key,None)
        env.update({"IWXA_D7_AGE":str(age_dir/names[0]),"IWXA_D7_KEYGEN":str(age_dir/names[1]),"IWXA_D7_AGE_ARCHIVE":str(archive),"IWXA_D7_NATIVE_TEST":"1"})
        win=platform.startswith("win32:")
        probe="scripts/probe-public-windows-d7-dpapi-k036.mjs" if win else "scripts/probe-k036-d7-final-release-cross-os.mjs"
        observation=temp/"witness.json"
        proc=run([probe,str(observation)],env)
        w=json.loads(observation.read_text(encoding="utf-8")) if observation.exists() else {}
        final=w.get("observations",{}).get("finalRelease",{})
        witness_ok=(proc.returncode==0 and w.get("status")==("PASS_SCOPED_PUBLIC_WINDOWS_D7_DPAPI_K036" if win else "PASS_SCOPED_REAL_AGE_PUBLIC_D7_ORIGINAL_KERNEL_FINAL_RELEASE")
                    and len(w.get("checks",[]))==(41 if win else 36) and w.get("actualAge") is True and w.get("actualPrivateOwner") is False and w.get("actualDPAPI") is win
                    and final.get("returnedCiphertext") is False and final.get("ownedCiphertextBufferCleared") is True and final.get("providerCalls")==1 and final.get("additionalHumanReviews")==0)
        d7=tap("D7_WITH_REAL_AGE",["tests/t3-d7-signed-native-host.test.mjs","tests/t3-d7-hybrid-native-interop.test.mjs","tests/t3-d7-protection-binding.test.mjs","tests/t3-d7-protected-exchange.test.mjs","tests/t3-d7-explicit-profile.test.mjs"],93,env)
        isolated=tap("ISOLATED_TRANSPORT",["tests/t3-d1-origin-isolated-kernel.test.mjs","tests/t3-d1-origin-isolated-bootstrap.test.mjs"],18,env)
        result={"platform":node,"archiveSha256":pin,"memberSha256":hashes,"witness":{"pass":witness_ok,"checks":len(w.get("checks",[])),"status":w.get("status"),"actualAge":w.get("actualAge"),"actualDPAPI":w.get("actualDPAPI"),"finalRelease":final},"d7":d7,"transport":isolated,"actualPrivateOwner":False,"actualHumanReview":False,"installedProduct":False}
        print("PUBLIC_CROSS_OS_QUALIFICATION "+json.dumps(result),flush=True)
        assert witness_ok and d7["pass"] and isolated["pass"],"CROSS_OS_QUALIFICATION_FAILED"
    finally:
        shutil.rmtree(fixture)
