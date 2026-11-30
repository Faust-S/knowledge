"""Public CI receipt: fixed vocabulary and tracked blob IDs only.
No source snippets, private messages, URLs, environment values or log uploads.
"""
import json, os, re, subprocess
from pathlib import Path

def classify(log):
    s=re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', log)
    patterns={
        'NATIVE_BINDING': r'cannot find native binding|failed to load native binding|cannot load native binding|ERR_DLOPEN_FAILED|invalid ELF header|GLIBC_[0-9.]+.*not found',
        'MODULE_NOT_FOUND': r'ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|cannot find package|cannot find module',
        'UNRESOLVED_IMPORT': r'UNRESOLVED_IMPORT|could not resolve|failed to resolve import|failed to resolve entry|rollup failed to resolve',
        'MISSING_EXPORT': r'MISSING_EXPORT|is not exported by|does not provide an export|no matching export',
        'PARSE_ERROR': r'PARSE_ERROR|parse failed|unexpected token|unexpected end of|expected .{0,25} but found|syntax error|SyntaxError',
        'PLUGIN_ERROR': r'PLUGIN_ERROR|error in plugin|error during build|\[plugin [a-z0-9:_-]+\]',
        'CONFIG_LOAD': r'failed to load config|CONFIG_LOAD_FAILED',
        'NODE_VERSION': r'Vite requires Node\.js|requires a Node\.js version|unsupported engine|EBADENGINE',
        'MEMORY_LIMIT': r'heap out of memory|allocation failed|JavaScript heap|out of memory|OOMKilled|SIGKILL|\bKilled\b',
        'RESOURCE_LIMIT': r'ENOSPC|EMFILE|EAGAIN|ENOMEM|resource temporarily unavailable',
        'PERMISSION': r'EACCES|EPERM|permission denied',
        'TIMEOUT': r'ETIMEDOUT|timed out|SIGTERM|EXIT_124',
        'SSR_REFERENCE': r'ReferenceError|window is not defined|document is not defined|navigator is not defined|localStorage is not defined',
        'SSR_TYPE': r'TypeError|cannot read properties of|is not a function|is not iterable',
        'PRERENDER_FAILURE': r'prerender(?:ing)? (?:failed|error)|failed to prerender|error prerendering|PrerenderError',
        'HTTP_FAILURE': r'ECONNREFUSED|EADDRINUSE|ECONNRESET|ENOTFOUND|fetch failed|socket hang up',
        'ROUTE_GENERATION': r'route tree.*(?:failed|error)|failed to generate route|duplicate route|conflicting route',
        'REACT_HOOK': r'invalid hook call|rendered more hooks|rendered fewer hooks',
        'ASSERTION': r'AssertionError|ERR_ASSERTION',
        'RANGE': r'RangeError|maximum call stack size exceeded|invalid string length',
        'NPM_SCRIPT': r'missing script|could not determine executable|command not found',
    }
    return s,sorted(k for k,p in patterns.items() if re.search(p,s,re.I))

def main():
    root=Path(os.environ['RUNNER_TEMP'])
    site=Path(os.environ['GITHUB_WORKSPACE'])/'private/site'
    tree=subprocess.check_output(['git','-C',str(site),'ls-tree','-rz','HEAD']).split(b'\0')
    blobs={}
    for raw in tree:
        if not raw: continue
        meta,path=raw.split(b'\t',1)
        try: p=path.decode('utf-8')
        except UnicodeDecodeError: continue
        if p.startswith(('src/','scripts/','t2-site-module/')) or p in ('vite.config.ts','package.json','tsconfig.json','bun.lock'):
            blobs[p]=meta.split()[2].decode('ascii')
    pkgs=('vite','rolldown','@rolldown/binding-linux-x64-gnu','@rolldown/binding-linux-x64-musl','lightningcss','lightningcss-linux-x64-gnu','@tailwindcss/oxide','@tailwindcss/oxide-linux-x64-gnu','@tailwindcss/vite','@lovable.dev/vite-tanstack-config','@tanstack/react-start','@tanstack/start-plugin-core','@tanstack/router-plugin','@tanstack/react-router','@vitejs/plugin-react','nitro','esbuild','@esbuild/linux-x64','tsx','typescript','react','react-dom','zod','ajv','semver')
    for name in ('platform','baseline','kernel-support','host','t3-build','http-audit'):
        p=root/('d07-'+name+'.log')
        if not p.exists(): continue
        s,categories=classify(p.read_text(encoding='utf-8',errors='replace'))
        if not re.search(r'D07_PUBLIC_BUILD_STEP_FAIL=|D07_BUILD_[A-Z]+_WORKER_FAILED|(?:Error|Exception)(?:\s*\[[A-Z0-9_]+\])?:|error during build|failed to build|\bSIGKILL\b|\bKilled\b',s,re.I):
            continue
        for cat in categories: print('D07_COMPILER_CATEGORY='+name+':'+cat)
        for m in re.finditer(r'D07_PUBLIC_BUILD_STEP_FAIL=(generate:sitemap|generate:prerender-routes|quality:gate:pre|build:app|flatten:dist|prerender|quality:gate:post):EXIT_(\d+|UNKNOWN):SIGNAL_(SIG[A-Z0-9]+|NONE)',s):
            print('D07_PUBLIC_FAILURE='+':'.join(m.groups()))
        for m in re.finditer(r'\bD07_BUILD_(SITE|HOST|KERNEL)_WORKER_FAILED\b',s):
            print('D07_BUILD_FAILED_WORKER='+m[1])
        for c in sorted(set(re.findall(r'\b(?:error TS[0-9]{4}|ERR_[A-Z0-9_]+|MODULE_NOT_FOUND|MISSING_EXPORT|UNRESOLVED_IMPORT|PLUGIN_ERROR|PARSE_ERROR)\b',s)))[:30]:
            print('D07_COMPILER_CODE='+name+':'+c)
        # Only error-context windows, not routine filenames in the build inventory.
        lines=s.splitlines()
        indices=set()
        for i,line in enumerate(lines):
            if re.search(r'error during build|error \[[A-Z_]+\]|(?:Error|Exception)(?:\s*\[[A-Z0-9_]+\])?:|cannot find |could not resolve|failed to resolve|not exported by|unexpected token|parse error|failed to prerender|prerender.*(?:failed|error)|\[plugin |(?:^|\s)error:',line,re.I):
                indices.update(range(max(0,i-1),min(len(lines),i+17)))
        refs=set(); dep_hits=set(); tags=set()
        for i in sorted(indices):
            line=lines[i]
            for match in re.finditer(r'(?<![A-Za-z0-9_$.-])((?:src/|scripts/|t2-site-module/)[A-Za-z0-9_.$/@-]+(?:\.tsx?|\.mjs|\.mts|\.json|\.css)|vite\.config\.ts)(?::(\d+)(?::(\d+))?)?',line):
                file=match[1]
                if file in blobs:
                    refs.add((blobs[file],int(match[2] or 0),int(match[3] or 0)))
            for pkg in pkgs:
                if re.search(r'(?<![A-Za-z0-9_@/-])'+re.escape(pkg)+r'(?![A-Za-z0-9_/-])',line):
                    dep_hits.add(pkg)
            for tag in ('vite:react-babel','vite:react-swc','vite:css','vite:import-analysis','vite:build-import-analysis','vite:resolve','vite:esbuild','vite:oxc','vite:json','tanstack-start','tanstack-router','@tailwindcss/vite:generate:build','rolldown','lightningcss'):
                if tag in line: tags.add(tag)
        for blob,line,col in sorted(refs)[:25]: print('D07_COMPILER_SOURCE='+name+':'+blob+':'+str(line)+':'+str(col))
        for dep in sorted(dep_hits): print('D07_COMPILER_DEPENDENCY='+name+':'+dep)
        for tag in sorted(tags): print('D07_COMPILER_PLUGIN='+name+':'+tag)
        for n in sorted(set(re.findall(r'(?:status(?:Code)?|HTTP)[ :="]+([45][0-9]{2})\b',s)))[:8]:
            print('D07_COMPILER_HTTP_STATUS='+name+':'+n)

if __name__=='__main__':
    if '--self-test' in __import__('sys').argv:
        fixtures=[
          ('Error: Cannot find native binding. ERR_DLOPEN_FAILED','NATIVE_BINDING'),
          ('error [MISSING_EXPORT] does not provide an export','MISSING_EXPORT'),
          ('Error: ReferenceError: document is not defined','SSR_REFERENCE'),
          ('error during build: failed to resolve import','UNRESOLVED_IMPORT'),
          ('FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory','MEMORY_LIMIT'),
          ('Error: failed to prerender','PRERENDER_FAILURE'),
          ('Error: Cannot find package "private-example"','MODULE_NOT_FOUND'),
          ('\x1b[31mSyntaxError: Unexpected token\x1b[0m','PARSE_ERROR'),
        ]
        for msg,kind in fixtures: assert kind in classify(msg)[1]
        assert classify('D07_METHOD_HOST_REVIEW_REQUIRED=1000\nD07_CANONICAL_MODULE_STAGED=PASS')[1]==[]
        print('D07_COMPILER_DIAGNOSTIC_SELFTEST=9/9')
    else:
        main()
