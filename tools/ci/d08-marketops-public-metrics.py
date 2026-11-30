"""Publish only fixed labels and numeric public frontend measurements."""
import json
import sys
from pathlib import Path

METRIC_FIELDS = {"chunks", "bytes", "gzipBytes", "fullCatalog", "catalogIndex"}
ROUTES = {
    "/": "HOME",
    "/business/": "BUSINESS",
    "/catalog/": "CATALOG",
    "/tools/": "TOOLS",
    "/tools/launch-map/": "LAUNCH_MAP",
    "/tools/launch-budget/": "LAUNCH_BUDGET",
    "/tools/supplier-check/": "SUPPLIER_CHECK",
    "/categories/legal/": "CATEGORY",
    "/partners/:slug/": "PARTNER_SAMPLE",
}

def valid(row):
    return isinstance(row, dict) and set(row) == METRIC_FIELDS and all(
        type(row[k]) is int and 0 < row[k] < 10**10
        for k in ("chunks", "bytes", "gzipBytes")
    ) and all(type(row[k]) is bool for k in ("fullCatalog", "catalogIndex"))

def emit(label, row):
    print("D08_PUBLIC_JS_" + label + "=" + json.dumps(row, separators=(",", ":")))

def main(path):
    observed = {}
    graph = None
    for line in Path(path).read_text(errors="replace").splitlines():
        try:
            if line.startswith("D08_PUBLIC_JS_GRAPH="):
                graph = json.loads(line.split("=", 1)[1])
            elif line.startswith("D08_PUBLIC_JS_OBSERVED={"):
                row = json.loads(line.split("=", 1)[1])
                route = row.pop("route")
                if isinstance(route, str) and valid(row):
                    observed[route] = row
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    if not isinstance(graph, dict) or not all(valid(graph.get(k)) for k in ("entry", "total")):
        print("D08_PUBLIC_JS_MEASUREMENT=FAIL")
        return 1
    emit("ENTRY", graph["entry"])
    emit("TOTAL", graph["total"])
    print("D08_PUBLIC_JS_OBSERVED_ROUTE_COUNT=" + str(len(observed)))
    for route, label in ROUTES.items():
        if route in observed:
            emit(label, observed[route])
    complete = all(route in observed for route in ROUTES)
    print("D08_PUBLIC_JS_MEASUREMENT=" + ("PASS" if complete else "FAIL"))
    if not complete:
        return 1
    # These measured pages need no partner catalog at initial load.
    independent = ("/", "/business/", "/tools/", "/tools/launch-map/",
                   "/tools/launch-budget/", "/tools/supplier-check/")
    isolated = all(not observed[r]["fullCatalog"] and not observed[r]["catalogIndex"]
                   for r in independent)
    # The catalog and individual profile must still have their own data.
    retained = (observed["/catalog/"]["catalogIndex"] and
                observed["/categories/legal/"]["catalogIndex"] and
                observed["/partners/:slug/"]["fullCatalog"])
    print("D08_PUBLIC_CATALOG_ISOLATION=" + ("PASS" if isolated else "FAIL"))
    print("D08_PUBLIC_CATALOG_DATA_RETAINED=" + ("PASS" if retained else "FAIL"))
    return 0 if isolated and retained else 1

if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
