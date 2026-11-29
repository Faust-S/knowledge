"""Compose the existing Center qualification, original T2 generator, Agent
Setup Core builder and original encrypted delivery on one disposable runner.
No plaintext installer, private source, raw logs or credentials are uploaded.
"""
import json, os, shutil, sys, tempfile, zipfile
from pathlib import Path
from admit import admit, CANDIDATE_PIN as PIN, CANDIDATE_TREE as TREE

WORKSPACE=Path(__file__).resolve().parents[2]
CENTER=WORKSPACE/'exact-center-driver'
CORE=WORKSPACE/'exact-workflow-owner'/'packages'/'t3-core'
T2=WORKSPACE/'exact-t2'
NATIVE=WORKSPACE/'exact-native-owner'
sys.path.insert(1,str(CENTER/'.ci'/'agent067-unified'))
from run import original_source_checks, report_native_failure, LOCK, LOCK_BLOB, VERSION
from qualify import Qualification, cleanup_private, status, git_blob
from release_gate import SETUP_PIN, checkout_setup_owner, verify_receipt_preflight, verify_setup_build, read_json
from delivery_crypto import encrypt_file

T2_PIN='0ef367272ce58d9f72d1126ed291590a0a3e45e2'
KNOWLEDGE='b1a87b7be4c9a9fa70ae37bb82b61ab339085be8'
OWNER='996567253f4d16388010ff7dfd6725cb7ff5c138'
CENTER_PIN='08d98f88704c860dec3c0106603f645cc6b53709'
CANDIDATE='iwxa-kernel-k036-protected-history-20261129-candidate.1'
ARCHIVE_SHA='97e59135e6cc692107ef3082c89ef23c79b48b454f3885f7a3d7014f81ac38e3'
DELIVERY='iwxa-agent067-protected-delivery'

def step(q,label,args,*,cwd=None,env=None,timeout=900):
    return q.run(label,args,cwd=cwd,env=env,timeout=timeout)[0]==0

def verify_inputs(q):
    for root,pin in ((CENTER,CENTER_PIN),(CORE,KNOWLEDGE),(T2,T2_PIN),(NATIVE,OWNER)):
        code,head=q.run('PIN_INPUT',['git','rev-parse','HEAD'],cwd=root,report=False)
        if code or head.strip()!=pin:
            status('EXACT_BUILD_INPUTS','FAIL');return False
    lock=json.loads((q.src/'config/public-module-sources.json').read_text(encoding='utf-8'))
    entry=[x for x in lock['modules'] if x['id']=='t3']
    if len(entry)!=1 or entry[0]['revision']!=KNOWLEDGE:
        status('EXACT_BUILD_INPUTS','FAIL');return False
    status('EXACT_BUILD_INPUTS','PASS')
    return True

def prepare_original(q,python):
    node=shutil.which('node')
    npm=shutil.which('npm.cmd')
    if not node or not npm:return None
    npmcli=Path(npm).parent/'node_modules'/'npm'/'bin'/'npm-cli.js'
    if not npmcli.is_file():return None
    base=T2/'t2'/'current'/'final-successor'
    canonical=base/'canonical-source'/'scripts'
    stages=[q.root/('k'+str(n)) for n in range(5)]
    commands=[
        ('RECONSTRUCT_K035',canonical/'materialize-k035-atomic-graph-successor.mjs',
          base/'canonical-source-inputs'/'k035-rc20'/'SOURCE_AUTHORITY.json',T2,stages[0]),
        ('RECONSTRUCT_K036',canonical/'materialize-k036-atomic-graph-qualified.mjs',stages[0],stages[1]),
        ('RECONSTRUCT_TIMESTAMP',canonical/'create-k036-import-time-candidate.mjs',stages[1],stages[2]),
        ('RECONSTRUCT_DB8',canonical/'create-k036-same-store-history-candidate.mjs',stages[2],stages[3]),
        ('RECONSTRUCT_PROTECTED',base/'kernel-successors'/'k036-protected-object-history-candidate'/'create-candidate.mjs',stages[3],stages[4]),
    ]
    for label,*args in commands:
        if not step(q,label,[node,*args],cwd=q.root):return None
    if not step(q,'PROTECTED_KERNEL_DEPS',[node,npmcli,'ci','--ignore-scripts','--no-audit','--no-fund'],cwd=stages[4]):return None
    if not step(q,'PROTECTED_KERNEL_BUILD',[node,'scripts/build.mjs'],cwd=stages[4]):return None
    archive_dir=q.root/'protected-archive'
    base_archive=CORE/'qualified-runtime'/'iwxa-kernel-k036-same-store-history-20261019-qualified.1.zip'
    if not step(q,'PROTECTED_KERNEL_PINNED_REBUILD',[python,CORE/'scripts'/'prepare-protected-k036-candidate.py','--rebuild',
            base_archive,stages[4]/'dist',archive_dir],cwd=q.root):return None
    identity=read_json(archive_dir/'CANDIDATE_ARTIFACT_IDENTITY.json')
    if identity.get('artifactId')!=CANDIDATE or identity.get('archiveSha256')!=ARCHIVE_SHA or identity.get('pinnedRebuildVerified') is not True or identity.get('releaseAccepted') is not False:
        status('PROTECTED_KERNEL_IDENTITY','FAIL');return None
    dist=q.root/'verified-kernel'
    with zipfile.ZipFile(archive_dir/(CANDIDATE+'.zip')) as z:
        # prepare-protected-k036-candidate already verifies the exact pinned
        # archive inventory and roundtrip; extract only this immutable input.
        z.extractall(dist)
    status('PROTECTED_KERNEL_IDENTITY','PASS')
    if not step(q,'ORIGINAL_HOST_DEPS',[node,npmcli,'ci','--ignore-scripts','--no-audit','--no-fund'],cwd=CORE):return None
    if not step(q,'ORIGINAL_HOST_BUILD',[node,npmcli,'run','build'],cwd=CORE):return None
    return dist

def build(q,python):
    if git_blob((q.src/LOCK).read_bytes())!=LOCK_BLOB:
        status('NATIVE_LOCK','FAIL');return False
    if not verify_inputs(q):return False
    owner=checkout_setup_owner(q)
    if owner is None:return False
    kernel=prepare_original(q,python)
    if kernel is None:return False
    out=q.root/'setup-output'
    env=dict(q.env)
    env['PATH']=str(Path(python).parent)+os.pathsep+env.get('PATH','')
    env['IWXA_AGENT065_MODELING_PYTHON']=str(python)
    env['IWXA_AGENT06_QUALIFICATION_SCOPE']='PERSONAL_RELEASE'
    env['QUALIFICATION_GROUP']='protected-history-owner-preview'
    env.pop('CARGO_TARGET_DIR',None)
    env.pop('IWXA_AGENT066_DIAGNOSTIC_CONTINUE',None)
    cmd=['powershell.exe','-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
         '-File',q.src/'tools'/'build_setup_core_windows_candidate.ps1','-CenterRoot',owner,
         '-CenterCommit',SETUP_PIN,'-ReleaseCacheRoot',q.root/'release-cache','-OutputRoot',out,
         '-PublicT3CoreRoot',CORE,'-OriginalQualifiedKernelDist',kernel,'-CompiledT3Ui',CORE/'dist',
         '-OriginalT3OwnerRoot',NATIVE,'-QualificationKernelCandidate',CANDIDATE,
         '-RequireOriginalT3','-QualificationBuildOnly']
    code,data=q.run('PROTECTED_SETUP_BUILD',cmd,env=env,report=False,timeout=9000)
    good=(code==0 and data.strip()=='AGENT067_PROTECTED_HISTORY_BUILT_UNQUALIFIED'
          and verify_receipt_preflight(out) and verify_setup_build(out,PIN,TREE,VERSION)
          and git_blob((q.src/LOCK).read_bytes())==LOCK_BLOB)
    status('PROTECTED_SETUP_BUILD','PASS' if good else 'FAIL')
    if not good:
        status('PROTECTED_SETUP_EXIT',code)
        for marker in ('private_setup_upgrade_build_scope_denied','original_t3_candidate_disposable_public_qualification_required',
            'original_t3_qualified_product_one_dist_build_failed','original_t3_g4_candidate_not_installed',
            'private_setup_native_product_package_build_failed','private_setup_core_package_build_failed'):
            if marker in data:status('PROTECTED_SETUP_REASON',marker)
        report_native_failure(out,data);q.diagnostics('PROTECTED_SETUP_BUILD',data);return False
    setup=out/'IWXA-Private-SetupCore-Candidate.exe'
    receipt=read_json(out/'logs'/'private-setup-core-build.json')
    manifest=read_json(out/'build'/'package'/'bootstrap'/'package-manifest.json')
    def candidate_identity(obj):
        return (obj.get('t3_original_kernel_candidate_artifact')==CANDIDATE and
                obj.get('t3_original_kernel_candidate_archive_sha256')==ARCHIVE_SHA and
                obj.get('t3_original_kernel_release_accepted') is False)
    if not (receipt.get('setup_bytes')==setup.stat().st_size and
            manifest.get('t3_original_one_dist_included') is True and
            manifest.get('t3_original_signer_included') is True and
            candidate_identity(manifest) and candidate_identity(receipt)):
        status('PROTECTED_ONE_DIST_IN_SETUP','FAIL');return False
    status('PROTECTED_ONE_DIST_IN_SETUP','PASS')
    delivery=Path(os.environ['RUNNER_TEMP'])/DELIVERY
    delivery.mkdir(exist_ok=False)
    envelope=delivery/('IWXA-Personal-Agent-0.6.7-protected-'+PIN[:8]+'.iwxae')
    sha,sealed=encrypt_file(setup,envelope,(CENTER/'.ci'/'agent067-unified'/'delivery-recipient.pem').read_bytes())
    meta={'version':VERSION,'source_commit':PIN,'source_tree':TREE,'setup_core_commit':SETUP_PIN,
          'workspace_knowledge':KNOWLEDGE,'native_owner':OWNER,'platform_version':'0.4.0',
          'kernel_candidate':CANDIDATE,'kernel_candidate_archive_sha256':ARCHIVE_SHA,
          'kernel_release_accepted':False,'protected_history_production_activated':False,
          'status':'BUILT_UNQUALIFIED_OWNER_PREVIEW','product_accepted':False,
          'installer_sha256':sha,'encrypted_sha256':sealed,'native_upgrade':'NOT_RUN','native_gui':'NOT_RUN',
          'original_one_dist_included':True,'original_native_owner_included':True,'source_tests':'PASS'}
    (delivery/'metadata.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
    status('PROTECTED_SETUP_SHA256',sha);status('PROTECTED_ENVELOPE_SHA256',sealed)
    return True

def main():
    token=os.environ.pop('IWXA_TEMP_READ_TOKEN','')
    root=None;good=False
    try:
        admit()
        root=Path(tempfile.mkdtemp(prefix='iwxa-agent065-protected067-',dir=os.environ['RUNNER_TEMP']))
        q=Qualification(root)
        checked=q.checkout(token,PIN,TREE);token=''
        if checked:
            py=q.venv('protectedqa',['requirements-ci.txt','qualification/modeling-preparation/requirements.txt'])
            if py is not None and step(q,'PROTECTED_ORTOOLS_QA',[py,'-m','pip','install','--disable-pip-version-check','--no-cache-dir','ortools==9.14.6206'],timeout=600):
                q.pytest('PROTECTED_CANDIDATE_REGRESSION',py,['tests/test_t3_kernel_candidate.py'],timeout=180)
                if all(q.results.values()) and original_source_checks(q,py):
                    good=build(q,py)
    except Exception:
        status('PROTECTED_INTERNAL','FAIL')
    finally:
        token=''
        if root is not None:
            clean=cleanup_private(root);status('PRIVATE_CLEANUP','PASS' if clean else 'FAIL');good=good and clean
        if not good:
            delivery=Path(os.environ['RUNNER_TEMP'])/DELIVERY
            if delivery.is_dir():shutil.rmtree(delivery,ignore_errors=True)
    status('PRODUCT_ACCEPTED','false');status('PROTECTED_PREVIEW_DELIVERY','PASS' if good else 'FAIL')
    return 0 if good else 1
if __name__=='__main__':raise SystemExit(main())
