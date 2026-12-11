"""Transfer public tokenizer snapshots and pinned CPU wheels, not model weights.
All inputs originate from the two previously measured public revisions.
No private data or private repository access.
"""
import argparse
import json
import platform
import subprocess
import sys
from pathlib import Path
import probe as p
import ruadapt_probe as r

EXPECTED={
  "qwen": {
    "README.md": {
      "bytes": 8168,
      "sha256": "8e3dd0c3b5b11897cc71092ccfe517bb7a9783479baa3665aad73c8d1a2041cd"
    },
    "LICENSE": {
      "bytes": 11343,
      "sha256": "832dd9e00a68dd83b3c3fb9f5588dad7dcf337a0db50f7d9483f310cd292e92e"
    },
    "config.json": {
      "bytes": 727,
      "sha256": "5beea1a4a34c62782bfb2f911c606741a3bab8f92d80a118fa053c28af12e8ba"
    },
    "merges.txt": {
      "bytes": 1671839,
      "sha256": "599bab54075088774b1733fde865d5bd747cbcc7a547c5bc12610e874e26f5e3"
    },
    "tokenizer.json": {
      "bytes": 11422654,
      "sha256": "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4"
    },
    "tokenizer_config.json": {
      "bytes": 9377,
      "sha256": "a62ff0a2472a0fa1b8eaabcb57c59b58afa42a22831dc141400b6e0cf2b65ce3"
    },
    "vocab.json": {
      "bytes": 2776833,
      "sha256": "ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910"
    }
  },
  "ruadapt": {
    "added_tokens.json": {
      "bytes": 1328,
      "sha256": "aa8ec9842b3d55f2f7190491c1d1a53dfe7d0b5e3eda9be6a9a94e3f3b65efd5"
    },
    "config.json": {
      "bytes": 728,
      "sha256": "c267fe60843877e986412f66034085d84015ed6e55adde21791ceae53d19b135"
    },
    "merges.txt": {
      "bytes": 2295144,
      "sha256": "df1394efd4208d98d5a0a1608b8fe3c27a7ef12c6e27a85eb0f5ea4523a8fe1c"
    },
    "special_tokens_map.json": {
      "bytes": 759,
      "sha256": "07dbf112f6e57a05221e8f8c372aa243c6c980593011d1f4de3b64303c5da355"
    },
    "tokenizer.json": {
      "bytes": 12380040,
      "sha256": "5408c0e76d30d5f9348593818dcaafdd45dbe64ba19fcd5fb92c2677c15f4cf1"
    },
    "tokenizer_config.json": {
      "bytes": 11749,
      "sha256": "c2b7b8fd458eaca1917ad6f03945a5176e3ddc8f954e5afef7a9377a03e98193"
    },
    "vocab.json": {
      "bytes": 3356683,
      "sha256": "b1eabb6042466f2db434c618c59f6d169ddfe915fed37ae554cbf0c72ae78d33"
    }
  }
}
CARD_SHA="7afe7e732bebfe251814f6805220e3731d2337f41a4c1f3c9ec6ad81bf5e28fa"
LOCK=[
  "certifi==2026.11.20",
  "charset-normalizer==3.5.3",
  "filelock==4.5.1",
  "fsspec==2026.9.0",
  "hf-xet==1.8.2",
  "huggingface-hub==0.36.0",
  "idna==3.22",
  "Jinja2==3.1.6",
  "MarkupSafe==3.0.4",
  "numpy==2.5.5",
  "packaging==26.4",
  "PyYAML==6.0.4",
  "regex==2026.12.10",
  "requests==2.34.2",
  "safetensors==0.8.0",
  "tokenizers==0.22.1",
  "tqdm==4.70.1",
  "transformers==4.57.3",
  "typing_extensions==4.16.0",
  "urllib3==2.8.0"
]
SOURCE_BLOBS={"probe.py":"a46bc2c5df8e7b5f7a380e735b4077d59ea670ea","ruadapt_probe.py":"fe3a009b63e5fe183c20c5094a35ca9090b2e8bd"}

def verify_sources():
    for name,sha in SOURCE_BLOBS.items():
        p.require(r.blob(Path(__file__).with_name(name).read_bytes())==sha,"SOURCE_DRIFT:"+name)
    r.verify_base()

def inventory(path):
    p.require(path.is_dir() and all(x.is_file() and not x.is_symlink() for x in path.iterdir()),"FLAT_FILE_SET_REQUIRED")
    return {x.name:{"bytes":x.stat().st_size,"sha256":p.sha(x.read_bytes())} for x in sorted(path.iterdir())}

def verify_snapshot(path,key):
    p.require(inventory(path)==EXPECTED[key],"SNAPSHOT_CHANGED:"+key)

def self_test():
    verify_sources()
    p.require(len(EXPECTED)==2 and all(p.REQUIRED<=set(x) for x in EXPECTED.values()),"EXPECTED_SET")
    p.require(all(set(x)<=p.REQUIRED|p.OPTIONAL for x in EXPECTED.values()),"ALLOWLIST")
    p.require(sum(v["bytes"] for x in EXPECTED.values() for v in x.values())<80*1024*1024,"CAP")
    p.require(len(LOCK)==len(set(LOCK)) and all(k+"=="+v in LOCK for k,v in p.PINS.items()),"LOCK_MISMATCH")
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        path=Path(d);(path/"x").write_bytes(b"abc")
        p.require(inventory(path)=={"x":{"bytes":3,"sha256":p.sha(b"abc")}},"HASH")
        (path/"y").symlink_to(path/"x")
        try: inventory(path)
        except ValueError: pass
        else: raise AssertionError("SYMLINK_ACCEPTED")
    return {"evidence":"PUBLIC_BUNDLE_SELF_TEST","checks":6,"private_data":"NOT_USED"}

def bundle(root):
    verify_sources()
    p.require(sys.version_info[:2]==(3,13) and platform.machine()=="x86_64" and sys.platform=="linux","TARGET_PYTHON_ABI_REQUIRED")
    root.mkdir();snaps=root/"snapshots";snaps.mkdir();wheels=root/"wheelhouse";wheels.mkdir()
    qrepo="Qwen/Qwen3-4B-Instruct-2507"
    qfiles,qproof=p.acquire(qrepo,p.MODELS[qrepo],snaps/"qwen")
    rfiles,rproof=r.acquire(snaps/"ruadapt")
    p.require(qfiles==EXPECTED["qwen"] and rfiles==EXPECTED["ruadapt"] and rproof["readme_sha256"]==CARD_SHA,"PRIOR_MEASUREMENT_HASH_MISMATCH")
    for key in EXPECTED:verify_snapshot(snaps/key,key)
    manifest={"type":"PUBLIC_TOKENIZER_SNAPSHOTS_ONLY","revisions":p.MODELS,"sources":SOURCE_BLOBS,"files":EXPECTED,"qwen_license":qproof,"ruadapt_license":rproof,"model_weights":False}
    (snaps/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
    lock=wheels/"requirements.lock";lock.write_text("\n".join(LOCK)+"\n",encoding="utf-8")
    subprocess.run([sys.executable,"-m","pip","download","--only-binary=:all:","--no-deps","--disable-pip-version-check","--dest",str(wheels),"-r",str(lock)],check=True,timeout=240)
    whl={k:v for k,v in inventory(wheels).items() if k.endswith(".whl")}
    p.require(len(whl)==len(LOCK) and len(list(wheels.iterdir()))==len(LOCK)+1 and sum(x["bytes"] for x in whl.values())<=128*1024*1024,"WHEEL_SET_OR_CAP")
    (wheels/"manifest.json").write_text(json.dumps({"type":"PUBLIC_CP313_WHEELHOUSE","python":sys.version,"machine":platform.machine(),"lock":LOCK,"files":whl},indent=2)+"\n",encoding="utf-8")
    return {"evidence":"PUBLIC_TRANSPORT_BUNDLE","snapshot_bytes":sum(v["bytes"] for x in EXPECTED.values() for v in x.values()),"wheel_bytes":sum(v["bytes"] for v in whl.values()),"wheel_count":len(whl),"private_data":"NOT_USED","model_weights":False}

if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("mode",choices=["self-test","bundle"]);ap.add_argument("--out",type=Path);args=ap.parse_args()
    print("PUBLIC_BUNDLE_RECEIPT="+json.dumps(self_test() if args.mode=="self-test" else bundle(args.out),separators=(",",":")))
