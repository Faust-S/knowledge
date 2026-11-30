#!/usr/bin/env python3
"""One authorized private branch; native GitHub REST permissions, no force."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

REPO = 'Faust-S/komplektovod.ru'
BRANCH = 'test/2026-11-25-d06-t3-production-inputs-ready'
BASE = 'be7e994af3aba9837d6ee2c3ce17373e47dd1cdc'
SITE = 'd0233f462f36a9c6458b41a436c94bda43fe515e'
STEM = 'qualification/delivery/komplektovod-t3-0.4.0-d0233f46'
PREFLIGHT = STEM + '.preflight.json'
ZIP = STEM + '.zip'
RECEIPT = STEM + '.json'

class Denied(Exception):
    pass

def require(ok, code):
    if not ok:
        raise Denied(code)

def encode(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':')) + '\n').encode()

def sha(data):
    return hashlib.sha256(data).hexdigest()

def blob_sha(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()

def git_id(value):
    require(isinstance(value, str) and re.fullmatch('[0-9a-f]{40}', value), 'INVALID_GIT_ID')
    return value

class GitHub:
    def __init__(self):
        require(bool(os.environ.get('GH_TOKEN')), 'TOKEN_MISSING')
    def __call__(self, method, suffix='', body=None):
        require(method in {'GET', 'POST', 'PATCH'}, 'METHOD')
        env = dict(os.environ)
        for key in ['GH_DEBUG', 'GIT_TRACE', 'GIT_TRACE_CURL', 'GIT_CURL_VERBOSE', 'GH_ENTERPRISE_TOKEN']:
            env.pop(key, None)
        env['GH_HOST'] = 'github.com'
        env['GH_PROMPT_DISABLED'] = '1'
        args = ['gh', 'api', '--hostname', 'github.com', '--method', method,
                '-H', 'Accept: application/vnd.github+json',
                '-H', 'X-GitHub-Api-Version: 2022-11-28', 'repos/' + REPO + suffix]
        if body is not None:
            args += ['--input', '-']
        try:
            result = subprocess.run(args, input=encode(body) if body is not None else b'',
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    env=env, timeout=180, check=False)
        except (OSError, subprocess.TimeoutExpired):
            raise Denied('API_UNAVAILABLE') from None
        if result.returncode:
            error = result.stderr.decode('utf-8', errors='replace')
            status = re.search(r'HTTP (401|403|404|409|422|429|5[0-9]{2})\b', error)
            raise Denied('API_HTTP_' + status.group(1) if status else 'API_ERROR')
        try:
            return json.loads(result.stdout)
        except (ValueError, UnicodeError):
            raise Denied('API_RESPONSE') from None

class Retention:
    def __init__(self, api, run):
        self.api = api
        self.run = int(run)
        require(self.run > 0, 'RUN_ID')
    def check(self):
        repo = self.api('GET')
        require(repo.get('full_name') == REPO and repo.get('private') is True and
                repo.get('archived') is False and repo.get('disabled') is False, 'REPOSITORY_SCOPE')
        require(repo.get('permissions', {}).get('push') is True, 'PERMISSION')
        branch = self.api('GET', '/branches/' + BRANCH)
        require(branch.get('name') == BRANCH and branch.get('protected') is False, 'BRANCH_POLICY')
    def head(self):
        ref = self.api('GET', '/git/ref/heads/' + BRANCH)
        require(ref.get('ref') == 'refs/heads/' + BRANCH, 'REF_SCOPE')
        return git_id(ref['object']['sha'])
    def tree(self, head):
        return git_id(self.api('GET', '/git/commits/' + git_id(head))['tree']['sha'])
    def get_tree(self, tree):
        data = self.api('GET', '/git/trees/' + git_id(tree) + '?recursive=1')
        require(data.get('truncated') is False, 'TREE_TRUNCATED')
        return {x['path']: x['sha'] for x in data['tree'] if x['type'] == 'blob'}
    def read_blob(self, expected):
        value = self.api('GET', '/git/blobs/' + git_id(expected))
        require(value.get('encoding') == 'base64' and value.get('sha') == expected, 'BLOB_RESPONSE')
        data = base64.b64decode(''.join(value['content'].split()), validate=True)
        require(blob_sha(data) == expected, 'BLOB_HASH')
        return data
    def commit(self, expected, additions, message):
        self.check()
        require(self.head() == expected, 'HEAD_CHANGED')
        tree = self.tree(expected)
        before = self.get_tree(tree)
        require(not set(additions) & set(before), 'OUTPUT_EXISTS')
        require(set(additions) <= {PREFLIGHT, ZIP, RECEIPT}, 'PATH_SCOPE')
        entries = []
        for path, data in sorted(additions.items()):
            require(len(data) <= 90 * 1024 * 1024, 'BLOB_SIZE')
            expected_blob = blob_sha(data)
            response = self.api('POST', '/git/blobs', {'encoding': 'base64', 'content': base64.b64encode(data).decode()})
            require(response.get('sha') == expected_blob, 'CREATE_BLOB_HASH')
            require(self.read_blob(expected_blob) == data, 'REMOTE_BLOB_READBACK')
            entries.append({'path': path, 'mode': '100644', 'type': 'blob', 'sha': expected_blob})
        new_tree = git_id(self.api('POST', '/git/trees', {'base_tree': tree, 'tree': entries})['sha'])
        after = self.get_tree(new_tree)
        require(after == {**before, **{x['path']: x['sha'] for x in entries}}, 'TREE_DELTA')
        new_head = git_id(self.api('POST', '/git/commits', {'message': message + ' [skip ci]',
                        'tree': new_tree, 'parents': [expected]})['sha'])
        commit = self.api('GET', '/git/commits/' + new_head)
        require(commit['tree']['sha'] == new_tree and [x['sha'] for x in commit['parents']] == [expected], 'COMMIT_DELTA')
        self.check()
        require(self.head() == expected, 'HEAD_CHANGED')
        updated = self.api('PATCH', '/git/refs/heads/' + BRANCH, {'sha': new_head, 'force': False})
        require(updated.get('ref') == 'refs/heads/' + BRANCH and updated['object']['sha'] == new_head, 'REF_READBACK')
        require(self.head() == new_head, 'REMOTE_HEAD_READBACK')
        return new_head
    def preflight(self):
        receipt = {'schema': 'D06_PRIVATE_DELIVERY_PREFLIGHT/1', 'run': self.run, 'site': SITE,
                   'base': BASE, 'branch': BRANCH, 'state': 'API_WRITE_PREFLIGHT'}
        return self.commit(BASE, {PREFLIGHT: encode(receipt)}, 'D06: verify authorized private archive retention')
    def publish(self, expected, archive, receipt):
        require(self.head() == expected, 'HEAD_CHANGED')
        commit = self.api('GET', '/git/commits/' + git_id(expected))
        require([x['sha'] for x in commit['parents']] == [BASE], 'PREFLIGHT_PARENT')
        tree = self.get_tree(self.tree(expected))
        proof = json.loads(self.read_blob(tree[PREFLIGHT]))
        require(proof == {'schema': 'D06_PRIVATE_DELIVERY_PREFLIGHT/1', 'run': self.run, 'site': SITE,
                          'base': BASE, 'branch': BRANCH, 'state': 'API_WRITE_PREFLIGHT'}, 'PREFLIGHT_IDENTITY')
        record = json.loads(receipt)
        require(record.get('site_commit') == SITE and record.get('archive_sha256') == sha(archive) and
                record.get('archive_bytes') == len(archive) and record.get('files') == 310 and
                record.get('byte_readback') == 'PASS' and record.get('product_accepted') is False and
                record.get('archive_delivery_run') == self.run and record.get('archive') == ZIP.split('/')[-1], 'PACKAGE_RECEIPT')
        return self.commit(expected, {ZIP: archive, RECEIPT: receipt}, 'D06: retain qualified hosting archive')

def main():
    try:
        mode = sys.argv[1]
        require(os.environ.get('GITHUB_REPOSITORY') == 'Faust-S/knowledge' and
                os.environ.get('GITHUB_RUN_ATTEMPT') == '1', 'RUN_SCOPE')
        r = Retention(GitHub(), os.environ['GITHUB_RUN_ID'])
        if mode == 'preflight' and len(sys.argv) == 3:
            p = r.preflight()
            with Path(sys.argv[2]).open('x') as f:
                f.write(p + '\n')
            print('D06_DELIVERY_REST_PREFLIGHT=PASS')
        elif mode == 'publish' and len(sys.argv) == 5:
            p = r.publish(Path(sys.argv[2]).read_text().strip(), Path(sys.argv[3]).read_bytes(), Path(sys.argv[4]).read_bytes())
            print('D06_DELIVERY_RETAINED_COMMIT=' + p)
            print('D06_DELIVERY_REST_RETAINED=PASS')
        else:
            raise Denied('USAGE')
    except Denied as e:
        print('D06_DELIVERY_REST=' + str(e), file=sys.stderr)
        return 1
    except Exception:
        print('D06_DELIVERY_REST=UNCLASSIFIED', file=sys.stderr)
        return 1
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
