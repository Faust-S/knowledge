"""Emit only predeclared numerical test statuses, no private traceback or values."""
import re,sys
from pathlib import Path
s=Path(sys.argv[1]).read_text(encoding='utf8',errors='replace')
if '--oracle' in sys.argv:
    m=re.search(r'\b(\d+) passed\b',s)
    print('C8_NATIVE_ORACLE_PASSED='+str(min(100,int(m.group(1))) if m else 0))
    raise SystemExit(0)
names=('producer_and_operator','legacy_producer_projection','missing_counterparty_and_zero_not_positive_evidence',
       'operator_capital_not_extra_payment','original_scope_refusals','nonempty_existential_and_separate_arms',
       'internal_entry_repeat_and_no_mutation','reject_real_and_duplicate_scope','no_rights_or_real_result')
for i,n in enumerate(names):
    m=re.search(r'^test_'+re.escape(n)+r' \([^\n]+\) \.\.\. (ok|FAIL|ERROR)$',s,re.M)
    print('C8_CHECK_'+str(i)+'='+str({'ok':1,'FAIL':2,'ERROR':3}.get(m.group(1) if m else '',0)))
