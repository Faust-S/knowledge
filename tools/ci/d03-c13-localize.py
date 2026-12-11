"""Emit only bounded status codes for predeclared synthetic tests."""
import re,sys
from pathlib import Path
s=Path(sys.argv[1]).read_text(encoding='utf8',errors='replace')
names=('directed_cut_against_complete_three_owner_enumeration',
       'calendar_decomposition_against_original_extrema','positive_witness_and_no_redisclosure',
       'same_tick_credit_not_available_and_earlier_gap','uncertainty_and_inconsistent_values',
       'robust_infeasible_despite_possible_value_vector','shared_vector_all_modes_and_cost_scope',
       'existing_research_entry_model_only')
for i,n in enumerate(names):
    m=re.search(r'^test_'+re.escape(n)+r' \([^\n]+\) \.\.\. (ok|FAIL|ERROR)$',s,re.M)
    print('C13_CHECK_'+str(i)+'='+str({'ok':1,'FAIL':2,'ERROR':3}.get(m.group(1) if m else '',0)))
