"""Exercise the real fixed build input admission without network or compilation."""
import importlib.util
from pathlib import Path
import json
import os
import shutil
import subprocess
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

    def test_literal_dependency_includes_require_build_root_layout(self):
        # These are all nine literal _deps include paths in the pinned upstream.
        headers = ("Src/PlatformHelpers.h", "Src/d3dx12.h", "Inc/SpriteBatch.h",
                   "Inc/CommonStates.h", "Inc/DescriptorHeap.h", "Inc/ResourceUploadBatch.h",
                   "Inc/ScreenGrab.h", "Inc/SimpleMath.h", "Inc/VertexTypes.h")
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = root / "source"
            source.mkdir()
            includes = ["_deps/directxtk12-src/" + name for name in headers]
            (source / "renderer.cpp").write_text("\n".join("#include <" + name + ">" for name in includes))
            misplaced = root / "dependencies" / "directxtk12"
            for name in headers:
                target = misplaced / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("#pragma once\n")
            with self.assertRaisesRegex(ValueError, "DEPENDENCY_INCLUDE_LAYOUT_MISSING"):
                build.verify_dependency_include_layout(source, root / "build")
            destination = build.dependency_checkout_path(root, "directxtk12")
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(misplaced), str(destination))
            self.assertEqual(build.verify_dependency_include_layout(source, root / "build"), sorted(includes))
            (destination / headers[0]).unlink()
            with self.assertRaisesRegex(ValueError, "DEPENDENCY_INCLUDE_LAYOUT_MISSING"):
                build.verify_dependency_include_layout(source, root / "build")

    def test_checkout_override_preserves_exact_bytes_under_autocrlf(self):
        # Exercise real Git checkout conversion, including on the Windows runner.
        names = ("physical-gamepad-mode.patch.b64", "candidate-manifest.json", "dependency-lock.json")
        env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_CONFIG_")}
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)

            def git(*args, environment=env):
                subprocess.run(["git", *args], cwd=root, env=environment, check=True,
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE)

            git("init", "--quiet")
            git("config", "core.autocrlf", "true")
            self.copy_bundle(root)
            git("-c", "core.autocrlf=false", "add", "--", *names)
            for name in names:
                (root / name).unlink()
            git("checkout-index", "--all")
            self.assertIn(b"\r\n", (root / "candidate-manifest.json").read_bytes())
            with self.assertRaisesRegex(ValueError, "CANDIDATE_INPUT_DIGEST_MISMATCH"):
                build.read_bundle(root)
            for name in names:
                (root / name).unlink()
            fixed_env = dict(env, GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="core.autocrlf", GIT_CONFIG_VALUE_0="false")
            git("checkout-index", "--all", environment=fixed_env)
            for name in names:
                self.assertEqual((root / name).read_bytes(), (HERE / name).read_bytes())
            build.read_bundle(root)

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
