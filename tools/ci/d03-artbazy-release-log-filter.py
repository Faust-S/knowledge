"""Emit only fixed markers from a private ArtBazy release log."""
import json
from pathlib import Path
import re
import sys

simple=re.compile(
    r'^(?:PUBLIC_SHELL_STYLES_PREFLIGHT=PASS|ARTBAZY_KERNEL_PREFLIGHT=PASS|'
    r'ARTBAZY_BUILD_PHASE=[A-Z_]+:(?:RUNNING|PASS|FAIL)|'
    r'ARTBAZY_BUILD_PHASE_EXIT=[A-Z_]+:(?:\d{1,3}|UNKNOWN):(?:SIG[A-Z0-9]+|NONE)|'
    r'ARTBAZY_RELEASE_GATE=[a-z0-9_]+:(?:RUNNING|PASS|FAIL)|'
    r'ARTBAZY_PRERENDER_PHASE=[A-Z_]+|'
    r'ARTBAZY_RENDER_SMOKE route=/(?:diagnostiki/nachalnaya-diagnostika-biznesa|tools/contribution-margin|uslugi/ii)?/? result=(?:OK|FAIL) codes=[A-Z_,]+|'
    r'PRERENDER_PROGRESS completed=\d{1,6} total=\d{1,6} ok=\d{1,6} fail=\d{1,6} workers=[1-4])$'
)
category=set("TRANSFORM MISSING_EXPORT MODULE_RESOLUTION NODE_ENGINE BROWSER_LAUNCH BROWSER_TIMEOUT LINKED_STYLES EVIDENCE PORT FILESYSTEM".split())
def safe_error(line):
    tag='ARTBAZY_PRERENDER_ERROR='
    try:
        obj=json.loads(line[len(tag):])
        code=obj.get('code','')
        # Never publish a raw error message, file path, arbitrary route or stack.
        if not isinstance(code,str) or not re.fullmatch(r'[A-Z][A-Z0-9_]{0,79}',code):
            code='UNKNOWN'
        return tag+json.dumps({'code':code,'categories':[x for x in obj.get('categories',[]) if isinstance(x,str) and x in category][:10]},separators=(',',':'))
    except (ValueError,TypeError,AttributeError):
        return None

def filter_lines(lines):
    progress=None
    steps=[]
    for raw in lines:
        line=raw.rstrip('\r\n')
        if len(line)>4096:continue
        if line.startswith('ARTBAZY_PRERENDER_ERROR='):
            msg=safe_error(line)
            if msg:steps.append(msg)
        elif simple.fullmatch(line):
            if line.startswith('PRERENDER_PROGRESS=') or line.startswith('PRERENDER_PROGRESS '):
                progress=line
            else:
                steps.append(line)
    return steps[-100:]+([progress] if progress else [])

if __name__=='__main__':
    with Path(sys.argv[1]).open(encoding='utf-8',errors='replace') as source:
        for row in filter_lines(source):print(row)
