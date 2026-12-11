"""Fixed numerical statuses only. No private text or values."""
import re,sys
from pathlib import Path
s=Path(sys.argv[1]).read_text(encoding='utf8',errors='replace')
mode=sys.argv[2]
if mode=='0':
    names=('exact_three_member_integer_oracle','unbounded_aggregate_is_not_individual_gain',
           'exact_bounds_force_or_exclude_thresholds','independent_demands_not_merged_by_units',
           'native_producer_operator_same_aggregate_oracle','native_payment_timing_and_matched_demand_separate',
           'source_and_scope_mutations_fail_closed','native_multi_member_missing_opening_not_imputed')
    for i,n in enumerate(names):
        m=re.search(r'^test_'+re.escape(n)+r' \([^\n]+\) \.\.\. (ok|FAIL|ERROR)$',s,re.M)
        print('C12_CHECK_'+str(i)+'='+str({'ok':1,'FAIL':2,'ERROR':3}.get(m.group(1) if m else '',0)))
else:
    assert mode in ('cash','value','output','reachability')
    for term in ('passed','failed','error','errors'):
        m=re.search(r'\b(\d+) '+term+r'\b',s)
        print('C12_ORACLE_'+mode.upper()+'_'+term.upper()+'='+str(min(100,int(m.group(1))) if m else 0))
names=('ImportError','ModuleNotFoundError','AttributeError','TypeError','KeyError',
       'HOLD_GROUP_BOUND_SOURCE_UNQUALIFIED','HOLD_GROUP_HISTORICAL_SCOPE','HOLD_GROUP_ORIGINAL_BOUNDARY',
       'HOLD_GROUP_REVIEW_REJECTED','NEXT_GROUP_VALUE_COMPLETE_CASH_REQUIRED',
       'NEXT_GROUP_CASH_EXACT_MEMBER_BOUNDARY_REQUIRED','NEXT_GROUP_REACHABILITY_DECLARATION_INVALID',
       'NEXT_GROUP_PROVIDER_SCHEDULE_SOURCE_UNQUALIFIED','NEXT_GROUP_MILESTONE_SOURCE_UNQUALIFIED',
       'NEXT_GROUP_REACHABILITY_CASH_CONTEXT_MISMATCH','NEXT_EXTERNAL_OUTPUT_EXACT_SCOPE_REQUIRED',
       'NEXT_GROUP_SCHEDULE_EXACT_SCOPE_REQUIRED','NEXT_GROUP_SCHEDULE_ORIGINAL_PACKAGE_REQUIRED')
print('C12_REASON_MASK_'+mode.upper()+'='+str(sum(1<<i for i,n in enumerate(names) if n in s)))
