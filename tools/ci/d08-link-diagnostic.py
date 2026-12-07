"""Print only bounded diagnostic categories from a private link audit."""
import re
import sys
from collections import Counter
from pathlib import Path
text = Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace")
total = re.search(r"\[check:links\] FAILED with (\d+) issue", text)
print("D08_LINKS_ISSUE_COUNT=" + (total[1] if total else "UNKNOWN"))
known = {"choose-model", "money-limit", "russian-opening", "enterprise-directions", "enterprise-transition", "opening-first-offer", "enterprise-domain-work", "enterprise-domain-alternative", "launch-offer"}
counts = Counter()
for line in text.splitlines():
    if not line.startswith("  - ") or " -> " not in line:
        continue
    source, error = line[4:].split(" -> ", 1)
    origin = "GUIDE" if source.startswith("/instructions/") else "HOST" if source.startswith("/workspace/") else "PUBLIC"
    if error.startswith("missing anchor "):
        dest = error.rsplit("#", 1)[-1]
        code = dest.upper().replace("-", "_") if dest in known else "OTHER_ANCHOR"
    elif error.startswith("missing "):
        code = "MISSING_RESOURCE"
    elif error in {"INVALID_URL", "UNSAFE_LINK_SCHEME", "INVALID_URL_ENCODING", "NON_CANONICAL_PATH", "outside publication"}:
        code = error.upper().replace(" ", "_")
    else:
        code = "OTHER"
    counts[(origin, code)] += 1
for (origin, code), count in sorted(counts.items()):
    print(f"D08_LINKS_REASON={origin}_{code}:{count}")
