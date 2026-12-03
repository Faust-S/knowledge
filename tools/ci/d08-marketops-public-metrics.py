"""Publish only fixed labels and numeric public frontend measurements."""
import json
import sys
from pathlib import Path

FLAGS = ("fullCatalog", "catalogIndex", "fullGlossary", "glossaryIndex", "glossaryDetail", "partnerDetail")
METRIC_FIELDS = {"chunks", "bytes", "gzipBytes", *FLAGS}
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
    "/glossary/": "GLOSSARY_INDEX",
    "/glossary/mrr/": "GLOSSARY_TERM",
}

def valid(row):
    return isinstance(row, dict) and set(row) == METRIC_FIELDS and all(
        type(row[k]) is int and 0 < row[k] < 10**10
        for k in ("chunks", "bytes", "gzipBytes")
    ) and all(type(row[k]) is bool for k in FLAGS)

def emit(label, row):
    print("D08_PUBLIC_JS_" + label + "=" + json.dumps(row, separators=(",", ":")))

def main(path):
    observed = {}
    graph = None
    opening_observations = []
    for line in Path(path).read_text(errors="replace").splitlines():
        try:
            if line.startswith("D08_PUBLIC_JS_GRAPH="):
                graph = json.loads(line.split("=", 1)[1])
            elif line.startswith("D08_PUBLIC_OPENING_FORM_OBSERVED="):
                value = line.split("=", 1)[1]
                opening_observations.append(value)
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
    opening = graph.get("openingForm")
    opening_isolated = (type(opening) is dict and set(opening) == {"present", "entry", "business"}
                        and all(type(value) is bool for value in opening.values())
                        and opening == {"present": True, "entry": False, "business": False}
                        and opening_observations == ["false"])
    print("D08_PUBLIC_OPENING_FORM_ISOLATION=" + ("PASS" if opening_isolated else "FAIL"))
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
    isolated = not any(graph["entry"][flag] for flag in FLAGS) and all(
        not any(observed[r][flag] for flag in FLAGS) for r in independent)
    expected = {
        "/catalog/": "catalogIndex",
        "/categories/legal/": "catalogIndex",
        "/partners/:slug/": "partnerDetail",
        "/glossary/": "glossaryIndex",
        "/glossary/mrr/": "glossaryDetail",
    }
    retained = all(observed[route][flag] and not any(
        observed[route][other] for other in FLAGS if other != flag)
        for route, flag in expected.items())
    no_full_corpus = all(not row["fullCatalog"] and not row["fullGlossary"]
                         for row in observed.values())
    # Compare measured Vite JS against the last successful full qualification.
    baseline = {"ENTRY": (1110784, 265748), "HOME": (1246656, 300528),
                "BUSINESS": (2667289, 672475), "PARTNER_SAMPLE": (4229503, 822631),
                "CATALOG": (1478924, 325872), "CATEGORY": (1554491, 353768),
                "LAUNCH_MAP": (1183509, 341647)}
    current = {"ENTRY": graph["entry"], **{label: observed[route]
                for route, label in ROUTES.items()}}
    reduced = True
    for label, (old, old_gzip) in baseline.items():
        row = current[label]
        delta = old - row["bytes"]
        gzip_delta = old_gzip - row["gzipBytes"]
        print("D08_PUBLIC_JS_DELTA_" + label + "=" + str(delta) +
              " gzipBytes=" + str(gzip_delta))
        reduced = reduced and delta > 0 and gzip_delta > 0
    print("D08_PUBLIC_CATALOG_ISOLATION=" + ("PASS" if isolated else "FAIL"))
    print("D08_PUBLIC_CATALOG_DATA_RETAINED=" + ("PASS" if retained else "FAIL"))
    print("D08_PUBLIC_REFERENCE_FULL_CORPUS_EXCLUDED=" + ("PASS" if no_full_corpus else "FAIL"))
    print("D08_PUBLIC_JS_REDUCTION=" + ("PASS" if reduced else "FAIL"))
    return 0 if isolated and retained and no_full_corpus and reduced and opening_isolated else 1

if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
