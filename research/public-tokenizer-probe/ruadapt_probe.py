"""Measure the original public Ruadapt tokenizer with a pinned publisher card.
Only the README is read from the later, metadata-only revision. No weights.
"""
import argparse
import hashlib
import importlib.metadata as md
import json
import re
import sys
import tempfile
import time
from pathlib import Path
from types import SimpleNamespace
import probe as p

REPO='RefalMachine/RuadaptQwen3-4B-Instruct'
REV='03bcd55e56b02175bcc863c4761613b1bda8302b'
CARD='684adcaf873c3befcac5629804151a606a1b2d57'
BASE_BLOB='a46bc2c5df8e7b5f7a380e735b4077d59ea670ea'
CORPUS='87a4a30a98498f4cae7c5d927f9deeb08d27195da3b66c179b8d8c84c253c411'


def blob(data):
    return hashlib.sha1(('blob %d\0'%len(data)).encode()+data).hexdigest()


def identity(entry):
    n=entry.size; lfs=getattr(entry,'lfs',None)
    digest=getattr(lfs,'sha256',None) if lfs else getattr(entry,'blob_id',None)
    p.require(type(n) is int and n>=0 and isinstance(digest,str) and bool(re.fullmatch('[a-f0-9]{64}' if lfs else '[a-f0-9]{40}',digest)),'FILE_IDENTITY_MISSING')
    return (n,'lfs_sha256' if lfs else 'git_blob',digest)


def tree(info,revision):
    p.require(info.sha==revision and not info.private and not info.gated,'PUBLIC_EXACT_REVISION_REQUIRED')
    entries={x.rfilename:x for x in info.siblings}
    p.require(len(entries)==len(info.siblings),'DUPLICATE_TREE_ENTRY')
    return entries


def prove_metadata_only(original,later,history):
    a,b=tree(original,REV),tree(later,CARD)
    p.require(len(history)>=2 and history[:2]==[CARD,REV],'PUBLISHER_HISTORY_MISMATCH')
    p.require('README.md' not in a and set(b)==set(a)|{'README.md'},'NOT_README_ONLY_REVISION')
    p.require(all(identity(a[k])==identity(b[k]) for k in a),'ORIGINAL_FILE_IDENTITY_CHANGED')
    p.require(p.REQUIRED<=set(a),'TOKENIZER_FILES_MISSING')
    return a,b


def verify_card(original,later,entry,data):
    p.verify_bytes(entry,data,'README.md')
    p.require(p.readme_license(data)=='apache-2.0','PUBLISHER_CARD_LICENSE_REQUIRED')
    text=data.decode('utf-8-sig')
    # Explicit v1 declaration in the publisher's Versions section, not an incidental hash.
    section=re.search(r'^## Versions\s*\n(.*?)(?=^## |\Z)',text,re.M|re.S)
    p.require(section is not None and re.search(r'^v1:\s*\n\s*-\s*\['+REV+r'\]\(https://huggingface\.co/'+re.escape(REPO)+r'/commit/'+REV+r'\)',section.group(1),re.M),'PUBLISHER_VERSION_DECLARATION_MISSING')
    for info in (original,later):
        card=getattr(info,'card_data',None)
        license_value=card.get('license') if isinstance(card,dict) else getattr(card,'license',None)
        p.require(license_value is None or license_value=='apache-2.0','LICENSE_DECLARATION_MISMATCH')
    return {'metadata_revision':CARD,'original_revision':REV,'readme_sha256':p.sha(data),'readme_bytes':len(data),'declaration':'apache-2.0','version':'v1'}


def acquire(dest):
    from huggingface_hub import HfApi,hf_hub_download
    api=HfApi()
    def info(rev): return api.model_info(REPO,revision=rev,token=False,files_metadata=True,timeout=30)
    original,later=info(REV),info(CARD)
    history=[x.commit_id for x in api.list_repo_commits(REPO,revision=CARD,token=False)]
    a,b=prove_metadata_only(original,later,history)
    card=b['README.md']; identity(card)
    names=sorted(p.REQUIRED | (p.OPTIONAL & set(a)))
    p.require(0<card.size<=256*1024 and all(a[k].size>0 for k in names) and card.size+sum(a[k].size for k in names)<=40*1024*1024,'TOKENIZER_DOWNLOAD_CAP')
    def read(n,rev): return Path(hf_hub_download(REPO,n,revision=rev,token=False,etag_timeout=15)).read_bytes()
    evidence=verify_card(original,later,card,read('README.md',CARD))
    dest.mkdir(); files={}
    for k in names:
        data=read(k,REV);p.verify_bytes(a[k],data,k);(dest/k).write_bytes(data)
        files[k]={'bytes':len(data),'sha256':p.sha(data)}
    return files,{**evidence,'all_original_entries_unchanged':len(a),'metadata_tree_added_only':'README.md','history_prefix':history[:2]}


def verify_base():
    p.require(blob(Path(p.__file__).read_bytes())==BASE_BLOB,'BASE_PROBE_BLOB_MISMATCH')
    rows=p.examples();p.require(p.sha(p.canonical(rows))==CORPUS,'CORPUS_DRIFT')
    return rows


def measure():
    rows=verify_base();p.require(all(md.version(k)==v for k,v in p.PINS.items()),'DEPENDENCY_PIN_MISMATCH')
    from transformers import AutoTokenizer
    with tempfile.TemporaryDirectory(prefix='ruadapt-tokenizer-') as tmp:
        dest=Path(tmp)/'snapshot';t=time.perf_counter();files,license_proof=acquire(dest);acq=time.perf_counter()-t
        t=time.perf_counter();tok=AutoTokenizer.from_pretrained(dest,local_files_only=True,trust_remote_code=False,use_fast=True);load=time.perf_counter()-t
        p.require(tok.is_fast and isinstance(tok.chat_template,str) and tok.chat_template.strip(),'FAST_CHAT_TEMPLATE_REQUIRED')
        t=time.perf_counter();measured=[p.inspect_row(tok,r) for r in rows];elapsed=time.perf_counter()-t
        model={'status':'MEASURED','revision':REV,'license':'apache-2.0','license_proof':license_proof,'files':files,'downloaded_bytes':sum(x['bytes'] for x in files.values())+license_proof['readme_bytes'],'template_sha256':p.sha(tok.chat_template.encode()),'acquisition_seconds':acq,'load_seconds':load,'tokenization_seconds':elapsed,'total':p.summarize(measured),'groups':{f'{lang}/{family}':p.summarize([r for r in measured if r['lang']==lang and r['family']==family]) for lang in ('ru','en') for family in p.FAMILIES},'languages':{lang:p.summarize([r for r in measured if r['lang']==lang]) for lang in ('ru','en')}}
    return {'evidence':'REAL_PUBLIC_SINGLE_TOKENIZER_MEASUREMENT','corpus_sha256':CORPUS,'records':len(rows),'context':p.CONTEXT,'generation':p.GENERATION,'versions':{k:md.version(k) for k in p.PINS},'python':sys.version,'models':{REPO:model},'model_weights_loaded':False,'inference':'NOT_RUN','training':'NOT_RUN','private_corpus':'NOT_USED'}


def self_test():
    rows=verify_base();checks=[]
    def ck(n,v):p.require(v,'FAIL:'+n);checks.append(n)
    def reject(n,fn,code):
        try:fn()
        except ValueError as e:ck(n,str(e).split(':',1)[0]==code);return
        raise AssertionError('EXPECTED_REJECTION:'+n)
    def ent(name,data=b'a'):return SimpleNamespace(rfilename=name,size=len(data),blob_id=blob(data),lfs=None)
    card=('---\nlicense: apache-2.0\n---\n## Versions\n\nv1:\n- ['+REV+'](https://huggingface.co/'+REPO+'/commit/'+REV+')\n').encode()
    a=[ent(n) for n in sorted(p.REQUIRED)]+[SimpleNamespace(rfilename='model.safetensors',size=42,blob_id='a'*40,lfs=SimpleNamespace(sha256='b'*64))]
    def info(rev,entries,license_value=None):return SimpleNamespace(sha=rev,private=False,gated=False,siblings=entries,card_data={'license':license_value})
    old=info(REV,a);new=info(CARD,a+[ent('README.md',card)],'apache-2.0');history=[CARD,REV]
    x,y=prove_metadata_only(old,new,history);ck('unchanged_tree',len(x)==6 and len(y)==7)
    ck('corpus_reused',len(rows)==128)
    ck('explicit_publisher_version',verify_card(old,new,y['README.md'],card)['version']=='v1')
    reject('wrong_revision',lambda:prove_metadata_only(old,info(REV,new.siblings),history),'PUBLIC_EXACT_REVISION_REQUIRED')
    reject('wrong_history',lambda:prove_metadata_only(old,new,[CARD,'0'*40,REV]),'PUBLISHER_HISTORY_MISMATCH')
    reject('extra_file',lambda:prove_metadata_only(old,info(CARD,new.siblings+[ent('other')]),history),'NOT_README_ONLY_REVISION')
    changed=[ent(z.rfilename,b'c') if z.rfilename=='tokenizer.json' else z for z in new.siblings]
    reject('changed_tokenizer',lambda:prove_metadata_only(old,info(CARD,changed),history),'ORIGINAL_FILE_IDENTITY_CHANGED')
    changed=[SimpleNamespace(rfilename=z.rfilename,size=z.size,blob_id=z.blob_id,lfs=SimpleNamespace(sha256='c'*64)) if z.rfilename=='model.safetensors' else z for z in new.siblings]
    reject('changed_weight_metadata',lambda:prove_metadata_only(old,info(CARD,changed),history),'ORIGINAL_FILE_IDENTITY_CHANGED')
    reject('changed_card_bytes',lambda:verify_card(old,new,y['README.md'],card.replace(b'v1:',b'v2:')),'UPSTREAM_GIT_BLOB_MISMATCH')
    bad=card.replace(b'v1:',b'v2:');reject('missing_v1_declaration',lambda:verify_card(old,new,ent('README.md',bad),bad),'PUBLISHER_VERSION_DECLARATION_MISSING')
    bad=card.replace(b'apache-2.0',b'other');reject('wrong_license',lambda:verify_card(old,new,ent('README.md',bad),bad),'PUBLISHER_CARD_LICENSE_REQUIRED')
    reject('conflicting_original_api',lambda:verify_card(info(REV,a,'other'),new,y['README.md'],card),'LICENSE_DECLARATION_MISMATCH')
    return {'evidence':'SYNTHETIC_METADATA_FIXTURE','checks':len(checks),'check_names':checks,'corpus_sha256':CORPUS,'real_tokenizer':'NOT_RUN'}


if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('mode',choices=['self-test','measure']);args=ap.parse_args()
    result=self_test() if args.mode=='self-test' else measure()
    print('RUADAPT_PROBE_RECEIPT='+json.dumps(result,ensure_ascii=False,separators=(',',':')))
