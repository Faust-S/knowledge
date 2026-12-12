"""Stage original protected K036 bytes using the existing deterministic
Kernel distribution ZIP convention. Candidate staging remains confined to
its authorized disposable qualification runner. Local restoration is
limited to the exact component already accepted on 2026-12-09; it neither
accepts a new release nor grants writes or publishes an archive.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import stat
import sys
import zipfile
from pathlib import Path

BASE_ID = 'iwxa-kernel-k036-same-store-history-20261019-qualified.1'
CANDIDATE_ID = 'iwxa-kernel-k036-protected-history-20261129-candidate.1'
SOURCE_PIN = '0ef367272ce58d9f72d1126ed291590a0a3e45e2'
BASE_SHA = '7075b8b9590ef1283e34ecb3c21dd9d1b7342697287e1aa150cd4f4a60860b68'
RUNTIME = '_iwxa/runtime/0.3.6/runtime.js'
VALIDATOR = '_iwxa/validator.js'
BASE_FILES = {
    '_iwxa/loader.js': 'f38f9e716dab71b37b41d74864a55f69d064eacb85ed8a43adbd234376f30126',
    VALIDATOR: '457fee8f254eb061b9184c5bfcaeb31a3348c8f8b9fc9eee4755eb6bab16eba9',
    '_iwxa/current.json': '862e003a1b932e7ba20fa06a950404b4c565258e80c77365902b8e718847ee13',
    RUNTIME: 'e1737245aba309e900203b458087ca07cb08d9ccc89901754e1122cbc9a01e78',
}
MAX_BYTES = 64 * 1024 * 1024
COMBINED_SECURITY_ID = 'iwxa-kernel-k036-protected-history-20261204-candidate.3'
COMBINED_SECURITY_RUNTIME_SHA = '0428bdfeade544f3c962cb2913f3c48c98f1069b4928130a2bd225afa80c823e'
COMBINED_SECURITY_SOURCE_PIN = '2a85af7bb28c84eba3e2a69f4191707d3347c107'
COMBINED_SECURITY_DEPENDENCY_SOURCE = 'd055952b2fb56371dcf36559187d2afb9b70db89'


def need(ok, code):
    if not ok:
        raise ValueError('PROTECTED_K036_ARCHIVE_' + code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_archive(raw):
    files = {}
    seen = set()
    total = 0
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        members = archive.infolist()
        need(0 < len(members) <= 4096, 'MEMBER_COUNT')
        for item in members:
            name = item.filename
            clean = name[:-1] if item.is_dir() else name
            parts = clean.split('/')
            need(clean and '\\' not in clean and ':' not in clean and '\x00' not in clean
                 and all(part not in ('', '.', '..') for part in parts), 'PATH')
            key = clean.casefold()
            need(key not in seen, 'DUPLICATE')
            seen.add(key)
            mode = stat.S_IFMT(item.external_attr >> 16)
            need(mode in (0, stat.S_IFDIR if item.is_dir() else stat.S_IFREG), 'TYPE')
            if item.is_dir():
                need(item.file_size == 0, 'DIRECTORY')
                continue
            total += item.file_size
            need(total <= MAX_BYTES and not item.flag_bits & 1, 'LIMIT')
            files[name] = archive.read(item)
            need(len(files[name]) == item.file_size, 'SIZE')
    keys = {name.casefold() for name in files}
    for name in files:
        parts = name.casefold().split('/')
        need(not any('/'.join(parts[:i]) in keys for i in range(1, len(parts))), 'COLLISION')
    return files


def build_files(root):
    need(root.is_dir() and not root.is_symlink(), 'DIST')
    files = {}
    for name in BASE_FILES:
        path = root / name
        need(path.is_file() and not path.is_symlink()
             and path.resolve().is_relative_to(root.resolve())
             and path.stat().st_size <= MAX_BYTES, 'FILE')
        files[name] = path.read_bytes()
    return files


def encode_archive(files):
    # One deterministic codec, shared with the unchanged candidate stage.
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_STORED) as archive:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    candidate = buffer.getvalue()
    need(read_archive(candidate) == files, 'ROUNDTRIP')
    return candidate


def plain_local_path(path):
    # A local restore must not follow links or Windows junctions anywhere
    # in its input/output ancestry. The output parent must already exist.
    path = Path(os.path.abspath(path))
    for part in (path, *path.parents):
        try:
            st = part.lstat()
        except FileNotFoundError:
            continue
        need(not stat.S_ISLNK(st.st_mode)
             and not getattr(st, 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0),
             'LOCAL_PATH_LINK')
    return path


def restore_accepted_combined(first, second, output):
    """Restore only the previously accepted exact four-file component.
    This is a byte recovery operation, not an owner acceptance or D4.
    """
    need(not os.environ.get('GITHUB_ACTIONS')
         and not os.environ.get('RUNNER_ENVIRONMENT'), 'LOCAL_OWNER_REQUIRED')
    first, second, output = map(plain_local_path, (first, second, output))
    core = Path(__file__).resolve().parents[1]
    repo = core.parents[1]
    need(first.is_dir() and second.is_dir()
         and not first.samefile(second)
         and not first.is_relative_to(second) and not second.is_relative_to(first),
         'INDEPENDENT_BUILD_ROOTS')
    need(output.name == COMBINED_SECURITY_ID + '.zip' and output.parent.is_dir()
         and not output.is_relative_to(repo)
         and not output.is_relative_to(first) and not output.is_relative_to(second)
         and not output.exists(), 'LOCAL_OUTPUT_PATH')
    registry = json.loads((core / 'src/factory2/products/domain-completion/qualified-kernel-artifact.json').read_text(encoding='utf-8'))
    decision = json.loads((core / 'docs/K036_COMBINED_PROTECTED_COMPONENT_ACCEPTANCE_2026_12_09.json').read_text(encoding='utf-8'))
    rows = [row for row in registry['artifacts'] if row.get('artifactId') == COMBINED_SECURITY_ID]
    need(registry['schema'] == 'IWXA_T2_QUALIFIED_KERNEL_ARTIFACT_PINS_V1' and len(rows) == 1,
         'ACCEPTED_REGISTRY_REQUIRED')
    accepted = rows[0]
    need(decision.get('schema') == 'IWXA_K036_COMPONENT_ENGINEERING_ACCEPTANCE_V1'
         and decision.get('scope') == 'EXACT_KERNEL_COMPONENT_ONLY'
         and decision.get('artifactId') == COMBINED_SECURITY_ID
         and decision.get('sourceCommit') == COMBINED_SECURITY_SOURCE_PIN
         and decision.get('dependencySourceCommit') == COMBINED_SECURITY_DEPENDENCY_SOURCE
         and decision.get('productAccepted') is False and decision.get('publicationAuthorized') is False,
         'COMPONENT_DECISION_REQUIRED')
    for row in (accepted, decision):
        need(row.get('releaseAccepted') is True and row.get('productionActivation') is False
             and row.get('kernel') == '0.3.6' and row.get('contract') == '1.3.0'
             and row.get('sourceTreeSha256') == '55d0d23ce6dcaeebc6a08ca7ecf0233d057f25cb75c637a33a59bb6e3afef68e'
             and row.get('archiveSha256') == 'fe04ed17c7f7caf3354e3e576224b8693df2df699e22b83e30643c665375365e',
             'ACCEPTED_COMPONENT_IDENTITY')
    expected = {**BASE_FILES, RUNTIME: COMBINED_SECURITY_RUNTIME_SHA}
    need(len(accepted['files']) == len(expected)
         and accepted['files'] == decision['files']
         and {row['path']: row['sha256'] for row in accepted['files']} == expected,
         'ACCEPTED_COMPONENT_FILES')
    for root in (first, second):
        for name in expected:
            plain_local_path(root / name)
    a, b = build_files(first), build_files(second)
    need(a == b, 'INDEPENDENT_BUILD_MISMATCH')
    need({name: sha(data) for name, data in a.items()} == expected, 'ACCEPTED_FILE_DIGEST')
    raw = encode_archive(a)
    need(len(raw) == decision['bytes'] == 1655637
         and sha(raw) == accepted['archiveSha256'], 'ACCEPTED_ARCHIVE_DIGEST')
    # Never overwrite an existing archive or leave a failed partial output.
    created = False
    try:
        with output.open('xb') as handle:
            created = True
            handle.write(raw)
        need(sha(output.read_bytes()) == accepted['archiveSha256'], 'LOCAL_READBACK')
    except BaseException:
        if created:
            output.unlink(missing_ok=True)
        raise
    return dict(status='RESTORED_EXACT_ACCEPTED_COMPONENT', artifactId=COMBINED_SECURITY_ID,
                archiveSha256=accepted['archiveSha256'], bytes=len(raw), fileCount=len(a),
                productionActivation=False, productAccepted=False, publicationAuthorized=False)


def stage(base_archive, first, second, output, *, pinned_rebuild=False, unified=False, combined_security=False):
    # Admission belongs to the exact source-controlled public CI request.
    # No local developer or private Actions build may stage an unaccepted Kernel.
    # The existing full Agent protected-history qualification already
    # admits this exact candidate in the original One Dist and Setup
    # selectors. Use its real CI context, not an environment impersonation.
    repo, ref = os.environ.get('GITHUB_REPOSITORY'), os.environ.get('GITHUB_REF', '')
    allowed = ((repo in ('Faust-S/knowledge', 'Faust-S/Center') and
                re.fullmatch(r'refs/heads/ci/once/kernel-protected-history-candidate/[a-f0-9]{40}', ref)) or
               (repo == 'Faust-S/Center' and
                re.fullmatch(r'refs/heads/ci/once/agent067-protected-history/[a-f0-9]{40}', ref)))
    if combined_security:
        need(not unified and not pinned_rebuild, 'COMBINED_MODE')
        allowed = (repo == 'Faust-S/knowledge' and
                   re.fullmatch(r'refs/heads/ci/once/k036-protected-security-archive/[a-f0-9]{40}', ref))
    need(os.environ.get('GITHUB_ACTIONS') == 'true'
         and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted' and allowed,
         'DISPOSABLE_RUNNER')
    need(base_archive.is_file() and not base_archive.is_symlink()
         and base_archive.stat().st_size <= MAX_BYTES, 'BASE_FILE')
    raw = base_archive.read_bytes()
    need(sha(raw) == BASE_SHA, 'BASE_DIGEST')
    base = read_archive(raw)
    need(all(name in base and sha(base[name]) == digest
             for name, digest in BASE_FILES.items()), 'BASE_FILES')
    a = build_files(first)
    if not pinned_rebuild:
        need(a == build_files(second), 'INDEPENDENT_BUILD_MISMATCH')
    else:
        need(second is None, 'REBUILD_ARGS')
    changed = {name for name, data in a.items() if data != base[name]}
    need(RUNTIME in changed and changed <= {RUNTIME, VALIDATOR}, 'CHANGE_SCOPE')
    if combined_security:
        need(set(base) == set(BASE_FILES) and changed == {RUNTIME}, 'COMBINED_INVENTORY')
        need(sha(a[RUNTIME]) == COMBINED_SECURITY_RUNTIME_SHA, 'COMBINED_OBSERVED_RUNTIME_MISMATCH')
    result = {**base, **a}
    candidate = encode_archive(result)
    need(not output.exists() and not output.is_symlink(), 'OUTPUT_EXISTS')
    output.mkdir(parents=False)
    identity_path = Path(__file__).with_name(
        'protected-k036-unified-candidate-identity.json' if unified else 'protected-k036-candidate-identity.json')
    observed = json.loads(identity_path.read_text(encoding='utf-8')) if unified or pinned_rebuild else None
    candidate_id = 'iwxa-kernel-k036-protected-history-20261129-candidate.2' if unified else CANDIDATE_ID
    source_pin = '2a85af7bb28c84eba3e2a69f4191707d3347c107' if unified else SOURCE_PIN
    identity = {
        'schema': 'IWXA_T2_KERNEL_CANDIDATE_ARCHIVE/1',
        'artifactId': candidate_id, 'baseQualifiedArtifactId': BASE_ID,
        'status': 'SOURCE_AND_BUILD_PASS_CANDIDATE_UNACCEPTED',
        'kernel': '0.3.6', 'contract': '1.3.0',
        'releaseAccepted': False, 'productionActivation': False,
        'sourceCommit': source_pin, 'baseArchiveSha256': BASE_SHA,
        'archiveSha256': sha(candidate), 'fileCount': len(result),
        'independentBuildCount': 2, 'changedFiles': sorted(changed),
        'files': [{'path': name, 'sha256': sha(data)} for name, data in a.items()],
    }
    if combined_security:
        candidate_id = COMBINED_SECURITY_ID
        identity.update(artifactId=candidate_id, sourceCommit=COMBINED_SECURITY_SOURCE_PIN,
                        dependencySourceCommit=COMBINED_SECURITY_DEPENDENCY_SOURCE,
                        priorSourceQualificationRun=47329201071)
    if unified or pinned_rebuild:
        need(all(observed.get(key) == value for key, value in identity.items()), 'PINNED_REBUILD_MISMATCH')
        identity = {**observed, **({'pinnedRebuildVerified': True} if pinned_rebuild else {})}
    (output / (candidate_id + '.zip')).write_bytes(candidate)
    (output / 'CANDIDATE_ARTIFACT_IDENTITY.json').write_text(
        json.dumps(identity, indent=2) + '\n', encoding='utf-8', newline='\n')
    return identity


if __name__ == '__main__':
    try:
        args = sys.argv[1:]
        if args and args[0] == '--restore-accepted-combined':
            need(len(args) == 4, 'ARGS')
            result = restore_accepted_combined(*map(Path, args[1:]))
            print(json.dumps(result, separators=(',', ':')))
            raise SystemExit(0)
        combined_security = bool(args and args[0] == '--combined-security')
        unified = bool(args and args[0] == '--unified')
        if unified or combined_security:
            args = args[1:]
        need(len(args) == 4, 'ARGS')
        if args[0] == '--rebuild':
            base, built, out = map(Path, args[1:])
            result = stage(base, built, None, out, pinned_rebuild=True, unified=unified,
                           combined_security=combined_security)
        else:
            result = stage(*map(Path, args), unified=unified, combined_security=combined_security)
        print(json.dumps(result, separators=(',', ':')))
    except Exception as exc:
        code = str(exc)
        print(code if code.startswith('PROTECTED_K036_ARCHIVE_')
              and code.isascii() and code.replace('_', '').isalnum()
              else 'PROTECTED_K036_ARCHIVE_FAILED')
        raise SystemExit(1)
