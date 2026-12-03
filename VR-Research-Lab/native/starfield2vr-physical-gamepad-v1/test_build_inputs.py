"""Exercise the real fixed build input admission without network or compilation."""
import importlib.util
from pathlib import Path
import json
import shutil
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("starfield2vr_build_ci", HERE / "build_ci.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class BuildInputTests(unittest.TestCase):
    def test_toolchain_and_runtime_floor_requires_concrete_versions(self):
        for version in (None, "", "unknown", "14.44.35211", "v14.50.1.0", "14.51-maybe"):
            self.assertFalse(build.version_at_least(version, (14, 51)))
        for version in ("14.51", "14.51.36600", "v14.60.1.0"):
            self.assertTrue(build.version_at_least(version, (14, 51)))

    def copy_bundle(self, root):
        for name in ("physical-gamepad-mode.patch.b64", "candidate-manifest.json", "dependency-lock.json"):
            shutil.copyfile(HERE / name, root / name)

    def test_actual_frozen_bundle_and_twelve_dependency_identities(self):
        lock, manifest = build.read_bundle(HERE)
        self.assertEqual(len(manifest["changes"]), 17)
        self.assertEqual(len(lock["dependencies"]), 12)

    def test_patch_corruption_refuses_before_any_build_effect(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.copy_bundle(root)
            with (root / "physical-gamepad-mode.patch.b64").open("ab") as stream:
                stream.write(b"AAAA")
            with self.assertRaisesRegex(ValueError, "CANDIDATE_INPUT_DIGEST_MISMATCH"):
                build.read_bundle(root)

    def test_manifest_corruption_refuses_before_any_build_effect(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            self.copy_bundle(root)
            with (root / "candidate-manifest.json").open("ab") as stream:
                stream.write(b" ")
            with self.assertRaisesRegex(ValueError, "CANDIDATE_INPUT_DIGEST_MISMATCH"):
                build.read_bundle(root)

    def test_duplicate_dependency_and_authority_claim_are_rejected(self):
        for modification, reason in (("duplicate", "DEPENDENCY_LOCK_DIGEST_MISMATCH"), ("authority", "DEPENDENCY_LOCK_DIGEST_MISMATCH")):
            with self.subTest(modification=modification), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                self.copy_bundle(root)
                path = root / "dependency-lock.json"
                lock = json.loads(path.read_text())
                if modification == "duplicate":
                    lock["dependencies"][-1] = dict(lock["dependencies"][0])
                else:
                    lock["qualificationGranted"] = True
                path.write_text(json.dumps(lock))
                with self.assertRaisesRegex(ValueError, reason):
                    build.read_bundle(root)


if __name__ == "__main__":
    unittest.main()
