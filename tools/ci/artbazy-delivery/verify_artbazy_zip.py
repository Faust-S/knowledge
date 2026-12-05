"""Read-only acceptance of the delivered ArtBazy ZIP, without rebuilding it."""
import argparse
import hashlib
import json
import re
import stat
import subprocess
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from urllib.parse import urljoin, urlsplit

ORIGIN = 'https://artbazy.ru'
PINS = {
    # Preserve the original 847 routes and independently pinned 34 additions.
    # The reconciled tracked sitemap is also pinned, not inferred from the ZIP.
    'source_indexed': 847, 'indexed': 881, 'calculators': 447, 'methods': 49,
    'professional_offers_blob': 'af3d1b1a516095315e84b24fe9d5e9e1a7953077',
    'additional_indexed_routes': (
        '/uslugi/',
        '/uslugi/dta-01/',
        '/uslugi/dta-02/',
        '/uslugi/dta-03/',
        '/uslugi/dta-04/',
        '/uslugi/dta-05/',
        '/uslugi/dta-06/',
        '/uslugi/dta-07/',
        '/uslugi/dta-08/',
        '/uslugi/org-01/',
        '/uslugi/org-02/',
        '/uslugi/org-03/',
        '/uslugi/org-04/',
        '/uslugi/org-05/',
        '/uslugi/org-06/',
        '/uslugi/org-07/',
        '/uslugi/org-08/',
        '/uslugi/org-09/',
        '/uslugi/org-10/',
        '/uslugi/org-11/',
        '/uslugi/org-12/',
        '/uslugi/aut-01/',
        '/uslugi/aut-02/',
        '/uslugi/aut-03/',
        '/uslugi/aut-04/',
        '/uslugi/aut-05/',
        '/uslugi/aut-06/',
        '/uslugi/aut-07/',
        '/uslugi/aut-08/',
        '/uslugi/aut-09/',
        '/uslugi/aut-10/',
        '/uslugi/sci-01/',
        '/uslugi/sci-02/',
        '/uslugi/sci-03/',
    ),
    'sitemap_blob': '26f00b6f0d3e4354af0002e985574edb8da7535d',
    'reconciled_sitemap_blob': '9bdd4280fe7018504704db1cb4487bbc12f95baa',
    'catalog_blob': 'c73f6a32dd3c132bec65bfff22d7df9ab02a50c5',
    'kernel': '6faf7e4f8d2b0d986d3113e11a039ffa934d086735524bc59400e2ae387aac75',
    'skills': 'b7ba4851596b6d823c95ad0961f875fdcdd72695',
    'proofs': {'google16dce79d77367d6f.html': 'e00d88abdf9eac6d343e8f90163f165886f5034e',
               'yandex_95e23e45501e02eb.html': '98101d34a80c463b6ad8c7e2a7feb5cbc51f020c'},
}
BASE_SITEMAP_COMMIT = '76b60d50a5cca9521b2ebd40058c0fd66e36d0c1'
SITE_COMMIT = '09c060bbe12de8e1141723563cc4d5e076467c4b'
KERNEL = '_iwxa/runtime/0.3.6/runtime.js'
SKILLS = 'assets/artbazy-assistant-skills.json'
MANIFEST = 't3-offline-manifest.json'
ENTRIES = ('404.html', '.htaccess', 'workspace/.htaccess', 'workspace/index.html',
           'workspace/exchange/index.html', 'workspace/lifecycle/index.html',
           'workspace/studio/index.html', 't3-sw.js', 't3-domain-mode.mjs',
           't3-app-manifest.json', 'assets/artbazy-t3-tools.css', KERNEL, SKILLS)


def require(ok, code):
    if not ok:
        raise ValueError(code)


def digest(stream, algorithm='sha256'):
    h = hashlib.new(algorithm)
    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
        h.update(chunk)
    return h.hexdigest()


def git_blob(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()


def safe_name(name):
    return (bool(name) and not name.startswith('/') and not any(c in name for c in '\\:\x00?#')
            and all(p not in ('', '.', '..') for p in name.split('/')))


def routes(xml):
    paths = []
    for loc in ET.fromstring(xml).iter('{http://www.sitemaps.org/schemas/sitemap/0.9}loc'):
        url = loc.text or ''
        require(re.fullmatch(re.escape(ORIGIN) + r'/(?:[a-z0-9-]+/)*', url), 'SITEMAP_URL')
        paths.append(url[len(ORIGIN):])
    require(bool(paths) and len(paths) == len(set(paths)), 'SITEMAP_DUPLICATE_OR_EMPTY')
    return set(paths)


def expected_indexed_routes(sitemap_bytes, pins=PINS):
    identity = git_blob(sitemap_bytes)
    reconciled = identity == pins.get('reconciled_sitemap_blob')
    require(identity == pins['sitemap_blob'] or reconciled, 'SOURCE_SITEMAP_IDENTITY')
    observed = routes(sitemap_bytes)
    additions = list(pins.get('additional_indexed_routes', ()))
    require(len(additions) == len(set(additions))
            and all(re.fullmatch(r'/(?:[a-z0-9-]+/)+', p) and p != '/poisk/'
                    for p in additions), 'SOURCE_SITEMAP_ADDITIONS')
    if reconciled:
        require(set(additions) <= observed, 'SOURCE_SITEMAP_ADDITIONS')
        baseline = observed - set(additions)
    else:
        baseline = observed
        require(not baseline.intersection(additions), 'SOURCE_SITEMAP_ADDITIONS')
    require(len(baseline) == pins.get('source_indexed', pins['indexed'])
            and '/' in baseline and '/poisk/' not in baseline, 'SOURCE_SITEMAP_COUNT')
    expected = baseline.union(additions)
    require(len(expected) == pins['indexed'], 'EXPECTED_SITEMAP_COUNT')
    return expected


def verify_sitemap_routes(generated_bytes, expected):
    observed = routes(generated_bytes)
    missing, extra = expected - observed, observed - expected
    require(not missing and not extra,
            f'SITEMAP_ROUTE_SET: missing={len(missing)} extra={len(extra)}')
    return observed


class LocalAnchors(HTMLParser):
    """Audit actual anchor destinations, not text that looks like HTML."""
    def __init__(self, route):
        super().__init__(convert_charrefs=True)
        self.route = route
        self.paths = set()
        self.count = 0

    def handle_starttag(self, tag, attrs):
        if tag != 'a':
            return
        href = next((value for name, value in attrs if name == 'href'), None)
        if href is None:
            return
        target = urlsplit(urljoin(ORIGIN + self.route, href))
        if target.scheme not in ('http', 'https') or target.hostname not in ('artbazy.ru', 'www.artbazy.ru'):
            return
        require(target.scheme == 'https' and target.netloc == 'artbazy.ru',
                'OFFLINE_LINK_ORIGIN:' + self.route + '->' + target.netloc)
        self.count += 1
        self.paths.add(target.path or '/')


def source_bytes(value):
    return value if isinstance(value, bytes) else Path(value).read_bytes()


def check(zip_path, source_sitemap, catalog, pins=PINS):
    zip_path = Path(zip_path)
    with zip_path.open('rb') as stream:
        checksum = digest(stream)
    require(Path(str(zip_path) + '.sha256').read_text().strip() == checksum + '  ' + zip_path.name,
            'ZIP_CHECKSUM')
    sitemap_bytes, catalog_bytes = source_bytes(source_sitemap), source_bytes(catalog)
    expected = expected_indexed_routes(sitemap_bytes, pins)
    require(git_blob(catalog_bytes) == pins['catalog_blob'], 'SOURCE_CATALOG_IDENTITY')
    registry = json.loads(catalog_bytes)
    calculators = registry['calculators']
    methods = [m for m in registry['methods'] if m.get('public_service') is True]
    service_routes = {r['route'] for r in calculators + methods}
    require(len(calculators) == pins['calculators'] and len(methods) == pins['methods']
            and len(service_routes) == len(calculators) + len(methods)
            and service_routes <= expected, 'SOURCE_CATALOG')
    with zipfile.ZipFile(zip_path) as z:
        files = {}
        seen = set()
        for info in z.infolist():
            name = info.filename.removeprefix('./').rstrip('/')
            if not name and info.is_dir():
                continue
            require(safe_name(name) and name.casefold() not in seen, 'ZIP_ENTRY_NAME')
            seen.add(name.casefold())
            require(not stat.S_ISLNK(info.external_attr >> 16), 'ZIP_SYMLINK')
            if not info.is_dir():
                files[name] = info
        def read(name):
            require(name in files, 'MISSING_ENTRY:' + name)
            return z.read(files[name])
        verify_sitemap_routes(read('sitemap.xml'), expected)
        page_routes = expected | {'/poisk/'}
        report = json.loads(read('readability-report.json'))
        observed = [r['route'].rstrip('/') + '/' for r in report['routes']]
        require(report['total'] == len(page_routes) == report['ok'] and report['fail'] == 0
                and len(observed) == len(set(observed)) == len(page_routes)
                and set(observed) == page_routes and all(r['status'] == 'ok' for r in report['routes']),
                'PRERENDER_REPORT')
        anchors = {}
        anchor_count = 0
        for route in sorted(page_routes):
            html = read(route.lstrip('/') + 'index.html').decode('utf-8')
            require('<h1' in html.lower() and 'data-artbazy-workspace-results="1"' in html
                    and 'data-iwxa-t3-domain-mode' in html
                    and html.count('data-artbazy-original-assistant') == 1
                    and html.count('data-iwxa-domain-assistant') == 1, 'PUBLIC_PAGE:' + route)
            require(re.search(r'<link\b[^>]*\brel=[\"\']canonical[\"\'][^>]*\bhref=[\"\']'
                              + re.escape(ORIGIN + route) + r'[\"\']', html, re.I), 'CANONICAL:' + route)
            parser = LocalAnchors(route)
            parser.feed(html)
            parser.close()
            anchors[route] = parser.paths
            anchor_count += parser.count
        for path in ENTRIES:
            require(path in files, 'MISSING_ENTRY:' + path)
        manifest = json.loads(read(MANIFEST))
        require(manifest['schema'] == 'iwxa.t3.domain-offline/1' and manifest['domain_origin'] == ORIGIN
                and manifest['complete_static_tree'] is True, 'OFFLINE_MANIFEST')
        physical = {}
        aliases = []
        paths = set()
        version = []
        total = 0
        for row in manifest['files']:
            path = row['path']
            source = row.get('source', path)
            require(path.startswith('/') and path not in paths and source.startswith('/')
                    and safe_name(source[1:]) and source[1:] in files
                    and source[1:] not in pins['proofs'] and source[1:] != MANIFEST,
                    'OFFLINE_PATH')
            paths.add(path)
            require(type(row['bytes']) is int and row['bytes'] >= 0
                    and re.fullmatch(r'[0-9a-f]{64}', row['sha256']), 'OFFLINE_ROW')
            identity = (row['bytes'], row['sha256'])
            if 'source' in row:
                require(path.endswith('/') and source == path + 'index.html', 'OFFLINE_ALIAS')
                aliases.append((source, identity))
            else:
                with z.open(files[source[1:]]) as stream:
                    require(files[source[1:]].file_size == row['bytes']
                            and digest(stream) == row['sha256'], 'OFFLINE_BYTES:' + source)
                physical[source] = identity
            version.append('\0'.join((path, row.get('source', ''), row['sha256'], str(row['bytes']))))
            total += row['bytes']
        require(all(physical.get(source) == identity for source, identity in aliases), 'OFFLINE_ALIAS_BYTES')
        require(manifest['version'] == hashlib.sha256('\n'.join(version).encode()).hexdigest()
                and manifest['total_bytes'] == total, 'OFFLINE_IDENTITY')
        require(page_routes <= paths and '/' + SKILLS in physical and '/' + KERNEL in physical,
                'OFFLINE_PUBLIC_COVERAGE')
        for route, targets in anchors.items():
            missing = targets - paths
            require(not missing, 'OFFLINE_LINK:' + route + '->' + min(missing, default=''))
        require(all('/' + p in physical or p == MANIFEST or p in pins['proofs']
                    or PurePosixPath(p).name == '.htaccess' for p in files), 'UNDECLARED_FILE')
        require(physical['/' + KERNEL][1] == pins['kernel'], 'ORIGINAL_KERNEL')
        require(git_blob(read(SKILLS)) == pins['skills'], 'ORIGINAL_SKILLS')
        for path, blob in pins['proofs'].items():
            require(git_blob(read(path)) == blob, 'HOSTING_PROOF:' + path)
        return {'status': 'DELIVERED_ZIP_STATIC_PASS_NOT_PRODUCT_ACCEPTED', 'sha256': checksum,
                'indexed_pages': len(expected), 'public_pages': len(page_routes),
                'service_routes': len(service_routes), 'offline_resources': len(paths),
                'local_anchor_occurrences': anchor_count,
                'local_anchor_pairs': sum(len(targets) for targets in anchors.values()),
                'zip_files': len(files), 'productAccepted': False}


def checkout_inputs(checkout):
    def git(*args):
        return subprocess.check_output(['git', '-C', checkout, *args], stderr=subprocess.DEVNULL)
    # Read tracked bytes at the exact candidate, not potentially modified working files.
    require(git_blob(git('show', SITE_COMMIT + ':src/data/professionalOffers.ts'))
            == PINS['professional_offers_blob'], 'SOURCE_PROFESSIONAL_OFFERS_IDENTITY')
    baseline = git('show', BASE_SITEMAP_COMMIT + ':public/sitemap.xml')
    current = git('show', SITE_COMMIT + ':public/sitemap.xml')
    require(git_blob(baseline) == PINS['sitemap_blob']
            and git_blob(current) == PINS['reconciled_sitemap_blob'], 'SOURCE_SITEMAP_IDENTITY')
    verify_sitemap_routes(current, expected_indexed_routes(baseline))
    return (current, git('show', SITE_COMMIT + ':runtime/artbazy-module/service-catalog.json'))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip')
    parser.add_argument('source_sitemap', nargs='?')
    parser.add_argument('source_catalog', nargs='?')
    parser.add_argument('--site-checkout', help='Local ArtBazy.ru Git checkout containing the pinned commit')
    args = parser.parse_args()
    if bool(args.site_checkout) == bool(args.source_sitemap or args.source_catalog):
        parser.error('choose --site-checkout OR both source file paths')
    if not args.site_checkout and not (args.source_sitemap and args.source_catalog):
        parser.error('both source file paths required')
    try:
        source_inputs = checkout_inputs(args.site_checkout) if args.site_checkout else (args.source_sitemap, args.source_catalog)
        print(json.dumps(check(args.zip, *source_inputs), indent=2))
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile, ET.ParseError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f'ARTBAZY_DELIVERY_FAIL: {exc}\n')
