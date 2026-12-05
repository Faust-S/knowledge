import hashlib,json,os,re,shutil,subprocess,sys
from pathlib import Path
PINS=json.loads('{"domain":["Faust-S/uslugovod","f386fc8ee9a11725d7a8c613374f3c143ca2d45d","c8cca50b2bd0cf18416c29b46ebb2610b72d08be"],"site":["Faust-S/uslugovod.ru","fe358aad81ed1871d516139fa194716cf8f0e831","4b4a9e012d7125af48182b4313b39fa117db29ff"],"assistant":["Faust-S/T3","f6b2fb8a74ef79a61619204eb4bd32e7eed50eba","e1ccfa32366b69674d543758b31e8433a757ca9a"],"t2":["Faust-S/T2","e70de29b72b83e2546f7ab74b17572685a728c17","b36ed00dcd7c518b593cb4794bfabf85e7eab049"],"t3-core":["Faust-S/knowledge","d055952b2fb56371dcf36559187d2afb9b70db89","1ef4043062025fd974174ddbb69de73364d5809f"]}')
REQUEST='.github/ci-requests/d07-t4-research.json'
PREFIX='refs/heads/ci/once/d07-t4-research/'
WORK=Path(os.environ['GITHUB_WORKSPACE'])
PRIVATE=WORK/'private'
TEMP=Path(os.environ['RUNNER_TEMP'])
SITE=PRIVATE/'site'
ARCHIVE=TEMP/'d07-t3-041-public'/'platform-inputs.zip'
HOST=TEMP/'d07-research-host'
SUPPORT=TEMP/'d07-research-kernel-support'
OUT=TEMP/'d07-research-dist'
FLAG={'D07_T4_RESEARCH_QUALIFICATION':'1'}
def say(k,v):print(k+'='+str(v),flush=True)
def git(root,*args):
    return subprocess.check_output(['git','-C',str(root),*args],text=True,stderr=subprocess.DEVNULL).strip()
def require(ok,code):
    if not ok:raise ValueError(code)
def admit():
    root=WORK/'request'
    e=json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())
    ref=os.environ['GITHUB_REF'];head=git(root,'rev-parse','HEAD');before=ref[len(PREFIX):]
    require(os.environ['GITHUB_REPOSITORY']=='Faust-S/knowledge' and ref.startswith(PREFIX) and re.fullmatch('[0-9a-f]{40}',before) and os.environ['GITHUB_EVENT_NAME']=='push','ADMISSION')
    require(all(e.get(k) is False for k in ['created','deleted','forced']) and e.get('before')==before and e.get('after')==head==os.environ['GITHUB_SHA'] and e.get('ref')==ref,'EVENT')
    require(git(root,'rev-list','--parents','-n','1',head).split()==[head,before],'PARENT')
    require(git(root,'diff-tree','--no-commit-id','--name-status','-r',before,head)=='A\t'+REQUEST,'DELTA')
    require(json.loads((root/REQUEST).read_text())=={'schema':'iwxa.ci.once/1','pins':PINS,'prepared_sha':before,'publish':False},'REQUEST')
    say('EXACT_ADMISSION','PASS')
def run(label,args,cwd=SITE,extra=None,timeout=600):
    log=TEMP/('d07-t4-'+label+'.log')
    env={**os.environ,**(extra or {})}
    for k in ['DOMEN','IWXA_PRIVATE_SOURCE_READ_TOKEN','GITHUB_TOKEN','GH_TOKEN']:
        env.pop(k,None)
    try:
        with log.open('w') as f:
            p=subprocess.run(args,cwd=cwd,env=env,stdout=f,stderr=subprocess.STDOUT,timeout=timeout)
        s=log.read_text(errors='replace')
        for ln in s.splitlines():
            m=re.fullmatch(r'# (tests|pass|fail|skipped|cancelled) (\d+)',ln.strip())
            if m:say(label+'_'+m[1].upper(),m[2])
        if p.returncode:
            for code in sorted(set(re.findall(r'\b(?:D07_[A-Z0-9_]{3,100}|TS[0-9]{4}|ERR_[A-Z0-9_]{3,50})\b',s)))[:15]:
                say(label+'_DIAGNOSTIC',code)
        say(label,'PASS' if p.returncode==0 else 'FAIL')
        require(p.returncode==0,label)
    except subprocess.TimeoutExpired:
        say(label,'TIMEOUT');raise ValueError(label)
    finally:
        log.unlink(missing_ok=True)
def manifest(root):
    return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(root.rglob('*')) if p.is_file()}
def check():
    for key,(_,rev,tree) in PINS.items():
        require(git(PRIVATE/key,'rev-parse','HEAD')==rev and git(PRIVATE/key,'rev-parse','HEAD^{tree}')==tree,'EXACT_'+key)
    say('FIVE_EXACT_TREES','PASS')
    domain=PRIVATE/'domain'/'src/domain/service-research-projection.mjs'
    mirror=SITE/'t2-site-module/uslugovod/service-research-projection.mjs'
    require(domain.read_text().replace('../lib/proposalQuestions.ts','./proposalQuestions.ts')==mirror.read_text(),'PROJECTION_PARITY')
    say('DOMAIN_PROJECTION_PARITY','PASS')
    pin=json.loads((SITE/'runtime/t3-platform/0.4.1/domain-assistant-t4-research.json').read_text())
    old=json.loads((SITE/'runtime/t3-platform/0.4.1/domain-assistant.json').read_text())
    require(len(pin['files'])==13 and len({f['path'] for f in pin['files']})==13 and len(old['files'])==4 and pin['sourceCommit']==PINS['assistant'][1] and pin['sharedEngineSource']==old['sharedEngineSource']==PINS['t3-core'][1] and pin['webllm']==old['webllm'],'ASSISTANT_PIN')
    for f in pin['files']:
        require(git(PRIVATE/'assistant','rev-parse','HEAD:'+pin['sourceRoot']+'/'+f['path'])==f['blob'],'ASSISTANT_BLOB')
    say('ASSISTANT_BLOBS','13/13')
def source():
    check()
    run('DOMAIN',['node','--experimental-strip-types','--test','tests/service-research-projection.test.mjs'],PRIVATE/'domain')
    run('DEPENDENCIES',['bun','install','--frozen-lockfile'],timeout=600)
    tests=['d07-t4-research-cabinet','d07-order-assistant-context','d07-workspace-brief-assistant','d07-offer-assistant-context','d07-t3-local-build','d07-host-module-tsx-parse','d07-bundler-import-resolution','d07-qualified-build-command','d07-work-assistant-context','d07-editor-focus-wiring','d07-order-panes','d07-case-workspace-isolation','d07-service-offer-history']
    run('CABINET_REGRESSION',['node','--import','tsx','--test','--test-concurrency=2',*['scripts/tests/'+n+'.test.mjs' for n in tests]],timeout=600)
    run('RESEARCH_MODE',['node','--import','tsx','--test','scripts/tests/d07-t4-research-cabinet.test.mjs'],extra=FLAG)
    run('TYPES',['npm','run','check:types'],timeout=600)
def build():
    require(hashlib.sha256(ARCHIVE.read_bytes()).hexdigest()=='26b66018765d9e14a4188dc37eafbfba95c364463d9970515d2b470671a1e172','ARCHIVE')
    run('PLATFORM',['node','scripts/t3-platform-inputs.mjs','verify',str(ARCHIVE)])
    run('BASELINE',['npm','run','build:t2-integrated'],extra={'IWXA_T2_SOURCE_DIR':str(PRIVATE/'t2'),'VITE_D07_T3':'1'},timeout=1500)
    run('KERNEL_SUPPORT',['npm','run','t3:prepare-kernel','--','dist',str(PRIVATE/'t2'),str(SUPPORT),str(ARCHIVE)],timeout=600)
    run('HOST',['npm','run','t3:prepare-host','--',str(PRIVATE/'t3-core'/'packages/t3-core'),str(HOST),str(ARCHIVE),str(PRIVATE/'assistant')],extra=FLAG,timeout=1500)
    before=manifest(SITE/'dist')
    require(bool(before) and not OUT.exists(),'OUTPUT_BOUNDARY')
    run('RESEARCH_DIST',['npm','run','t3:build','--',str(HOST),str(SUPPORT),str(ARCHIVE)],extra={**FLAG,'D07_T4_RESEARCH_QUALIFICATION_OUTPUT':str(OUT)},timeout=1800)
    require(manifest(SITE/'dist')==before,'ORDINARY_DIST_CHANGED')
    say('ORDINARY_DIST_UNCHANGED','PASS')
    cabinet=(OUT/'workspace/index.html').read_text()
    require(cabinet.count('data-assistant-web-research')==1 and cabinet.count('data-iwxa-domain-assistant')==1,'CABINET_MARKER')
    require('data-assistant-web-research' not in (OUT/'index.html').read_text(),'PUBLIC_MARKER')
    require(hashlib.sha256((OUT/'_iwxa/runtime/0.3.6/runtime.js').read_bytes()).hexdigest()=='6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75','KERNEL')
    say('ORIGINAL_KERNEL','PASS');say('CABINET_ONLY','PASS')
    say('PRODUCT_BROWSER','NOT_RUN');say('REAL_LOCAL_MODEL','NOT_RUN');say('PUBLISHED','NO')
if __name__=='__main__':
    try:
        {'admit':admit,'source':source,'build':build}[sys.argv[1]]()
    except ValueError as e:
        code=str(e);say('QUALIFICATION','FAIL');say('FAILURE',code if re.fullmatch('[A-Za-z0-9_-]{1,100}',code) else 'VALIDATION');sys.exit(1)
    except Exception:
        say('QUALIFICATION','ERROR');sys.exit(1)
