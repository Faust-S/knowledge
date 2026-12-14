"""Bounded transport of an already verified public model; no training or private data."""
import argparse
import hashlib
import json
import pathlib
import shutil
import tempfile

PART_BYTES = 32 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def digest(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def record(p):
    require(p.is_file() and not p.is_symlink(), 'not regular file')
    return {'bytes': p.stat().st_size, 'sha256': digest(p)}


def split_file(source, target, expected, size=PART_BYTES):
    require(0 < size <= PART_BYTES and target.is_dir(), 'part size or target')
    require(record(source) == expected, 'source mismatch')
    items = []
    total = 0
    h = hashlib.sha256()
    with source.open('rb') as f:
        while True:
            b = f.read(size)
            if not b:
                break
            name = f'weight-{len(items):03d}.bin'
            p = target / name
            with p.open('xb') as dest:
                dest.write(b)
            r = {'name': name, 'offset': total, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
            require(record(p) == {k: r[k] for k in ('bytes', 'sha256')}, 'part write')
            items.append(r)
            total += len(b)
            h.update(b)
    require(items and {'bytes': total, 'sha256': h.hexdigest()} == expected, 'full split identity')
    return {'part_bytes': size, 'weight': expected, 'parts': items}


def join_file(index, source, target):
    size = index['part_bytes']
    expected = index['weight']
    items = index['parts']
    require(type(size) is int and 0 < size <= PART_BYTES and items, 'invalid index')
    require(not target.exists(), 'target exists')
    total = 0
    h = hashlib.sha256()
    with tempfile.TemporaryDirectory(prefix='join-', dir=target.parent) as td:
        stage = pathlib.Path(td) / 'weight'
        with stage.open('xb') as f:
            for i, r in enumerate(items):
                name = f'weight-{i:03d}.bin'
                require(set(r) == {'name', 'offset', 'bytes', 'sha256'} and r['name'] == name and r['offset'] == total, 'part order')
                require(type(r['bytes']) is int and 0 < r['bytes'] <= size and (i == len(items)-1 or r['bytes'] == size), 'part length')
                p = source / name
                require(record(p) == {k: r[k] for k in ('bytes', 'sha256')}, 'part identity')
                b = p.read_bytes()
                f.write(b)
                h.update(b)
                total += len(b)
        require({'bytes': total, 'sha256': h.hexdigest()} == expected and record(stage) == expected, 'joined identity')
        stage.rename(target)


def package(checkpoint, destination):
    # Reuse the public acquisition verifier from its original repository path.
    import sys
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'public-batch-cohesion'))
    from acquire_verified import load_manifest, verify_payload, MODEL, REV, WEIGHT
    ref = load_manifest()
    actual = json.loads((checkpoint / 'manifest.json').read_text())
    provenance = json.loads((checkpoint / 'modelscope-provenance.json').read_text())
    require(actual['model'] == MODEL and actual['revision'] == REV and actual['license'] == 'apache-2.0', 'model identity')
    require(set(actual['files']) == set(ref['files']) and provenance['actual_manifest'] == actual, 'manifest identity')
    require(all(actual['files'][n] == ref['files'][n] for n in ref['files'] if n != 'README.md'), 'original file identity')
    require(actual['files']['model.safetensors'] == {'bytes': 988097824, 'sha256': WEIGHT}, 'weight identity')
    verify_payload(checkpoint / 'snapshot', actual['files'])
    require(not destination.exists(), 'destination exists')
    with tempfile.TemporaryDirectory(prefix='deliver-', dir=destination.parent) as td:
        stage = pathlib.Path(td) / 'delivery';stage.mkdir()
        meta = stage / 'metadata';meta.mkdir();snapshot = meta / 'snapshot';snapshot.mkdir()
        parts = stage / 'parts';parts.mkdir()
        for n, v in actual['files'].items():
            if n == 'model.safetensors':
                continue
            shutil.copyfile(checkpoint / 'snapshot' / n, snapshot / n)
            require(record(snapshot / n) == v, 'metadata identity')
        for n in ('manifest.json', 'modelscope-provenance.json'):
            shutil.copyfile(checkpoint / n, meta / n)
        index = split_file(checkpoint / 'snapshot' / 'model.safetensors', parts, actual['files']['model.safetensors'])
        require(len(index['parts']) == 30, 'expected part count')
        index.update({'schema': 'public-checkpoint-delivery-v1', 'model': MODEL, 'revision': REV, 'license': 'apache-2.0', 'files': actual['files']})
        (meta / 'delivery.json').write_text(json.dumps(index, indent=2, sort_keys=True)+'\n')
        stage.rename(destination)
    print('PUBLIC_DELIVERY_PREPARED', json.dumps(index, sort_keys=True), flush=True)


def self_test():
    checks = 0
    with tempfile.TemporaryDirectory() as td:
        p = pathlib.Path(td); src = p / 'source'; src.write_bytes(bytes(range(256))*17+b'end')
        parts = p / 'parts';parts.mkdir()
        ix = split_file(src, parts, record(src), 1024)
        require(len(ix['parts']) == 5, 'fixture geometry');checks += 1
        dst = p / 'joined';join_file(ix, parts, dst);require(dst.read_bytes() == src.read_bytes(), 'fixture roundtrip');checks += 1
        dst.unlink()
        for tag in ('order','offset','length','name','weight','corrupt','missing','symlink'):
            bad = json.loads(json.dumps(ix));part = parts / 'weight-000.bin';original = part.read_bytes()
            if tag == 'order':bad['parts'].reverse()
            if tag == 'offset':bad['parts'][0]['offset'] = 1
            if tag == 'length':bad['parts'][0]['bytes'] = 1023
            if tag == 'name':bad['parts'][0]['name'] = '../source'
            if tag == 'weight':bad['weight']['sha256'] = '0'*64
            if tag == 'corrupt':part.write_bytes(b'x'*len(original))
            if tag == 'missing':part.unlink()
            if tag == 'symlink':part.unlink();part.symlink_to(src)
            try:join_file(bad, parts, dst)
            except RuntimeError:require(not dst.exists(), 'partial target');checks += 1
            else:raise RuntimeError('accepted '+tag)
            if part.exists() or part.is_symlink():part.unlink()
            part.write_bytes(original)
        join_file(ix, parts, dst);require(record(dst) == record(src), 'restored fixture');checks += 1
    print('PUBLIC_DELIVERY_FIXTURES', checks, flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser();p.add_argument('mode', choices=['check','package','join']);p.add_argument('paths', nargs='*', type=pathlib.Path);a = p.parse_args()
    if a.mode == 'check':require(not a.paths, 'check arguments');self_test()
    elif a.mode == 'package':require(len(a.paths) == 2, 'package arguments');package(*a.paths)
    else:require(len(a.paths) == 3, 'join arguments');join_file(json.loads(a.paths[0].read_text()), a.paths[1], a.paths[2])
