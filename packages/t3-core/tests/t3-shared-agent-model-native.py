"""Run the original Windows Agent source Core and the existing BLI adapter.
No private code, token, model text, or model weights are published by the witness.
Neutral HTTPS origins exercise CORS and the original offline snapshot lifecycle.
This is engineering source qualification, not Setup Core/desktop acceptance.
"""
from __future__ import annotations
import argparse
import base64
import datetime
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import secrets
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen


def require(value, code):
    if not value:
        raise RuntimeError(code)


def start(server):
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return thread


def stop(server, thread):
    server.shutdown()
    server.server_close()
    thread.join()


def make_certificate(root):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, '127.0.0.1')])
    now = datetime.datetime.now(datetime.timezone.utc)
    certificate = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
        .public_key(key.public_key()).serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]), critical=False)
        .sign(key, hashes.SHA256()))
    key_file, cert_file = root/'tls.key', root/'tls.pem'
    key_file.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    cert_file.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert_file, key_file)
    spki = base64.b64encode(hashlib.sha256(key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)).digest()).decode('ascii')
    return tls, spki


def site_server(root, tls):
    state = {'offline': False}
    class Site(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(root), **kwargs)
        def log_message(self, *args):
            pass
        def guess_type(self, path):
            return 'text/javascript' if str(path).endswith('.mjs') else super().guess_type(path)
        def do_GET(self):
            if state['offline']:
                self.send_error(503)
            else:
                super().do_GET()
    server = ThreadingHTTPServer(('127.0.0.1', 0), Site)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    return server, state, f'https://127.0.0.1:{server.server_port}'


def materialize(core, root, origin):
    page = '<!doctype html><html lang="ru"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local model witness</title></head><body><main>Shared model witness</main></body></html>'
    files = {'index.html': page, 'workspace/index.html': page,
             '_iwxa/domain.json': json.dumps({'origin': origin}), '_iwxa/domain-shell.json': '{}',
             '_iwxa/service-catalog.json': '{"entries":[]}', '_iwxa/runtime/0.3.6/runtime.js': '/* neutral transport fixture, not Kernel acceptance */'}
    for path, content in files.items():
        dest = root/path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(content, encoding='utf-8')
    target = root/'assets/model-policy.mjs'
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(core/'integration-sources/bli1/policy.mjs', target)
    subprocess.run(['node', str(core/'scripts/materialize-t3-domain-mode.mjs'), str(root)], check=True, stdout=subprocess.DEVNULL)


def run(agent_root, core):
    require(os.name == 'nt', 'native_windows_required')
    sys.path.insert(0, str(agent_root))
    with tempfile.TemporaryDirectory(prefix='iwxa-shared-model-') as directory:
        root = Path(directory).resolve()
        for key, suffix in [('USERPROFILE','home'),('APPDATA','roaming'),('LOCALAPPDATA','local'),('TMP','temp'),('TEMP','temp'),('TMPDIR','temp')]:
            target = root/suffix
            target.mkdir(exist_ok=True)
            os.environ[key] = str(target)
        os.environ['IWXA_DISPOSABLE_HARNESS_ROOT'] = str(root)
        os.environ['IWXA_STORAGE_AUTHORITY'] = str(root/'unused-storage-authority.json')
        from runtime.daily_driver_engine import DailyDriverEngine
        from runtime.daily_driver_server import Handler, allow_bound_loopback_origin
        config = json.loads((agent_root/'config/daily-driver.example.json').read_text(encoding='utf-8'))
        config['instance_root'] = str(root/'instance')
        config_file = root/'daily-driver.json'
        config_file.write_text(json.dumps(config), encoding='utf-8')
        engine = DailyDriverEngine(config_file)
        engine.update_ui_preferences(t3_enabled=False)
        plan = engine.iwxa_basic_runtime_plan()
        engine.iwxa_basic_runtime_install(plan['plan_sha256'], confirmed=True, accept_license=True)
        offer = engine.iwxa_basic_model_download_plan('QWEN3_0_6B_Q8_0')
        downloaded = engine.iwxa_basic_model_download(offer['model_id'], offer['plan_sha256'], confirmed=True, accept_license=True)
        require(downloaded['sha256'] == offer['sha256'], 'original_model_bytes_not_verified')
        engine.iwxa_basic_model_select(downloaded['file_path'], offer['sha256'], offer['license'], offer['source'], confirmed=True, license_acknowledged=True)
        engine.iwxa_basic_model_control(True, confirmed=True)
        provider = 'IWXA_BASIC_RUNTIME_V1'
        engine.configure_provider_limits(provider, {'reasoning_effort_level': -1})
        engine.switch_provider('model', provider)
        engine.update_ui_preferences(t3_enabled=True)
        status = engine.iwxa_basic_model_status()
        require(status.get('ready') and status.get('active') and status['pin']['digest'] == offer['sha256'], 'original_model_not_ready')
        model_pin = status['pin']
        weights = Path(downloaded['file_path'])
        before = (weights.stat().st_size, weights.stat().st_mtime_ns)
        print('T3_SHARED_MODEL_ORIGINAL_WINDOWS_GGUF_READY', flush=True)
        token = secrets.token_urlsafe(32)
        os.environ['IWXA_WEB_SESSION_TOKEN'] = token
        Handler.engine = engine
        # No normal Agent session token is exposed to the two sites.
        agent_server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        port = agent_server.server_port
        allow_bound_loopback_origin(engine, '127.0.0.1', port)
        agent_thread = start(agent_server)
        base = f'http://127.0.0.1:{port}'
        sites = []
        def admin(action, body):
            req = Request(base+'/api/t3-local-model/'+action, data=json.dumps(body).encode(),
                headers={'Origin': base, 'X-IWXA-Session-Token': token, 'Content-Type': 'application/json'})
            with urlopen(req, timeout=60) as response:
                return json.load(response)
        try:
            tls, spki = make_certificate(root)
            for i in range(2):
                site_root = root/f'site-{i}'
                site_root.mkdir()
                server, state, origin = site_server(site_root, tls)
                try:
                    materialize(core, site_root, origin)
                    reply = admin('authorize', {'origin': origin, 'confirmed': True})
                    require(reply.get('permission_persisted') is True, 'site_permission_not_saved')
                    thread = start(server)
                except BaseException:
                    server.server_close()
                    raise
                sites.append((server, thread, state, {'origin': origin, 'code': reply['connection_code']}))
            def browser_phase(phase):
                env = dict(os.environ, IWXA_SHARED_MODEL_WITNESS=json.dumps({
                    'phase': phase, 'agent': base, 'sites': [s[3] for s in sites],
                    'model': model_pin['name'], 'tlsSpki': spki, 'profile': str(root/'browser-profile')}))
                subprocess.run(['node', str(core/'tests/t3-shared-agent-model.browser.mjs')], env=env, check=True)
            browser_phase('warm')
            stop(agent_server, agent_thread)
            agent_server = None
            engine = DailyDriverEngine(config_file)
            require(engine.ui_preferences().get('t3_enabled') is True and engine.iwxa_basic_model_status().get('pin') == model_pin, 'original_model_restart_readback_failed')
            Handler.engine = engine
            agent_server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
            allow_bound_loopback_origin(engine, '127.0.0.1', port)
            agent_thread = start(agent_server)
            require(len(admin('list', {})['sites']) == 2, 'site_permissions_restart_readback_failed')
            admin('revoke', {'origin': sites[0][3]['origin']})
            for _, _, state, _ in sites:
                state['offline'] = True
            browser_phase('cold')
            require((weights.stat().st_size, weights.stat().st_mtime_ns) == before, 'weights_changed_or_redownloaded')
            print('T3_SHARED_MODEL_SAME_WEIGHTS_AND_CORE_RESTART_PASS', flush=True)
        finally:
            if agent_server is not None:
                stop(agent_server, agent_thread)
            for server, thread, _, _ in sites:
                stop(server, thread)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--agent-root', required=True, type=Path)
    parser.add_argument('--core-root', required=True, type=Path)
    args = parser.parse_args()
    run(args.agent_root.resolve(strict=True), args.core_root.resolve(strict=True))
