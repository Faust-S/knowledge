"""Stage original protected K036 bytes using the existing deterministic
Kernel distribution ZIP convention. Never publish this unaccepted artifact.
Run only on the disposable authorized qualification runner.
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
        need(not unified, 'COMBINED_MODE')
        family = 'admin06-combined-native' if pinned_rebuild else 'k036-protected-security-archive'
        allowed = (repo == 'Faust-S/knowledge' and
                   re.fullmatch(r'refs/heads/ci/once/' + family + r'/[a-f0-9]{40}', ref))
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
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_STORED) as archive:
        for name, data in sorted(result.items()):
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    candidate = buffer.getvalue()
    need(read_archive(candidate) == result, 'ROUNDTRIP')
    need(not output.exists() and not output.is_symlink(), 'OUTPUT_EXISTS')
    output.mkdir(parents=False)
    identity_path = Path(__file__).with_name(
        'protected-k036-combined-security-candidate-identity.json' if combined_security else
        'protected-k036-unified-candidate-identity.json' if unified else 'protected-k036-candidate-identity.json')
    observed = json.loads(identity_path.read_text(encoding='utf-8')) if unified or pinned_rebuild or combined_security else None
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
    if unified or pinned_rebuild or combined_security:
        need(all(observed.get(key) == value for key, value in identity.items()), 'PINNED_REBUILD_MISMATCH')
        identity = {**observed, **({'pinnedRebuildVerified': True} if pinned_rebuild else {})}
    (output / (candidate_id + '.zip')).write_bytes(candidate)
    (output / 'CANDIDATE_ARTIFACT_IDENTITY.json').write_text(
        json.dumps(identity, indent=2) + '\n', encoding='utf-8', newline='\n')
    return identity


if __name__ == '__main__':
    try:
        args = sys.argv[1:]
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
