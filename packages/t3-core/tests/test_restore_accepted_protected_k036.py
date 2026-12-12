"""Public negative controls for local recovery of the exact accepted K036.
No protected candidate bytes, signer or private source are fixtures here.
"""
import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

CORE = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("protected_archive", CORE / "scripts/prepare-protected-k036-candidate.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class RestoreAcceptedProtectedK036(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.first = self.root / "first"
        self.second = self.root / "second"
        self.first.mkdir()
        self.second.mkdir()
        self.output = self.root / (mod.COMBINED_SECURITY_ID + ".zip")
        base = CORE / "qualified-runtime" / (mod.BASE_ID + ".zip")
        self.base = base
        self.files = mod.read_archive(base.read_bytes())
        for root in (self.first, self.second):
            for name in mod.BASE_FILES:
                target = root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(self.files[name])

    def local(self, **env):
        return patch.dict(os.environ, env, clear=True)

    def test_original_zip_codec_deterministic_and_exact_roundtrip(self):
        a = mod.encode_archive(self.files)
        b = mod.encode_archive(dict(reversed(list(self.files.items()))))
        self.assertEqual(a, b)
        self.assertEqual(mod.read_archive(a), self.files)

    def test_original_unaccepted_candidate_local_refusal_unchanged(self):
        with self.local(), self.assertRaisesRegex(ValueError, "DISPOSABLE_RUNNER"):
            mod.stage(self.base, self.first, self.second, self.root / "old", combined_security=True)
        self.assertFalse((self.root / "old").exists())

    def test_hosted_restore_refused(self):
        with self.local(GITHUB_ACTIONS="true", RUNNER_ENVIRONMENT="github-hosted"):
            with self.assertRaisesRegex(ValueError, "LOCAL_OWNER_REQUIRED"):
                mod.restore_accepted_combined(self.first, self.second, self.output)
        self.assertFalse(self.output.exists())

    def test_wrong_original_kernel_cannot_be_relabelled(self):
        with self.local(), self.assertRaisesRegex(ValueError, "ACCEPTED_FILE_DIGEST"):
            mod.restore_accepted_combined(self.first, self.second, self.output)
        self.assertFalse(self.output.exists())

    def test_independent_mismatch_refused(self):
        (self.second / mod.RUNTIME).write_bytes(b"different")
        with self.local(), self.assertRaisesRegex(ValueError, "INDEPENDENT_BUILD_MISMATCH"):
            mod.restore_accepted_combined(self.first, self.second, self.output)
        self.assertFalse(self.output.exists())

    def test_aliased_input_root_refused(self):
        with self.local(), self.assertRaisesRegex(ValueError, "INDEPENDENT_BUILD_ROOTS"):
            mod.restore_accepted_combined(self.first, self.first, self.output)
        self.assertFalse(self.output.exists())

    def test_output_inside_input_or_existing_refused(self):
        with self.local(), self.assertRaisesRegex(ValueError, "LOCAL_OUTPUT_PATH"):
            mod.restore_accepted_combined(self.first, self.second, self.first / self.output.name)
        self.output.write_bytes(b"retain")
        with self.local(), self.assertRaisesRegex(ValueError, "LOCAL_OUTPUT_PATH"):
            mod.restore_accepted_combined(self.first, self.second, self.output)
        self.assertEqual(self.output.read_bytes(), b"retain")

    def test_linked_input_refused(self):
        target = self.second / mod.RUNTIME
        target.unlink()
        try:
            target.symlink_to(self.first / mod.RUNTIME)
        except OSError:
            self.skipTest("OS does not permit symlink creation")
        with self.local(), self.assertRaisesRegex(ValueError, "LOCAL_PATH_LINK"):
            mod.restore_accepted_combined(self.first, self.second, self.output)
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
