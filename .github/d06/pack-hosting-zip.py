"""Pack only a verified hosting dist, without publishing private bytes."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import zipfile

REQUIRED = {
    'index.html', '404.html', '.htaccess', 't3-offline-manifest.json',
    't3-app-manifest.json', 'workspace/index.html',
    'workspace/exchange/index.html', 'workspace/lifecycle/index.html',
    '_iwxa/runtime/0.3.6/runtime.js',
}


def check(ok, code):
    if not ok:
        raise ValueError('D06_HOSTING_ZIP_' + code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def pack(root, snapshot, output):
    root, snapshot, output = map(Path, (root, snapshot, output))
    check(root.is_dir() and not root.is_symlink(), 'ROOT')
    root = root.resolve(strict=True)
    output = output.parent.resolve(strict=True) / output.name
    check(not output.is_relative_to(root) and not output.exists()
          and not output.is_symlink(), 'OUTPUT')
    expected = {}
    for row in json.loads(snapshot.read_text(encoding='utf-8')):
        name, digest = row['path'], row['sha256']
        check(isinstance(name, str) and bool(name) and '\\' not in name
              and '\x00' not in name and ':' not in name
              and all(p not in ('', '.', '..', '.git', 'node_modules')
                      and not p.startswith('.env') for p in name.split('/')),
              'PATH')
        check(name not in expected and re.fullmatch(r'[0-9a-f]{64}', digest),
              'SNAPSHOT')
        expected[name] = digest
    check(REQUIRED <= set(expected), 'REQUIRED')

    actual = set()
    for directory, folders, names in os.walk(root, followlinks=False):
        for name in folders:
            path = Path(directory) / name
            check(not path.is_symlink() and path.is_dir(), 'DIRECTORY')
        for name in names:
            path = Path(directory) / name
            check(not path.is_symlink() and path.is_file(), 'FILE')
            actual.add(path.relative_to(root).as_posix())
    check(actual == set(expected), 'INVENTORY')

    created = False
    try:
        with output.open('xb') as target:
            created = True
            with zipfile.ZipFile(target, 'w', compression=zipfile.ZIP_DEFLATED,
                                 compresslevel=9) as archive:
                for name in sorted(expected):
                    data = (root / name).read_bytes()
                    check(sha(data) == expected[name], 'SOURCE_HASH')
                    info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                    info.create_system = 3
                    info.external_attr = 0o100644 << 16
                    archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED,
                                     compresslevel=9)
        with zipfile.ZipFile(output, 'r') as archive:
            check(archive.namelist() == sorted(expected), 'ZIP_INVENTORY')
            for name in archive.namelist():
                check(sha(archive.read(name)) == expected[name], 'ZIP_HASH')
        with output.open('rb') as source:
            digest = hashlib.file_digest(source, 'sha256').hexdigest()
        return len(expected), output.stat().st_size, digest
    except BaseException:
        if created:
            output.unlink(missing_ok=True)
        raise


if __name__ == '__main__':
    check(len(sys.argv) == 4, 'USAGE')
    count, size, digest = pack(*sys.argv[1:])
    print('D06_HOSTING_ZIP_FILES=' + str(count))
    print('D06_HOSTING_ZIP_BYTES=' + str(size))
    print('D06_HOSTING_ZIP_SHA256=' + digest)
    print('D06_HOSTING_ZIP_READBACK=PASS')
