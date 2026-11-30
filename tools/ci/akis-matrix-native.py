"""Read-only original matrix qualification. Publish aggregate verdicts only."""
import ast
import symtable
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import stat
from pathlib import Path

SOURCE = 'theory/synthesis'
MATRIX = SOURCE + '/AKIS_CAUSAL_CONCORDANCE.json'
GUARD = SOURCE + '/verify_matrix_regeneration.py'
PROFESSIONAL = SOURCE + '/verify_p01_professional_capital.py'
GENERATOR = SOURCE + '/build_concordance.py'

class QualificationError(ValueError):
    pass

def require(ok, label):
    if not ok:
        raise QualificationError(label)

def git_bytes(root, *args):
    return subprocess.check_output(['git', '--no-optional-locks', '-C', str(root), *args], stderr=subprocess.DEVNULL)

def git(root, *args):
    return git_bytes(root,*args).decode().strip()

def verify_checkout(root, revision, label):
    """Prove exact tracked bytes even when Git clean filters report normalization drift."""
    require(git(root,'rev-parse','HEAD') == revision, 'source identity')
    print('AKIS_'+label+'_HEAD=PASS', flush=True)
    require(git(root,'rev-parse','--is-shallow-repository') == 'false', 'shallow original history')
    print('AKIS_'+label+'_HISTORY=PASS', flush=True)
    committed = {}
    for item in git_bytes(root,'ls-tree','-r','-z','--full-tree',revision).split(b'\0'):
        if not item: continue
        meta,name = item.split(b'\t',1)
        mode,kind,sha = meta.split()
        require(kind == b'blob' and mode in (b'100644', b'100755'), 'unsupported tracked kind')
        committed[name] = (mode, sha)
    index = {}
    for item in git_bytes(root,'ls-files','--stage','-z').split(b'\0'):
        if not item: continue
        meta,name = item.split(b'\t',1)
        mode,sha,stage = meta.split()
        require(stage == b'0' and name not in index,'invalid index stage')
        index[name] = (mode,sha)
    require(committed == index, 'index differs from commit')
    print('AKIS_'+label+'_INDEX=PASS', flush=True)
    mismatches = 0
    for name,(mode,sha) in committed.items():
        p = root / os.fsdecode(name)
        if not p.is_file() or p.is_symlink():
            mismatches += 1
            continue
        raw = p.read_bytes()
        actual = hashlib.sha1(f'blob {len(raw)}\0'.encode('ascii') + raw).hexdigest().encode('ascii')
        executable = bool(p.stat().st_mode & stat.S_IXUSR)
        if actual != sha or executable != (mode == b'100755'):
            mismatches += 1
    print(f'AKIS_{label}_TRACKED_BYTES={len(committed)-mismatches}/{len(committed)}', flush=True)
    require(mismatches == 0, 'tracked bytes or mode differ')
    untracked = [x for x in git_bytes(root,'ls-files','--others','-z').split(b'\0') if x]
    print(f'AKIS_{label}_UNTRACKED={len(untracked)}',flush=True)
    require(not untracked, 'untracked checkout files')
    # Status is diagnostic only; raw blobs, modes, index, and extra files above
    # are the authoritative non-destructive checks.
    reported = [x for x in git_bytes(root,'status','--porcelain','-z','--untracked-files=all').split(b'\0') if x]
    print(f'AKIS_{label}_STATUS_RECORDS={len(reported)}',flush=True)
    return len(committed)

def aggregate(name, result, keys):
    fields = []
    for key in keys:
        value = result.get(key)
        require(type(value) is int and value >= 0, 'invalid aggregate')
        fields.append(f'{key}={value}')
    print('AKIS_' + name + '_COUNTS ' + ' '.join(fields), flush=True)

def execute(root, temporary, label, script, args, expected):
    path = temporary / (label + '.log')
    with path.open('w', encoding='utf-8') as stream:
        run = subprocess.run([sys.executable, '-B', script, *args], cwd=root, stdout=stream, stderr=subprocess.STDOUT)
    try:
        report = json.loads(path.read_text(encoding='utf-8').splitlines()[-1])
        require(isinstance(report, dict) and report.get('status') in expected, 'invalid result status')
    except (ValueError, IndexError, TypeError):
        # Do not print private diagnostic strings. A script and line are enough
        # to locate a failed assertion in the authorized original repository.
        log = path.read_text(encoding='utf-8', errors='replace')
        frames = re.findall(r'File "[^"\n]*[/\\](build_concordance\.py|verify_matrix_regeneration\.py|verify_p01_professional_capital\.py)", line ([0-9]+)', log)
        if frames:
            file, line = frames[-1]
            print(f'AKIS_{label}_LOCATION={file}:{line}', flush=True)
        print(f'AKIS_{label}=FAIL exit={run.returncode}', flush=True)
        return None
    if run.returncode != 0 and label != 'REGENERATION':
        print(f'AKIS_{label}=FAIL exit={run.returncode}', flush=True)
        return None
    return report, run.returncode

def dependency_audit(root):
    """Audit global function references without confusing local names with globals."""
    source_text = (root/GENERATOR).read_text(encoding='utf-8')
    module = ast.parse(source_text)
    tables = symtable.symtable(source_text, str(root/GENERATOR), 'exec')
    defs = [n for n in module.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]
    names = {n.name for n in defs}
    require(len(names) == len(defs) == 159, 'generator definition inventory mismatch')
    require('hloc' not in names, 'retired locator retained')
    def refs(nodes):
        return {n.id for item in nodes for n in ast.walk(item)
                if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load) and n.id in names}
    def global_refs(table):
        result = {s.get_name() for s in table.get_symbols()
                  if s.is_global() and s.is_referenced() and s.get_name() in names}
        for child in table.get_children():
            result.update(global_refs(child))
        return result
    edges = {}
    lexical = {}
    children = {(t.get_name(), t.get_lineno()):t for t in tables.get_children()}
    for node in defs:
        table = children[(node.name,node.lineno)]
        header = list(node.decorator_list) + list(node.args.defaults) + [x for x in node.args.kw_defaults if x is not None]
        header += [x.annotation for x in [*node.args.posonlyargs,*node.args.args,*node.args.kwonlyargs] if x.annotation is not None]
        header += [x.annotation for x in (node.args.vararg,node.args.kwarg) if x is not None and x.annotation is not None]
        if node.returns is not None: header.append(node.returns)
        edges[node.name] = (global_refs(table) | refs(header)) - {node.name}
        lexical[node.name] = refs([node]) - {node.name}
    def closure(roots, graph):
        seen, pending = set(), list(roots)
        while pending:
            key = pending.pop()
            if key not in seen:
                seen.add(key)
                pending.extend(graph[key] - seen)
        return seen
    active = closure({'regenerate_current_matrix'},edges)
    boundaries = [i for i,node in enumerate(module.body)
        if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='S' for t in node.targets)]
    require(len(boundaries)==1, 'historical entry boundary')
    tail = [n for n in module.body[boundaries[0]:] if not isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef))]
    historical = closure(refs(tail),edges)
    outside = names - active - historical
    require(outside == {'p01_costed_allocation','p01_r_delegation_distribution'}, 'unexplained generator dependency')
    for name in sorted(outside):
        query = subprocess.run(['git','-C',str(root),'grep','-I','-l','-z','-w','-e',name,'--','*.py'],
            stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        paths = {os.fsdecode(x) for x in query.stdout.split(b'\0') if x and os.fsdecode(x)!=GENERATOR}
        require(query.returncode == 0 and bool(paths), 'unreferenced verification function')
    query = subprocess.run(['git','-C',str(root),'grep','-I','-l','-z','-w','-e','hloc','--','*.py','*.mjs','*.js','*.ts','*.tsx','*.sh','*.ps1'],
                           stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    require(query.returncode == 1 and not query.stdout, 'retired locator still referenced in code')
    verification = ast.parse((root/PROFESSIONAL).read_bytes())
    successor = next(n for n in verification.body if isinstance(n,ast.FunctionDef) and n.name=='successor_main')
    selected = set()
    for node in successor.body:
        if isinstance(node,(ast.Assign,ast.AugAssign)) and isinstance(node.value,ast.Set):
            targets = node.targets if isinstance(node,ast.Assign) else [node.target]
            if any(isinstance(t,ast.Name) and t.id in ('names','joint_names') for t in targets):
                selected.update(v.value for v in node.value.elts if isinstance(v,ast.Constant) and isinstance(v.value,str))
    require(len(selected)==88 and selected <= names, 'invalid successor extraction')
    old_missing = closure(selected,lexical)-selected
    missing = closure(selected,edges)-selected
    print(f'AKIS_DEPENDENCY_COUNTS definitions={len(defs)} current={len(active)} historical_only={len(historical-active)} outside={len(outside)}',flush=True)
    print(f'AKIS_SUCCESSOR_EXTRACTION selected={len(selected)} lexical_missing={len(old_missing)} global_missing={len(missing)}',flush=True)
    require(not missing,'missing global successor dependency')
    print('AKIS_RETIRED_LOCATOR=PASS',flush=True)
    print('AKIS_DEPENDENCY_SCOPE=PASS',flush=True)
    return True

def successor(root,tmp):
    changed = set(git(root,'diff','--name-only','e2acac00bd743f70d1d97af4435bf8ef538bbd8f', 'HEAD').splitlines())
    require(changed == {PROFESSIONAL, SOURCE+'/README.md'}, 'unexpected science changes')
    print('AKIS_QUALIFIED_GENERATOR_AND_MATRIX_PRESERVED=PASS',flush=True)
    got = execute(root,tmp,'SUCCESSOR',PROFESSIONAL,['--successor-only'],{'PASS'})
    if got is None:
        return False
    report,code = got
    require(report.get('source_mode')=='full matrix' and report.get('current_research_stages_verified')==18 and report.get('successor_continuations_verified')==18,'successor coverage mismatch')
    print('AKIS_SUCCESSOR_RESEARCH_STAGES=18/18',flush=True)
    print('AKIS_SUCCESSOR=PASS',flush=True)
    return True

def source(root, tmp):
    # The qualified baseline is immutable; only the exact roadmap status
    # projection may differ in the current matrix before the full replay.
    old = git_bytes(root, 'show', '5ff39fd55a3b0dc96c689d51ac7a5e03309bf009:'+MATRIX)
    new = (root/MATRIX).read_bytes()
    def unique_keys(pairs):
        result = {}
        for key, value in pairs:
            require(key not in result, 'duplicate source JSON key')
            result[key] = value
        return result
    def canonical(document):
        return json.dumps(document, ensure_ascii=False, sort_keys=True,
                          separators=(',', ':'), allow_nan=False).encode('utf-8')
    baseline = json.loads(old, object_pairs_hook=unique_keys)
    require(canonical(baseline) == old, 'baseline serialization drift')
    idx = baseline['active_model']['final_synthesis']
    require(idx['stages'][2]['status'] == 'IN_PROGRESS' and idx['stages'][3]['status'] == 'PENDING', 'baseline stages')
    idx['stages'][2]['status'] = 'COMPLETE'
    idx['stages'][3]['status'] = 'IN_PROGRESS'
    idx['status'] = 'MATRIX_CONSOLIDATION_IN_PROGRESS'
    idx['semantic_revision'] = 'S03_INTERNAL_MATH_COMPLETE'
    idx['s03_native_qualification'] = dict(revision='5ff39fd55a3b0dc96c689d51ac7a5e03309bf009', run_id=46467942133, attempt=2, status='PASS_FULL_REGENERATION')
    require(canonical(baseline) == new, 'non-roadmap matrix change')
    print('AKIS_QUALIFIED_BASELINE_PRESERVED=PASS', flush=True)
    got = execute(root, tmp, 'GUARD', GUARD, [], {'PASS_MATRIX_REGENERATION_GUARD'})
    if got is None:
        return False
    report, code = got
    aggregate('GUARD', report, ('checks', 'source_guard_checks', 'pinned_address_checks', 'dated_event_checks', 'json_comparison_checks', 'numeric_publication_checks', 'calibration_link_checks', 'frozen_subject_evidence_checks'))
    require(report['checks'] == 92 and report['source_guard_checks'] == 416 and report['pinned_address_checks'] == 31 and report['dated_event_checks'] == 15 and report['json_comparison_checks'] == 50 and report['numeric_publication_checks'] == 15 and report['calibration_link_checks'] == 27 and report['frozen_subject_evidence_checks'] == 20, 'guard coverage mismatch')
    print('AKIS_GUARD=PASS', flush=True)
    got = execute(root, tmp, 'SOURCE_INDEX', GUARD, ['--source-only'], {'PASS_MATRIX_SOURCE_INDEX'})
    if got is None:
        return False
    report, code = got
    aggregate('SOURCE_INDEX', report, ('primary_sources', 'pinned_rows', 'structural_checks'))
    aggregate('PINNED_ADDRESSES', report['pinned_addresses'], ('line', 'paragraph', 'json_pointer', 'formula_numbers'))
    require(report['primary_sources'] == 26 and report['pinned_rows'] == 332, 'source coverage mismatch')
    require(report['pinned_addresses'] == {'line':150,'paragraph':136,'json_pointer':46,'formula_numbers':115}, 'address coverage mismatch')
    require(report['coverage'] == {'formulas':115,'groups':6,'modes':{'C':34,'F':10,'H':10,'I':43,'S':18},'designs':6}, 'formula coverage mismatch')
    print('AKIS_SOURCE_INDEX=PASS', flush=True)
    return dependency_audit(root)

def projections(root, tmp):
    tasks = [
        ('FOUNDATIONS','--s03-only','PASS_S03_LOCAL_IDENTITIES'),
        ('CASH','--s03-cash-only','PASS_S03_DATED_CASH_PROJECTIONS'),
        ('PRODUCT','--s03-product-only','PASS_S03_PRODUCT_CAPITAL_PROJECTIONS'),
        ('PROFESSIONAL','--s03-professional-only','PASS_S03_PROFESSIONAL_COST_PROJECTIONS'),
        ('GUARANTEES','--s03-guarantees-only','PASS_S03_GUARANTEE_PROJECTIONS'),
        ('INVESTMENT','--s03-investment-only','PASS_S03_INVESTMENT_PROJECTIONS'),
    ]
    failed = []
    for label, flag, expected in tasks:
        print('AKIS_'+label+'=STARTED', flush=True)
        got = execute(root, tmp, label, PROFESSIONAL, [flag], {expected})
        if got is None:
            failed.append(label)
        else:
            report, code = got
            print('AKIS_'+label+'=PASS', flush=True)
    print('AKIS_PROJECTIONS_PASSED='+str(len(tasks)-len(failed))+'/'+str(len(tasks)), flush=True)
    return not failed

def localize_difference(root, report):
    """Numeric addresses in the existing document; no private paths or values."""
    data = json.loads((root/MATRIX).read_bytes())
    addresses = {}
    def walk(value, path):
        addresses[path] = len(addresses)
        if isinstance(value, dict):
            for key in sorted(value):
                walk(value[key], path+'/'+key.replace('~','~0').replace('/','~1'))
        elif isinstance(value, list):
            for i, item in enumerate(value):
                walk(item, path+'/'+str(i))
    walk(data, '')
    print('AKIS_DIAGNOSTIC_NODES='+str(len(addresses)), flush=True)
    kinds = {'type_changed','changed','added','removed'}
    for group in ('historical','active','active_index'):
        entries = report['samples'][group]
        require(len(entries) <= 24, 'invalid diagnostic count')
        for entry in entries:
            path, kind = entry['path'], entry['change']
            require(kind in kinds and type(path) is str, 'invalid diagnostic sample')
            missing = 0
            while path not in addresses:
                require('/' in path, 'invalid diagnostic address')
                path = path.rsplit('/',1)[0]
                missing += 1
            print(f'AKIS_DIFF_LOCATOR={group}:{addresses[path]}:{missing}:{kind}', flush=True)

def regeneration(root, tmp):
    print('AKIS_FULL_REGENERATION=STARTED', flush=True)
    got = execute(root, tmp, 'REGENERATION', GENERATOR, ['--theory-only','--check'], {'IDENTICAL','HISTORICAL_DRIFT','ACTIVE_DRIFT','SERIALIZATION_DRIFT'})
    if got is None:
        return False
    report, code = got
    counts = report['change_counts']
    require(set(counts) == {'historical','active','active_index'}, 'comparison categories mismatch')
    aggregate('REGENERATION_DIFF', counts, ('historical','active','active_index'))
    aggregate('PYTHON_OBJECT_DIFF', report['python_change_counts'], ('historical','active','active_index'))
    require(type(report.get('semantic_equal')) is bool and type(report.get('byte_equal')) is bool, 'invalid comparison equality')
    digest_equal = report['previous_sha256'] == report['candidate_sha256']
    print('AKIS_JSON_DIGEST_EQUAL='+('PASS' if digest_equal else 'FAIL'), flush=True)
    print('AKIS_JSON_BYTES_EQUAL='+('PASS' if report['byte_equal'] else 'FAIL'), flush=True)
    require(not report['byte_equal'] or (report['semantic_equal'] and digest_equal), 'inconsistent byte comparison')
    print('AKIS_REGENERATION_COMPARISON='+report['status'], flush=True)
    ok = code == 0 and report['status'] == 'IDENTICAL' and report['semantic_equal'] and report['byte_equal'] and digest_equal and not any(counts.values())
    print('AKIS_FULL_REGENERATION='+('PASS' if ok else 'FAIL'), flush=True)
    if not ok: localize_difference(root, report)
    return ok

def main():
    root = Path(sys.argv[1]).resolve()
    revision, phase = sys.argv[2:]
    require(re.fullmatch('[0-9a-f]{40}', revision) is not None, 'bad pin')
    verify_checkout(root, revision, 'BEFORE')
    original = hashlib.sha256((root/MATRIX).read_bytes()).digest()
    print('AKIS_SOURCE_IDENTITY=PASS', flush=True)
    result = False
    try:
        with tempfile.TemporaryDirectory(prefix='akis-native-', dir=os.environ['RUNNER_TEMP']) as tmp:
            result = {'source':source,'projections':projections,'successor':successor,'regeneration':regeneration}[phase](root,Path(tmp))
    finally:
        unchanged = original == hashlib.sha256((root/MATRIX).read_bytes()).digest()
        try:
            verify_checkout(root, revision, 'AFTER')
        except (ValueError, OSError, subprocess.CalledProcessError):
            unchanged = False
        print('AKIS_ORIGINAL_UNCHANGED='+('PASS' if unchanged else 'FAIL'), flush=True)
    return 0 if result and unchanged else 1

if __name__ == '__main__':
    try:
        sys.exit(main())
    except QualificationError as error:
        print('AKIS_HARNESS=FAIL '+str(error), flush=True)
        sys.exit(1)
    except (ValueError, KeyError, TypeError, OSError, subprocess.CalledProcessError, AssertionError) as error:
        print('AKIS_HARNESS=FAIL '+type(error).__name__, flush=True)
        sys.exit(1)
