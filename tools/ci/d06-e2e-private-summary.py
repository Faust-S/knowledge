"""Bounded Playwright report summary. No path, title, stack, attachment or message leaves CI."""
import hashlib, json, re, sys
from pathlib import Path

path=Path(sys.argv[1])
code=int(sys.argv[2])
if not path.is_file():
    print("D06_E2E_REPORT=MISSING")
    sys.exit(1)
try:
    report=json.loads(path.read_text())
except (OSError, ValueError):
    print("D06_E2E_REPORT=INVALID")
    sys.exit(1)
stats=report.get("stats",{})
for key in ("expected","unexpected","flaky","skipped"):
    v=stats.get(key)
    if type(v) is int and v>=0:
        print("D06_E2E_COUNT="+key.upper()+":"+str(v))
kinds={
    "ASSERT_EXPECT": r"\bexpect\(",
    "TIMEOUT": r"timeout|timed out",
    "STRICT_MODE": r"strict mode violation",
    "DETACHED": r"detached|not attached",
    "INTERCEPTED": r"intercepts pointer events",
    "TARGET_CLOSED": r"target.*closed|page.*closed",
    "NETWORK": r"ERR_CONNECTION|ECONNREFUSED|net::ERR_",
    "MISSING_BROWSER": r"executable doesn't exist|browserType.launch",
    "SCREENSHOT": r"toHaveScreenshot",
    "NAVIGATION": r"page.goto|navigation",
    "VISIBILITY": r"toBeVisible|not visible|hidden",
    "TEXT": r"toHaveText|toContainText|getByText",
    "LOCATOR": r"locator\.|getByRole|getByTestId",
}
ordinal=0
failures=0
def classify(message):
    hits=[k for k,v in kinds.items() if re.search(v,message,re.I)]
    return ",".join(hits) if hits else "OTHER"

def walk(suite):
    global ordinal,failures
    for spec in suite.get("specs",[]):
        for test in spec.get("tests",[]):
            ordinal+=1
            if test.get("status") not in ("unexpected","flaky"):
                continue
            failures+=1
            file=str(spec.get("file") or suite.get("file") or "")
            digest=hashlib.sha256(file.encode()).hexdigest()
            line=spec.get("line",0)
            col=spec.get("column",0)
            project=test.get("projectName")
            if project not in ("desktop","mobile"): project="OTHER"
            if type(line) is not int or line<0: line=0
            if type(col) is not int or col<0: col=0
            msgs=[]
            for result in test.get("results",[]):
                for e in result.get("errors",[]):
                    if isinstance(e,dict): msgs.append(str(e.get("message","")))
                e=result.get("error")
                if isinstance(e,dict): msgs.append(str(e.get("message","")))
            if failures<=100:
                print(f"D06_E2E_FAILURE={ordinal}:{digest}:{line}:{col}:{project}:{classify(' '.join(msgs))}")
                # Only numeric coordinates in the exact spec itself.
                coords=set()
                for result in test.get("results",[]):
                    errors=list(result.get("errors",[]))
                    if isinstance(result.get("error"),dict): errors.append(result["error"])
                    for err in errors:
                        if not isinstance(err,dict): continue
                        loc=err.get("location") or {}
                        if isinstance(loc,dict) and str(loc.get("file","")).endswith(file) and type(loc.get("line")) is int and type(loc.get("column")) is int:
                            coords.add((loc["line"],loc["column"]))
                        for match in re.finditer(re.escape(Path(file).name)+r":(\d+):(\d+)",str(err.get("stack",""))):
                            coords.add(tuple(map(int,match.groups())))
                for l,c in sorted(coords)[:8]:
                    if l>0 and c>0: print(f"D06_E2E_ASSERTION_COORD={ordinal}:{digest}:{l}:{c}")

    for child in suite.get("suites",[]): walk(child)

for suite in report.get("suites",[]): walk(suite)
for i,e in enumerate(report.get("errors",[])[:20],1):
    if isinstance(e,dict): print(f"D06_E2E_GLOBAL_ERROR={i}:{classify(str(e.get('message','')))}")
print(f"D06_E2E_DISCOVERED={ordinal}")
print(f"D06_E2E_UNEXPECTED_OR_FLAKY={failures}")
print(f"D06_E2E_PROCESS_EXIT={code}")
if ordinal==0 or (code==0 and (failures or stats.get("unexpected",0) or stats.get("flaky",0) or report.get("errors"))):
    sys.exit(1)
print("D06_E2E_SUMMARY=PASS")
