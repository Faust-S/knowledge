"""Public CPU-only tokenizer probe. New neutral texts; no weights, private data or inference."""
import argparse
import hashlib
import importlib.metadata as md
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

MODELS = {
    'Qwen/Qwen3-4B-Instruct-2507': 'cdbee75f17c01a7cc42f958dc650907174af0554',
    'RefalMachine/RuadaptQwen3-4B-Instruct': '03bcd55e56b02175bcc863c4761613b1bda8302b',
}
PINS = {'transformers':'4.57.3','tokenizers':'0.22.1','huggingface-hub':'0.36.0','Jinja2':'3.1.6'}
REQUIRED = {'config.json','tokenizer_config.json','tokenizer.json','vocab.json','merges.txt'}
OPTIONAL = {'added_tokens.json','special_tokens_map.json','chat_template.jinja','LICENSE','NOTICE'}
FAMILIES = ('prose','numbers','code','structured')
CONTEXT, GENERATION = 2048, 256


def require(ok, message):
    if not ok:
        raise ValueError(message)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',',':')).encode('utf-8')


def sha(b):
    return hashlib.sha256(b).hexdigest()


def examples():
    out = []
    for i in range(16):
        number = i+11
        for family in FAMILIES:
            for lang in ('ru','en'):
                ru = lang == 'ru'
                system = 'Ответь на вопрос по данному тексту.' if ru else 'Answer the question using the given text.'
                if family == 'prose':
                    unit = (f'На прогулочной тропе номер {number} стоит деревянная скамейка. Рядом растёт молодая берёза. ' if ru else f'On walking trail number {number} there is a wooden bench. A young birch grows nearby. ')
                    user = unit*(1+i%4) + ('Какое дерево растёт рядом со скамейкой?' if ru else 'What tree grows next to the bench?')
                    answer = 'Рядом растёт молодая берёза.' if ru else 'A young birch grows nearby.'
                elif family == 'numbers':
                    user = (f'В прозрачной ёмкости было {number*7} мл воды, добавили {number*3} мл. Сколько миллилитров теперь в ёмкости?' if ru else f'A transparent container held {number*7} ml of water, and {number*3} ml was added. How many milliliters are in the container now?')
                    answer = f'{number*10} мл.' if ru else f'{number*10} ml.'
                elif family == 'code':
                    user = ('Что напечатает следующий код Python? Ответь только числом.' if ru else 'What will this Python code print? Answer with a number only.') + f'\nvalues = [{number}, {number+2}, {number+5}]\nprint(values[0] + values[-1])'
                    answer = str(number*2+5)
                else:
                    user = (f'Образец «Лист-{number}» имеет длину {number*4} мм. Верни JSON с ключами id и length_mm, сохранив название.' if ru else f'Sample "Leaf-{number}" is {number*4} mm long. Return JSON with keys id and length_mm, preserving its name.')
                    answer = json.dumps({'id':('Лист-' if ru else 'Leaf-')+str(number),'length_mm':number*4},ensure_ascii=False,separators=(',',':'))
                out.append({'id':f'{lang}-{family}-{i:02d}','lang':lang,'family':family,'messages':[{'role':'system','content':system},{'role':'user','content':user},{'role':'assistant','content':answer}]})
    require(len(out)==128 and len({x['id'] for x in out})==128 and len({canonical(x['messages'][:2]) for x in out})==128,'PROBE_CORPUS_INVALID')
    return out


def inspect_row(tok, row):
    m=row['messages']
    p=tok.apply_chat_template(m[:2],tokenize=True,add_generation_prompt=True,return_dict=False)
    f=tok.apply_chat_template(m,tokenize=True,add_generation_prompt=False,return_dict=False)
    u=tok(m[1]['content'],add_special_tokens=False)['input_ids']
    require(all(isinstance(v,list) and all(type(t) is int and t>=0 for t in v) for v in (p,f,u)),'UNEXPECTED_TOKENIZER_OUTPUT')
    prefix=0<len(p)<len(f) and f[:len(p)]==p
    target=f[len(p):] if prefix else []
    decoded=prefix and tok.decode(target,skip_special_tokens=True).strip()==m[2]['content'].strip()
    needed=max(len(f),len(p)+GENERATION)
    return {'id':row['id'],'lang':row['lang'],'family':row['family'],'prompt':len(p),'full':len(f),'target':len(target) if prefix else None,'raw_user':len(u),'user_chars':len(m[1]['content']),'prefix_ok':prefix,'target_ok':decoded,'context_ok':needed<=CONTEXT,'required_context':needed,'reference_generation_ok':len(target)<=GENERATION if prefix else False}


def summarize(rows):
    valid=all(r['prefix_ok'] and r['target_ok'] and r['raw_user']>0 for r in rows)
    return {'rows':len(rows),'prefix_failures':sum(not r['prefix_ok'] for r in rows),'target_failures':sum(r['prefix_ok'] and not r['target_ok'] for r in rows),'context_failures':sum(not r['context_ok'] for r in rows),'reference_generation_failures':sum(not r['reference_generation_ok'] for r in rows),'prompt_tokens':sum(r['prompt'] for r in rows),'full_tokens':sum(r['full'] for r in rows),'target_tokens':sum(r['target'] for r in rows) if valid else None,'raw_user_tokens':sum(r['raw_user'] for r in rows),'user_chars':sum(r['user_chars'] for r in rows),'required_context_max':max(r['required_context'] for r in rows),'template_ready':valid and all(r['context_ok'] and r['reference_generation_ok'] for r in rows)}


def acquire(repo, revision, destination):
    from huggingface_hub import HfApi, hf_hub_download
    info=HfApi().model_info(repo,revision=revision,token=False,files_metadata=True,timeout=30)
    require(info.sha==revision and not info.private and not info.gated,'PUBLIC_EXACT_REVISION_REQUIRED')
    require(getattr(info.card_data,'license',None)=='apache-2.0','LICENSE_NOT_VERIFIED')
    by_name={x.rfilename:x for x in info.siblings}
    require(REQUIRED<=set(by_name),'TOKENIZER_FILES_MISSING')
    names=sorted(REQUIRED | (OPTIONAL & set(by_name)))
    require(all(type(by_name[n].size) is int and by_name[n].size>0 for n in names),'FILE_SIZE_UNKNOWN')
    require(sum(by_name[n].size for n in names)<=40*1024*1024,'TOKENIZER_DOWNLOAD_CAP')
    manifest={}
    destination.mkdir()
    for n in names:
        entry=by_name[n]
        src=hf_hub_download(repo,n,revision=revision,token=False,etag_timeout=15)
        b=Path(src).read_bytes()
        require(len(b)==entry.size,'FILE_SIZE_MISMATCH:'+n)
        if entry.lfs:
            require(sha(b)==entry.lfs.sha256,'UPSTREAM_LFS_DIGEST_MISMATCH:'+n)
        elif entry.blob_id:
            require(hashlib.sha1(('blob %d\0'%len(b)).encode()+b).hexdigest()==entry.blob_id,'UPSTREAM_GIT_BLOB_MISMATCH:'+n)
        else:
            raise ValueError('UPSTREAM_DIGEST_MISSING:'+n)
        (destination/n).write_bytes(b)
        manifest[n]={'bytes':len(b),'sha256':sha(b)}
    return manifest


def measure():
    require(all(md.version(k)==v for k,v in PINS.items()),'DEPENDENCY_PIN_MISMATCH')
    from transformers import AutoTokenizer
    rows=examples(); models={}
    with tempfile.TemporaryDirectory(prefix='public-tokenizer-') as td:
        for i,(repo,revision) in enumerate(MODELS.items()):
            dest=Path(td)/str(i); t=time.perf_counter()
            files=acquire(repo,revision,dest); acquisition=time.perf_counter()-t
            t=time.perf_counter()
            tok=AutoTokenizer.from_pretrained(dest,local_files_only=True,trust_remote_code=False,use_fast=True)
            require(tok.is_fast and isinstance(tok.chat_template,str) and tok.chat_template.strip(),'FAST_CHAT_TEMPLATE_REQUIRED')
            load=time.perf_counter()-t; t=time.perf_counter()
            measured=[inspect_row(tok,r) for r in rows]; elapsed=time.perf_counter()-t
            models[repo]={'revision':revision,'license':'apache-2.0','files':files,'downloaded_bytes':sum(v['bytes'] for v in files.values()),'template_sha256':sha(tok.chat_template.encode()),'acquisition_seconds':acquisition,'load_seconds':load,'tokenization_seconds':elapsed,'total':summarize(measured),'groups':{f'{lang}/{family}':summarize([r for r in measured if r['lang']==lang and r['family']==family]) for lang in ('ru','en') for family in FAMILIES},'languages':{lang:summarize([r for r in measured if r['lang']==lang]) for lang in ('ru','en')}}
    return {'evidence':'REAL_PUBLIC_TOKENIZER_MEASUREMENT','corpus_sha256':sha(canonical(rows)),'records':len(rows),'context':CONTEXT,'generation':GENERATION,'versions':{k:md.version(k) for k in PINS},'python':sys.version,'models':models,'model_weights_loaded':False,'inference':'NOT_RUN','training':'NOT_RUN','private_corpus':'NOT_USED'}


def self_test():
    rows=examples(); tests=[]
    def ck(name, ok):
        require(ok,'FAIL:'+name);tests.append(name)
    class Toy:
        def apply_chat_template(self,m,**kw):
            p=[1]+[ord(c)+10 for c in m[0]['content']+m[1]['content']]+[2]
            return p if len(m)==2 else p+[ord(c)+10 for c in m[2]['content']]+[3]
        def decode(self,ids,**kw):return ''.join(chr(x-10) for x in ids if x>=10)
        def __call__(self,text,**kw):return {'input_ids':[ord(c)+10 for c in text]}
    ck('128_records',len(rows)==128)
    ck('balanced_cells',all(sum(r['lang']==l and r['family']==f for r in rows)==16 for l in ('ru','en') for f in FAMILIES))
    ck('deterministic_digest',sha(canonical(rows))==sha(canonical(examples())))
    good=[inspect_row(Toy(),r) for r in rows]
    ck('prefix_and_target',all(r['prefix_ok'] and r['target_ok'] for r in good))
    ck('length_reconciliation',all(r['full']==r['prompt']+r['target'] for r in good))
    ck('total_counts',summarize(good)['rows']==128 and summarize(good)['template_ready'])
    class BadPrefix(Toy):
        def apply_chat_template(self,m,**kw):
            v=super().apply_chat_template(m,**kw);return v if len(m)==2 else [9]+v[1:]
    ck('prefix_failure',summarize([inspect_row(BadPrefix(),rows[0])])['target_tokens'] is None)
    class BadDecode(Toy):
        def decode(self,*a,**kw):return 'incorrect'
    ck('decode_failure',summarize([inspect_row(BadDecode(),rows[0])])['target_failures']==1)
    ck('no_weights_in_allowlist',not any('safetensors' in n or n.endswith('.bin') or n.endswith('.py') for n in REQUIRED|OPTIONAL))
    return {'evidence':'SYNTHETIC_SELF_TEST_ONLY','checks':len(tests),'check_names':tests,'corpus_sha256':sha(canonical(rows)),'records':len(rows)}


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('mode',choices=['self-test','measure']);args=parser.parse_args()
    result=self_test() if args.mode=='self-test' else measure()
    print('TOKENIZER_PROBE_RECEIPT='+json.dumps(result,ensure_ascii=False,separators=(',',':')))
