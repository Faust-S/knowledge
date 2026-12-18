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

# Only the named checks and a fixed vocabulary may appear in public CI.
perf_gates={'static_performance','linked_css_size','accessibility_full','responsive_full'}
perf_codes=set("""
ARTBAZY_STATIC_PERF_DIST_MISSING ARTBAZY_STATIC_PERF_ARGUMENTS ARTBAZY_STATIC_PERF_EMPTY_PUBLIC_SCOPE
ARTBAZY_STATIC_PERF_INITIAL_JS_EMPTY ARTBAZY_STATIC_PERF_INITIAL_JS_MISSING ARTBAZY_STATIC_PERF_INITIAL_JS_PARSE
ARTBAZY_STATIC_PERF_INITIAL_JS_URL ARTBAZY_STATIC_PERF_PDF_FONT
ARTBAZY_BROWSER_AUDIT_RESPONSIVE_LAYOUT ARTBAZY_BROWSER_AUDIT_ACCESSIBILITY_SEVERITY ARTBAZY_BROWSER_AUDIT_MATRIX
ARTBAZY_STATIC_PERF_SOURCEMAP ARTBAZY_STATIC_PERF_DEBUGGER ARTBAZY_STATIC_PERF_JSPDF_ENTRY
ARTBAZY_STATIC_PERF_INLINE_HANDLER ARTBAZY_STATIC_PERF_MODULEPRELOAD_PRIORITY ARTBAZY_STATIC_PERF_SCRIPT_PRIORITY
ARTBAZY_STATIC_PERF_JSPDF_HTML ARTBAZY_STATIC_PERF_FONT_TYPE ARTBAZY_STATIC_PERF_FONT_ORIGIN
ARTBAZY_STATIC_PERF_DUPLICATE_STYLESHEET ARTBAZY_PUBLIC_SIZE_EMPTY ARTBAZY_PUBLIC_SIZE_PAGE
ARTBAZY_PUBLIC_SIZE_HOME_MISSING ARTBAZY_PUBLIC_SIZE_SYMLINK ARTBAZY_PUBLIC_SIZE_MANIFEST
ARTBAZY_PUBLIC_SIZE_OFFLINE_CSS ARTBAZY_PUBLIC_SIZE_NO_SAVING ARTBAZY_PUBLIC_SIZE_OFFLINE_SOURCE
ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLES ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_ATTRIBUTES
ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_CONDITION ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_ASSET
ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_INLINE ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_DUPLICATE
ARTBAZY_SHARED_SITE_SHELL_PUBLIC_STYLE_ORDER ERR_MODULE_NOT_FOUND
""".split())
firefox_phases=set("ARCHIVE_EXACT_RESULT ARCHIVE_NAVIGATION ARCHIVE_OPEN ARCHIVE_READ ARCHIVE_RETURN_FILTER_AND_FOCUS ARCHIVE_SEARCH AUXILIARY_AND_MOBILE BREAK_EVEN_JOURNEY BREAK_EVEN_PENDING_NUMBERS BREAK_EVEN_SAVED_NUMBERS CALCULATION_ARCHIVE_RELOAD CALCULATION_NUMERIC_PENDING CALCULATION_NUMERIC_PREVIEW CALCULATION_NUMERIC_READBACK COMPACT_DESKTOP_SITE_RETURN CONSULTING_BROWSER DESKTOP_VIEWPORT_RESTORE DIAG04_EDIT_RELOAD DIAG04_FIRST_RELOAD DIAG04_JOURNEY ENTERPRISE_CREATE_RELOAD EXPORT_EXACT_SCOPE EXPORT_ONE_SCOPE_PREVIEW EXPORT_PHYSICAL_FILE FIREFOX_CLEAN_PROFILE FIREFOX_LOOPBACK FULL_BROWSER IMPORT_DIRECT_ROUTE IWXA_CLEAN_PROFILE_RESTORE IWXA_EXPORT_REAL_FILE IWXA_RESTORED_CALCULATION_NUMBERS IWXA_RESTORED_ENTERPRISE_NAME IWXA_RESTORED_PINNED_DISCOUNT_SOURCE IWXA_RESTORED_SAVED_DISCOUNT MOBILE_DOCUMENTS MOBILE_LAYOUT MOBILE_MENU MOBILE_NARROW_LAYOUT MOBILE_OVERVIEW MOBILE_SECTION_FOCUS MOBILE_SHARED_SHELL MOBILE_VIEWPORT_375_812 MOBILE_VIEWPORT_390_844 SAVED_DISCOUNT_ANALYTICS_AND_EXACT_RETURN T3_CORRUPTION_FAIL_CLOSED T3_INSTALL_WITH_IMPORTED_CALCULATION T3_RECOVERY_REFUSAL T3_SERVER_STOPPED_EXACT_CALCULATION_READBACK T3_SNAPSHOT_LOSS_RECOVERY_PAGE T3_VERIFIED_RECOVERY".split())
firefox_reasons=set("ANALYTICS_SCOPE_DATES AUXILIARY_NAV AssertionError BREAK_EVEN_CALC_ID BREAK_EVEN_ID_CHANGED BREAK_EVEN_WORKSPACE CABINET_LINK_MISSING CALCULATION_FIELD_COUNT CATALOG_COUNT COMPACT_DESKTOP_SITE_LINK_MISSING CalledProcessError ConnectionRefusedError DISCOUNT_COMPARISON_NUMBERS DISCOUNT_ID DISCOUNT_ID_CHANGED DISCOUNT_REPLACED_SOURCE DISCOUNT_REVISION DISCOUNT_SOURCE_ID DUPLICATE_CABINET_NAV EXPORT_CATALOG_IDENTITY EXPORT_CONFIRM_BEFORE_ACK EXPORT_CONSENT_PRESELECTED EXPORT_DIGEST_MISSING EXPORT_DUPLICATE_SCOPE EXPORT_FILENAME EXPORT_FILE_ACK_PRESELECTED EXPORT_INITIAL_SCOPE EXPORT_PACKAGE_BEFORE_CONSENT EXPORT_RECEIPT_DIGEST EXPORT_RECEIPT_SCOPE EXPORT_TARGET_DISABLED EXPORT_TARGET_SCOPE_ABSENT EXPORT_WRONG_PHYSICAL_FILE ElementClickInterceptedException ElementNotInteractableException FILTER_LOST FIREFOX_MISSING FIVE_CONSULTING_MENU_LINKS FOCUSED_PROFILE_INVALID FOCUSED_PROFILE_MISMATCH FOOTER_COPYRIGHT FileNotFoundError JavascriptException LOCAL_ORIGIN LOCAL_ROUTE LOOPBACK_DNS LOOPBACK_PROOF MOBILE_MENU MOBILE_OVERFLOW MOBILE_SIDEBAR NOT_INTEGRATED_DIST NoSuchElementException OFFER_INVENTORY OFFER_LINK OFFER_RETURN OFFER_SECTION OFFER_TITLE OPTIONAL_CONTEXT_PRESELECTED OSError PermissionError REMAINING_JOURNEY_FAILED RESEARCH_ID RESEARCH_ID_CHANGED RESEARCH_QUESTION_CHANGED ReadTimeoutError RESEARCH_QUESTION_CHANGED_AFTER_EDIT RESULT_ID RESULT_ID_CHANGED RESULT_REVISION RESULT_TITLE SAVE_FORM_INVALID SECTION_INVENTORY SHELL_INVISIBLE SessionNotCreatedException StaleElementReferenceException T3_CONSENT_PROMPT T3_CORRUPTION_SERVED T3_CORRUPTION_STATE T3_DEGRADED_STATE T3_DELETE_SNAPSHOT T3_EMERGENCY_NETWORK T3_FAULT_RESOURCE_MISSING T3_INSTALL_COMPLETE T3_OFFLINE_STATE T3_REFUSAL_INSTALLED T3_REFUSAL_STATE T3_REPAIR_STATE T3_STATUS_UNAVAILABLE T3_VERSION TimeoutException UNCLASSIFIED UnexpectedAlertPresentException VIEWPORT_CONTEXT_COUNT VIEWPORT_MEASUREMENT VIEWPORT_SIZE_MISMATCH ValueError WINDOW_MEASUREMENT WebDriverException".split())


browser_groups={'public_indexed','public_noindex','workspace'}
browser_types={'AXE','LAYOUT','OTHER_EXECUTED','EXECUTED_RUNTIME','IDENTITY','PAGE_RUNTIME','TIMEOUT','OTHER_EXCEPTION'}
browser_rules=set('MAIN_LANDMARK_COUNT aria-allowed-attr aria-hidden-focus aria-input-field-name aria-required-attr button-name color-contrast document-title duplicate-id-active heading-order html-has-lang image-alt label landmark-one-main link-in-text-block link-name nested-interactive region select-name video-caption OTHER_AXE_RULE'.split())
matrix_counts=('expected','observed','executed','axeFailures','layoutFailures','otherExecutedFailures','executionExceptions','unexpectedRows')
identity_rules={'HTTP_IDENTITY':{'STATUS','RESPONSE_URL','FINAL_URL','REDIRECT','CONTENT_TYPE'},
                'CANONICAL':{'MISSING','DUPLICATE','WRONG_HREF'},
                **{x:set() for x in ('HTML_IDENTITY','FINAL_URL','NO_RESPONSE','WORKSPACE_NOT_READY','ROBOTS')}}
def bounded(x,lo=0,hi=100000):
    return type(x) is int and lo<=x<=hi

def safe_browser_matrix(value,gate):
    check={'accessibility_full':'accessibility','responsive_full':'responsive'}.get(gate)
    if check is None or not isinstance(value,dict) or value.get('check')!=check or not all(bounded(value.get(k)) for k in matrix_counts):
        return None
    out={k:value[k] for k in matrix_counts}
    if (not 1<=out['expected'] or not out['executed']<=out['observed']<=out['expected']
            or out['observed']-out['executed']!=out['executionExceptions']
            or out['axeFailures']+out['layoutFailures']+out['otherExecutedFailures']>out['executed']
            or check=='accessibility' and out['layoutFailures']!=0 or check=='responsive' and out['axeFailures']!=0):
        return None
    rows=value.get('samples')
    total=out['axeFailures']+out['layoutFailures']+out['otherExecutedFailures']+out['executionExceptions']
    if not isinstance(rows,list) or len(rows)!=min(32,total):
        return None
    seen=set()
    safe=[]
    for r in rows:
        if not isinstance(r,dict):
            return None
        index,width,height,group,kind,rule=(r.get(k) for k in ('index','width','height','group','type','rule'))
        if (not bounded(index,1,out['expected']) or not bounded(width,1,10000) or not bounded(height,1,10000)
                or not isinstance(group,str) or group not in browser_groups or not isinstance(kind,str) or kind not in browser_types):
            return None
        if kind=='AXE':
            if check!='accessibility' or not isinstance(rule,str) or rule not in browser_rules:
                return None
        elif rule is not None or kind=='LAYOUT' and check!='responsive':
            return None
        key=(index,width,height)
        if key in seen:
            return None
        seen.add(key)
        safe.append({'index':index,'group':group,'width':width,'height':height,'type':kind,'rule':rule})
    return {'check':check,**out,'samples':safe}

def safe_browser_identity(value,gate):
    if gate not in ('accessibility_full','responsive_full') or not isinstance(value,dict):
        return None
    total,counts,rows=(value.get(k) for k in ('total','counts','first'))
    if (not bounded(total,1) or not isinstance(counts,dict) or not counts or
            not all(k in identity_rules and bounded(v,1) for k,v in counts.items()) or sum(counts.values())!=total
            or not isinstance(rows,list) or len(rows)!=min(total,12)):
        return None
    safe=[]
    for r in rows:
        if not isinstance(r,dict):
            return None
        i,group,w,h,code,reasons=(r.get(k) for k in ('index','group','width','height','code','reasons'))
        if (not bounded(i,1) or not bounded(w,1,10000) or not bounded(h,1,10000) or
                not isinstance(group,str) or group not in browser_groups or not isinstance(code,str) or code not in counts or
                not isinstance(reasons,list) or not all(isinstance(k,str) and k in identity_rules[code] for k in reasons) or
                len(reasons)!=len(set(reasons)) or code=='HTTP_IDENTITY' and not reasons or code=='CANONICAL' and len(reasons)!=1):
            return None
        safe.append({'index':i,'group':group,'width':w,'height':h,'code':code,'reasons':reasons})
    if {x['code'] for x in safe}!=set(counts):
        return None
    return {'total':total,'counts':counts,'first':safe}


def safe_gate_error(line):
    tag='ARTBAZY_GATE_DIAGNOSTIC='
    try:
        obj=json.loads(line[len(tag):])
        gate=obj.get('gate')
        if not isinstance(gate,str) or gate not in perf_gates and gate != 'firefox_journey':
            return None
        exit_code=obj.get('exit')
        if not (exit_code is None or type(exit_code) is int and 0 <= exit_code <= 255):
            return None
        signal=obj.get('signal')
        signal=signal if signal in ('SIGABRT','SIGKILL','SIGTERM','SIGSEGV') else None
        if gate == 'firefox_journey':
            ff=obj.get('firefox')
            if not isinstance(ff,dict):
                ff={}
            phase=ff.get('phase')
            reason=ff.get('reason')
            last=ff.get('lastPass')
            phase=phase if isinstance(phase,str) and phase in firefox_phases else 'FULL_BROWSER'
            reason=reason if isinstance(reason,str) and reason in firefox_reasons else 'UNCLASSIFIED'
            last=last if isinstance(last,str) and last in firefox_phases else None
            return tag+json.dumps({'gate':gate,'exit':exit_code,'signal':signal,
                                   'firefox':{'phase':phase,'reason':reason,'lastPass':last}},separators=(',',':'))
        codes=obj.get('codes',[])
        if not isinstance(codes,list):
            return None
        safe={'gate':gate,'exit':exit_code,'signal':signal,'codes':sorted({code for code in codes if isinstance(code,str) and code in perf_codes})}
        matrix=safe_browser_matrix(obj.get('browserMatrix'),gate)
        identity=safe_browser_identity(obj.get('browserIdentity'),gate)
        if matrix is not None:
            safe['browserMatrix']=matrix
        if identity is not None:
            safe['browserIdentity']=identity
        return tag+json.dumps(safe,separators=(',',':'))
    except (ValueError,TypeError,AttributeError):
        return None

def filter_lines(lines):
    progress=None
    steps=[]
    for raw in lines:
        line=raw.rstrip('\r\n')
        if len(line)>(8192 if line.startswith('ARTBAZY_GATE_DIAGNOSTIC=') else 4096):continue
        if line.startswith('ARTBAZY_PRERENDER_ERROR='):
            msg=safe_error(line)
            if msg:steps.append(msg)
        elif line.startswith('ARTBAZY_GATE_DIAGNOSTIC='):
            msg=safe_gate_error(line)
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
