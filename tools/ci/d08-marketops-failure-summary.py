import hashlib
import re
import sys
from pathlib import Path


def digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def summarize(text, name, status):
    text = re.sub(r'\x1b\[[0-9;]*m', '', text)
    out = ['D08_'+name+'='+('PASS' if status == '0' else 'FAIL')]
    for key in ('tests', 'pass', 'fail', 'cancelled', 'skipped'):
        values = re.findall(r'^# '+key+r' ([0-9]+)\s*$', text, re.M)
        if values:
            out.append('D08_'+name+'_'+key.upper()+'='+values[-1])
    if name == 'PASSPORT':
        # Only machine-readable counts, fixed error tokens and fixture hashes.
        patterns = (
            r'D08_BUSINESS_PROJECT_SCHEMA=[0-9]+/[0-9]+',
            r'D08_BUSINESS_PROJECT_SCHEMA_FIXTURE_GENERATION=FAIL',
            r'D08_BUSINESS_PROJECT_SCHEMA_FIXTURE_CODE=(?:MARKETOPS_[A-Z0-9_]{1,100}|OTHER)',
            r'D08_BUSINESS_PROJECT_SCHEMA_MISMATCH=[a-f0-9]{64} expected=(?:valid|invalid) errors=[0-9]+',
        )
        out.extend(line for line in text.splitlines() if any(re.fullmatch(p, line) for p in patterns))
    if name == 'ROUTE_TREE':
        patterns = (
            r'D08_ROUTE_TREE_PARSE_FILES=[0-9]{1,6}',
            r'D08_ROUTE_TREE_PARSE_ERROR path_sha256=[a-f0-9]{64} line=[0-9]{1,8} column=[0-9]{1,8} reason=(?:UnexpectedToken|MissingSemicolon|VarRedeclaration|DuplicateExport|InvalidLhs|UnterminatedJsxContent|MissingClosingTagElement|MissingClosingTagFragment|UnterminatedString|UnterminatedTemplate|ImportOutsideModule|InvalidOrMissingExponent|InvalidDigit|OTHER)',
            r'D08_ROUTE_TREE_FAILURE_KIND=(?:TRANSFORM|DUPLICATE_ROUTE|ROOT_ROUTE|ROUTE_DECLARATION|FILESYSTEM_PERMISSION|FILESYSTEM_MISSING|SYNTAX|STACK_LIMIT|OTHER)',
            r'D08_ROUTE_TREE_FAILURE_PATH_SHA256=[a-f0-9]{64}',
        )
        # These fixed-format values contain no private paths or source text.
        out.extend(line for line in text.splitlines() if any(re.fullmatch(p, line) for p in patterns))
    if name == 'DIST':
        issue = r'(?:INDEX_SCOPE|INDEX_TERMS|INDEX_PHASE|INDEX_NAVIGATION|TERM_IDENTITY|TERM_TITLE|TERM_DEFINITION|TERM_EXPLANATION|TERM_EXAMPLE|TERM_BOUNDARY|TERM_FORMULA|TERM_ALIASES|TERM_TOPIC|TERM_RELATED|TERM_TOOL|TERM_SCENARIO|TERM_APPLICATION|TERM_SOURCES|TERM_SOURCE_LINK|TERM_LEGAL_CONTEXT|TERM_CANONICAL|DOCUMENT_UNAVAILABLE)'
        patterns = (
            r'D08_GLOSSARY_PUBLICATION=PASS terms=[0-9]{1,6} topics=[0-9]{1,4}',
            r'D08_REFERENCE_PROJECTION=PASS files=[0-9]{1,6} glossary=[0-9]{1,6} partners=[0-9]{1,6} bytes=[0-9]{1,10} maxShardBytes=[0-9]{1,10}',
            r'D08_GLOSSARY_DOCUMENT_FAILURE path_sha256=[a-f0-9]{64} codes=' + issue + r'(?:,' + issue + r'){0,21}',
        )
        out.extend(line for line in text.splitlines() if any(re.fullmatch(p, line) for p in patterns))
    if name == 'ORIGINAL_T3_ENDPOINTS':
        out.extend(line for line in text.splitlines() if re.fullmatch(
            r'D08_ORIGINAL_T3_ENDPOINT_READBACK=PASS files=2 checks=28', line))
    if name == 'HOSTING_HEADERS':
        codes = r'(?:HTACCESS_MISSING|INDEXES_NOT_DISABLED|INDEXES_ENABLED|SPA_FALLBACK|DIRECTORY_INDEX|ERROR_DOCUMENT|MUTABLE_CACHE|MUTABLE_REVALIDATION|DOCUMENT_MISSING|DOCUMENT_INDEXABLE|DOCUMENT_HEADING|DOCUMENT_CONTENT|DOCUMENT_NAVIGATION|T3_CONTROLLER_IDENTITY|UNEXPECTED_T3_CONTROLLER|DOCUMENT_EXECUTABLE)'
        out.extend(line for line in text.splitlines() if line == 'D08_HOSTING_DOCUMENT_STATIC=PASS' or re.fullmatch(r'D08_HOSTING_HEADER_FAILURE='+codes,line))
    if name == 'PUBLIC_QUERY_AUDIT':
        fields = ('publicFiles','sharedFiles','bootstrapHits','otherPublicHits','sharedHits','rootDependencyRefs','queryInternalRefs','externalPackageRefs')
        pattern = r'D08_PUBLIC_QUERY_CENSUS=\{' + ','.join('"'+field+r'":[0-9]{1,6}' for field in fields) + r'\}'
        out.extend(line for line in text.splitlines() if re.fullmatch(pattern,line))
    if name == 'LOCAL_ENDPOINTS':
        families = r'(?:ORIGINAL_T3_CONTROL|ORIGINAL_T3_WORKER|PUBLIC_VENDOR|HOST_MAIN|HOST_PROFILE|HOST_ASSISTANT|HOST_OTHER|KERNEL|HTML|DATA|PUBLIC_JS|OTHER)'
        patterns = (
            r'D08_LOCAL_ENDPOINT_COUNTS files=[0-9]{1,6} failed_files=[0-9]{1,6} hits=[0-9]{1,9} exact_t3=[0-2]',
            r'D08_LOCAL_ENDPOINT_FAILURE path_sha256=[a-f0-9]{64} content_sha256=[a-f0-9]{64} family='+families+r' hits=[0-9]{1,9}',
        )
        out.extend(line for line in text.splitlines() if any(re.fullmatch(pattern,line) for pattern in patterns))
    if status == '0':
        if name == 'ROUTE_TREE' and 'D08_ROUTE_TREE_REQUIRED_ROUTES=PASS' in text.splitlines():
            out.append('D08_ROUTE_TREE_REQUIRED_ROUTES=PASS')
        return out
    out.append('D08_'+name+'_EXIT='+status)
    if name in ('ROUTE_TREE', 'TYPES'):
        # Fixed diagnostic labels only: never publish private compiler messages.
        categories = {
            'D08_ROUTE_TREE_GENERATION_FAILED': 'ROUTE_TREE_GENERATION',
            'D08_ROUTE_TREE_GENERATOR_FAILED': 'GENERATOR_EXECUTION',
            'D08_ROUTE_TREE_SOURCE_PARSE_FAILED': 'SOURCE_PARSE',
            'D08_ROUTE_TREE_REQUIRED_ROUTE_MISSING': 'REQUIRED_ROUTE_MISSING',
            'D08_ROUTE_TREE_REQUIRED_IMPORT_MISSING': 'REQUIRED_IMPORT_MISSING',
            'JavaScript heap out of memory': 'V8_HEAP_EXHAUSTED',
            'Reached heap limit': 'V8_HEAP_EXHAUSTED',
            'Allocation failed': 'V8_ALLOCATION_FAILED',
            'SIGKILL': 'PROCESS_KILLED',
            'Killed': 'PROCESS_KILLED',
            'EADDRINUSE': 'ADDRESS_IN_USE',
            'ERR_MODULE_NOT_FOUND': 'MODULE_NOT_FOUND',
            'ERR_PACKAGE_PATH_NOT_EXPORTED': 'PACKAGE_EXPORT',
            'EACCES': 'ACCESS_DENIED',
            'ENOENT': 'FILE_NOT_FOUND',
            'EAGAIN': 'RESOURCE_UNAVAILABLE',
            'Maximum call stack size exceeded': 'STACK_LIMIT',
            'Cannot find module': 'MODULE_NOT_FOUND',
            'UnhandledPromiseRejection': 'UNHANDLED_REJECTION',
        }
        for category in sorted(set(v for k,v in categories.items() if k in text)):
            out.append('D08_'+name+'_DIAGNOSTIC='+category)
    rows = list(re.finditer(r'(?m)^([ \t]*)not ok ([0-9]+) - ([^\r\n]+)\r?\n[ \t]+---\s*$', text))
    for row in rows[:30]:
        # Only the structured TAP failure metadata, never error messages,
        # assertions, source text, file names, or the actual test title.
        end = re.search(r'(?m)^'+re.escape(row.group(1))+r'[ \t]+\.\.\.\s*$', text[row.end():])
        block = text[row.end():row.end()+end.start()] if end else ''
        title = row.group(3).strip()
        loc = re.search(r"(?m)^\s*location:\s*['\"]?(?:file://)?[^\r\n]*?/(tests/[A-Za-z0-9_./-]+\.(?:mjs|js|ts|mts)):(\d+):(\d+)", block)
        fields = ['D08_'+name+'_FAILED_TAP='+row.group(2), 'title_sha256='+digest(title)]
        if loc:
            fields += ['file_sha256='+digest(loc.group(1)), 'line='+loc.group(2), 'column='+loc.group(3)]
        code = re.search(r"(?m)^\s*code:\s*['\"]?(ERR_ASSERTION|ERR_MODULE_NOT_FOUND|ERR_REQUIRE_ESM|ERR_TEST_FAILURE|ERR_TEST_TIMEOUT|ENOENT|EACCES|EPERM|EAI_AGAIN|ENOTFOUND|ECONNRESET|ENOMEM|ETIMEDOUT)['\"]?\s*$", block)
        if code:
            fields.append('code='+code.group(1))
        # Emit only fixed diagnostic categories, never the original message.
        known = {
            'React is not defined': 'JSX_REACT_REFERENCE',
            'MARKETOPS_OFFER_EXTERNAL_TARGET': 'OFFER_EXTERNAL_TARGET',
            'MARKETOPS_D05_ROUTE_TARGET': 'D05_ROUTE_TARGET',
            'MARKETOPS_DOMAIN_ALTERNATIVE_MONTH_REQUIRED': 'STRATEGY_MONTH_REQUIRED',
            'MARKETOPS_DOMAIN_ALTERNATIVE_TARGET_UNAVAILABLE': 'STRATEGY_TARGET_UNAVAILABLE',
        }
        for phrase, category in known.items():
            if phrase in block:
                fields.append('diagnostic='+category)
        out.append(' '.join(fields))
    # Existing allowlisted error codes, but omit successful extractor notices.
    codes = sorted(set(re.findall(r'\b(?:TS[0-9]{4}|D08_T3_[A-Z0-9_]+|MARKETOPS_T2_[A-Z0-9_]+|ERR_MODULE_NOT_FOUND|ERR_REQUIRE_ESM|EAI_AGAIN|ENOTFOUND|ECONNRESET|ENOMEM|ETIMEDOUT)\b', text)) - {'MARKETOPS_T2_ZIP_EXTRACT_FALLBACK'})
    if codes:
        out.append('D08_'+name+'_CODES='+','.join(codes[:30]))
    for path, line, column, code in re.findall(r'(?m)^((?:src|t2-site-module)/[A-Za-z0-9_./$-]+)\(([0-9]+),([0-9]+)\): error (TS[0-9]+):', text)[:30]:
        out.append('D08_TYPES_LOCATION_SHA256='+digest(path)+':'+line+':'+column+':'+code)
    return out


if __name__ == '__main__':
    p, name, status = sys.argv[1:]
    for line in summarize(Path(p).read_text(errors='replace'), name, status):
        print(line)
