"""Reuse the exact public Center owner envelope for the qualified D01 ZIP.

No private key, plaintext ZIP or source is uploaded. The original encryption
module is loaded unchanged; only its existing revision bindings are supplied.
"""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import types

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

SITE = "bb1196f4e9e53b00e8d534374637e661972e772a"
TREE = "c06e7681413c77233975d57206dd1ff0a1d1acbb"
CENTER = "70b597b029c0f8918357700a3fdb068fe05d14ba"
CRYPTO_BLOB = "a729e4587a8659af09fc4af67430cae2437f56c8"
KEY_BLOB = "93328c7b395da6e0afa5b18b380f26ba34b29e94"
RECIPIENT = "5ea579dda1ffa2d17856fd4d7009a17481e9bf1d125842cb9376d1a662ba89be"
NAME = "IWXA-Learn-" + SITE[:8] + "-hosting.zip.iwxae"

def require(ok, code):
    if not ok:
        raise ValueError(code)

def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def load_original(root):
    revision = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
    require(revision == CENTER, "OWNER_DELIVERY_ORIGINAL_REVISION")
    source = root / ".ci/agent067-unified/delivery_crypto.py"
    pem = Path(__file__).with_name("learn-chat-delivery-bb1196f4-public.pem").read_bytes()
    require(blob(source.read_bytes()) == CRYPTO_BLOB and blob(pem) == KEY_BLOB
            and hashlib.sha256(pem).hexdigest() == RECIPIENT, "OWNER_DELIVERY_ORIGINAL_BYTES")
    public = serialization.load_pem_public_key(pem)
    require(isinstance(public, rsa.RSAPublicKey) and public.key_size == 3072, "OWNER_DELIVERY_RECIPIENT")
    bindings = types.ModuleType("admit")
    bindings.CANDIDATE_PIN, bindings.CANDIDATE_TREE = SITE, TREE
    sys.modules["admit"] = bindings
    spec = importlib.util.spec_from_file_location("original_delivery_crypto", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    require(module.MAGIC == b"IWXAENC1" and module.HEADER.size == 524, "OWNER_DELIVERY_FORMAT")
    return module, pem

def verify_header(crypto, envelope, source, plain, encrypted):
    with envelope.open("rb") as f:
        header = f.read(crypto.HEADER.size)
    magic, pin, tree, size, sha, nonce, wrapped = crypto.HEADER.unpack(header)
    require(magic == crypto.MAGIC and pin == SITE.encode("ascii") and tree == TREE.encode("ascii")
            and size == source.stat().st_size and 1 <= size <= crypto.MAX_SIZE
            and sha.hex() == plain and envelope.stat().st_size == crypto.HEADER.size + size + 16
            and digest(envelope) == encrypted, "OWNER_DELIVERY_HEADER")
    return header, nonce, wrapped

def preflight(crypto):
    # A synthetic key proves the unchanged envelope can round-trip a ZIP.
    # The owner's private key is never available here.
    import zipfile
    key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    pem = key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    with tempfile.TemporaryDirectory(prefix="learn-owner-envelope-") as work:
        source, output = Path(work) / "fixture.zip", Path(work) / "fixture.zip.iwxae"
        with zipfile.ZipFile(source, "w") as z:
            z.writestr("index.html", "<html>fixture</html>")
        plain, encrypted = crypto.encrypt_file(source, output, pem)
        header, nonce, wrapped = verify_header(crypto, output, source, plain, encrypted)
        session = key.decrypt(wrapped, crypto.OAEP)
        opened = AESGCM(session).decrypt(nonce, output.read_bytes()[len(header):], header)
        require(opened == source.read_bytes() and digest(source) == plain, "OWNER_DELIVERY_FIXTURE_ROUNDTRIP")
        damaged = bytearray(output.read_bytes()[len(header):])
        damaged[-1] ^= 1
        from cryptography.exceptions import InvalidTag
        try:
            AESGCM(session).decrypt(nonce, bytes(damaged), header)
        except InvalidTag:
            pass
        else:
            raise ValueError("OWNER_DELIVERY_TAMPERING")
    print("D01_OWNER_ENVELOPE_PREFLIGHT=PASS", flush=True)

def seal(crypto, pem, source, receipt_path, folder):
    receipt = json.loads(receipt_path.read_text(encoding="utf-8").splitlines()[-1])
    require(source.is_file() and not source.is_symlink()
            and receipt["status"] == "PACKAGED_NOT_DEPLOYED" and receipt["zip_readback"] == "PASS"
            and receipt["name"] == source.name and receipt["files"] >= 487
            and source.stat().st_size == receipt["bytes"] and digest(source) == receipt["sha256"],
            "OWNER_DELIVERY_ZIP_CHANGED")
    require(not folder.exists() and not folder.is_symlink(), "OWNER_DELIVERY_OUTPUT_EXISTS")
    folder.mkdir()
    envelope = folder / NAME
    plain, encrypted = crypto.encrypt_file(source, envelope, pem)
    require(plain == receipt["sha256"], "OWNER_DELIVERY_PLAINTEXT_CHANGED")
    verify_header(crypto, envelope, source, plain, encrypted)
    (folder / (NAME + ".sha256")).write_text(encrypted + "\n", encoding="ascii")
    metadata = {
        "schema": "IWXA_D01_OWNER_ENCRYPTED_HOSTING_V1",
        "status": "PACKAGED_NOT_DEPLOYED", "site_commit": SITE, "site_tree": TREE,
        "original_envelope": "IWXAENC1", "recipient_sha256": RECIPIENT,
        "archive_name": "IWXA-Learn-" + SITE[:8] + "-hosting.zip",
        "archive_sha256": plain, "archive_bytes": receipt["bytes"], "archive_files": receipt["files"],
        "encrypted_sha256": encrypted, "zip_readback": "PASS",
        "external_links_owner_confirmed": False, "browser_acceptance": "NOT_RUN",
        "owner_decryption": "NOT_RUN", "recipient_scope": "temporary-chat-delivery", "product_accepted": False,
        "plaintext_uploaded": False, "production_activation": False
    }
    (folder / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    require({p.name for p in folder.iterdir()} == {NAME, NAME + ".sha256", "metadata.json"}
            and all(p.is_file() and not p.is_symlink() for p in folder.iterdir()), "OWNER_DELIVERY_OUTPUT_SCOPE")
    print("D01_OWNER_ZIP_SHA256=" + plain, flush=True)
    print("D01_OWNER_ENVELOPE_SHA256=" + encrypted, flush=True)
    print("D01_OWNER_ENVELOPE=PASS", flush=True)

def main():
    args = sys.argv[1:]
    require(len(args) in (2, 5), "OWNER_DELIVERY_ARGUMENTS")
    crypto, pem = load_original(Path(args[1]))
    if args[0] == "preflight" and len(args) == 2:
        preflight(crypto)
    elif args[0] == "seal" and len(args) == 5:
        seal(crypto, pem, *map(Path, args[2:]))
    else:
        raise ValueError("OWNER_DELIVERY_ARGUMENTS")

if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Do not write private file contents or detailed paths to CI output.
        message = str(error)
        print("D01_OWNER_DELIVERY_FAILED=" + (message if message.startswith("OWNER_DELIVERY_") and message.isupper() else type(error).__name__), file=sys.stderr)
        raise SystemExit(1)
