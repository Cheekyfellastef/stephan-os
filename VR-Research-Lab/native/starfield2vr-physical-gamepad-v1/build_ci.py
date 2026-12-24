"""Fixed artifact-only Windows CI build; never loads the mod or touches a game.

This script is preparation, not a registered Battle Bridge command. It requires
the existing hosted CI job to supply a Visual Studio x64 tool environment.
"""
from __future__ import annotations

import hashlib
import base64
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import struct
import subprocess
import tempfile
import time

SOURCE = "905cc4c86b687734f05d9b49a6b123aeaec48007"
SOURCE_TREE = "4312f5686f57693d9114ac650dc3cf35105cacc1"
PATCH_SHA256 = "1416be9fa95c8bdd5574eded34c9d57173a1c1e3564f1e6b5c656662a6b514e0"
MANIFEST_SHA256 = "c631d196b32ddf5715b03b476ccbf6e31bfe730f1909f1ef5dd9381e900df99c"
LOCK_SHA256 = "b8ccb0b28dd872aa9dab83eff5d1dd9adfec7e5a07ccb453f7579cd06aee0534"
NAMES = {"spdlog", "glm", "imgui", "bddisasm", "kananlib", "safetyhook", "openxr", "directxtk12", "openvr", "ViGEmClient", "Zydis", "Zycore"}
HERE = Path(__file__).resolve().parent


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def blob_sha(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()


def version_at_least(value, minimum):
    match = re.fullmatch(r"v?(\d+)\.(\d+)(?:\.\d+){0,2}", str(value or "").strip())
    return bool(match and tuple(map(int, match.groups())) >= minimum)


def read_patch(directory):
    try:
        patch = base64.b64decode((directory / "physical-gamepad-mode.patch.b64").read_bytes().strip(), validate=True)
    except ValueError as error:
        raise ValueError("CANDIDATE_INPUT_DIGEST_MISMATCH") from error
    if sha256(patch) != PATCH_SHA256:
        raise ValueError("CANDIDATE_INPUT_DIGEST_MISMATCH")
    return patch


def read_bundle(directory):
    patch = read_patch(directory)
    manifest_bytes = (directory / "candidate-manifest.json").read_bytes()
    if sha256(patch) != PATCH_SHA256 or sha256(manifest_bytes) != MANIFEST_SHA256:
        raise ValueError("CANDIDATE_INPUT_DIGEST_MISMATCH")
    manifest = json.loads(manifest_bytes)
    lock_bytes = (directory / "dependency-lock.json").read_bytes()
    if sha256(lock_bytes) != LOCK_SHA256:
        raise ValueError("DEPENDENCY_LOCK_DIGEST_MISMATCH")
    lock = json.loads(lock_bytes)
    if (lock.get("sourceCommit") != SOURCE or lock.get("sourceTree") != SOURCE_TREE
            or lock.get("repository") != "Kingmemarley/Starfield2VR"
            or lock.get("patchSha256") != PATCH_SHA256
            or lock.get("candidateManifestSha256") != MANIFEST_SHA256
            or manifest.get("baseCommit") != SOURCE):
        raise ValueError("CANDIDATE_SOURCE_IDENTITY_MISMATCH")
    dependencies = lock.get("dependencies", [])
    if len(dependencies) != len(NAMES) or {d.get("name") for d in dependencies} != NAMES:
        raise ValueError("DEPENDENCY_SET_MISMATCH")
    for dep in dependencies:
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", dep.get("repository", "")) or not re.fullmatch(r"[a-f0-9]{40}", dep.get("commit", "")):
            raise ValueError("DEPENDENCY_IDENTITY_INVALID")
    changes = manifest.get("changes", [])
    if len(changes) != 17 or len({c.get("path") for c in changes}) != 17:
        raise ValueError("CANDIDATE_PATH_SET_MISMATCH")
    for change in changes:
        path = PurePosixPath(change["path"])
        if path.is_absolute() or ".." in path.parts or "\\" in str(path) or str(path).startswith("."):
            raise ValueError("CANDIDATE_PATH_INVALID")
    for key in ("qualificationGranted", "installationAllowed", "gameLaunchAllowed"):
        if lock.get(key) is not False:
            raise ValueError("CANDIDATE_AUTHORITY_CLAIM_INVALID")
    return lock, manifest


def verify_candidate(source, manifest):
    for entry in manifest["changes"]:
        file = source.joinpath(*PurePosixPath(entry["path"]).parts)
        if file.is_symlink() or not file.is_file():
            raise ValueError("CANDIDATE_MEMBER_MISSING: " + entry["path"])
        raw = file.read_bytes()
        if len(raw) != entry["bytes"] or sha256(raw) != entry["sha256"] or blob_sha(raw) != entry["candidateGitBlob"]:
            raise ValueError("CANDIDATE_MEMBER_DIGEST_MISMATCH: " + entry["path"])


def dependency_checkout_path(workspace, name):
    # The pinned renderer includes DirectXTK headers through CMake's build root.
    if name == "directxtk12":
        return workspace / "build" / "_deps" / "directxtk12-src"
    return workspace / "dependencies" / name


def verify_dependency_include_layout(source, build):
    verified = set()
    extensions = {".c", ".cc", ".cpp", ".cxx", ".h", ".hh", ".hpp", ".hxx", ".inl", ".ipp"}
    pattern = re.compile(r'^\s*#\s*include\s*[<"](_deps[/\\][^>"]+)[>"]', re.MULTILINE)
    for file in source.rglob("*"):
        if file.is_file() and file.suffix.lower() in extensions:
            for include in pattern.findall(file.read_text(encoding="utf-8", errors="replace")):
                relative = PurePosixPath(include.replace("\\", "/"))
                if ".." in relative.parts or not build.joinpath(*relative.parts).is_file():
                    raise ValueError("DEPENDENCY_INCLUDE_LAYOUT_MISSING: " + str(relative))
                verified.add(str(relative))
    return sorted(verified)


def pe_x64_dll(path):
    raw = path.read_bytes()
    if len(raw) < 64 or raw[:2] != b"MZ":
        raise ValueError("ARTIFACT_NOT_PE: " + path.name)
    pe = struct.unpack_from("<I", raw, 60)[0]
    if pe > len(raw) - 24 or raw[pe:pe + 4] != b"PE\0\0":
        raise ValueError("ARTIFACT_PE_HEADER_INVALID: " + path.name)
    machine = struct.unpack_from("<H", raw, pe + 4)[0]
    characteristics = struct.unpack_from("<H", raw, pe + 22)[0]
    if machine != 0x8664 or not characteristics & 0x2000:
        raise ValueError("ARTIFACT_NOT_X64_DLL: " + path.name)
    return {"name": path.name, "bytes": len(raw), "sha256": sha256(raw), "gitBlob": blob_sha(raw), "machine": "AMD64", "dll": True}


def main():
    lock, manifest = read_bundle(HERE)
    if os.name != "nt" or os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_OS") != "Windows":
        raise RuntimeError("HOSTED_WINDOWS_CI_REQUIRED")
    runner_temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    output = runner_temp / "starfield2vr-xbox-artifact"
    if output.exists():
        raise RuntimeError("OUTPUT_ALREADY_EXISTS")
    output.mkdir()
    logs = output / "logs"
    logs.mkdir()
    workspace = Path(tempfile.mkdtemp(prefix="sfvr-fixed-build-", dir=runner_temp))
    # CMake receives no external project/toolchain override from the caller.
    env = os.environ.copy()
    for key in ("CC", "CXX", "CXXFLAGS", "CFLAGS", "LDFLAGS", "SHARED_LINKER_FLAGS", "CMAKE_TOOLCHAIN_FILE", "GH_TOKEN", "GITHUB_TOKEN"):
        env.pop(key, None)
    env["GIT_TERMINAL_PROMPT"] = "0"
    tools = {name: shutil.which(name) for name in ("git", "cmake", "ninja", "cl", "dxc")}
    tools["cmake"] = str(Path(os.environ["STEPHANOS_CMAKE_BIN"]) / "cmake.exe")
    tools["ninja"] = str(Path(os.environ["STEPHANOS_NINJA_BIN"]) / "ninja.exe")
    evidence = {"schemaVersion": "stephanos.starfield2vr-ci-build.v1", "state": "BUILDING",
                "repository": lock["repository"], "sourceCommit": SOURCE, "sourceTree": SOURCE_TREE,
                "patchSha256": PATCH_SHA256, "candidateManifestSha256": MANIFEST_SHA256, "dependencyLockSha256": LOCK_SHA256,
                "modifiedUpstreamCandidate": True, "gameVersion": "1.16.244", "physicalModeDefaultEnabled": False,
                "buildPassed": False, "configurationUnitTestPassed": False, "qualificationGranted": False, "nativeGameplayProven": False,
                "physicalXboxProven": False, "metaRuntimeProven": False, "installationPerformed": False,
                "gameLaunched": False, "runId": os.environ.get("GITHUB_RUN_ID"), "runAttempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
                "ownerSourceHead": None, "imageOS": os.environ.get("ImageOS"),
                "imageVersion": os.environ.get("ImageVersion"), "windowsSdkVersion": os.environ.get("WindowsSDKVersion"),
                "vcToolsVersion": os.environ.get("VCToolsVersion"), "tools": {}, "dependencies": [], "artifacts": []}
    stage_number = 0

    def run(args, cwd, timeout=180, capture=False):
        nonlocal stage_number
        stage_number += 1
        log_path = logs / (str(stage_number).zfill(3) + ".log")
        with log_path.open("wb") as log:
            log.write((json.dumps([str(a) for a in args]) + "\n").encode())
            log.flush()
            result = subprocess.run([str(a) for a in args], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                    stdout=log, stderr=subprocess.STDOUT, timeout=timeout, check=False)
        if result.returncode:
            raise RuntimeError("BUILD_STAGE_FAILED: " + log_path.name)
        return log_path.read_text(encoding="utf-8", errors="replace").split("\n", 1)[1].strip() if capture else ""

    def git(args, cwd, **kwargs):
        return run([tools["git"], "-c", "credential.helper=", "-c", "core.autocrlf=false", *args], cwd, **kwargs)

    def checkout(repository, commit, destination):
        destination.mkdir()
        git(["init", "--quiet"], destination)
        git(["remote", "add", "origin", "https://github.com/" + repository + ".git"], destination)
        git(["fetch", "--depth=1", "--no-tags", "origin", commit], destination, timeout=300)
        git(["checkout", "--detach", "FETCH_HEAD"], destination)
        if git(["rev-parse", "HEAD"], destination, capture=True) != commit:
            raise RuntimeError("FETCHED_COMMIT_MISMATCH")

    try:
        if any(not path for path in tools.values()):
            raise RuntimeError("REQUIRED_BUILD_TOOL_MISSING: " + ",".join(k for k, v in tools.items() if not v))
        for name, executable in tools.items():
            path = Path(executable).resolve(strict=True)
            evidence["tools"][name] = {"path": str(path), "sha256": sha256(path.read_bytes())}
        owner_head = git(["rev-parse", "HEAD"], Path(os.environ["GITHUB_WORKSPACE"]), capture=True)
        if owner_head != os.environ.get("STEPHANOS_BUILD_SOURCE_HEAD") or not re.fullmatch(r"[a-f0-9]{40}", owner_head):
            raise RuntimeError("OWNER_CHECKOUT_HEAD_MISMATCH")
        evidence["ownerSourceHead"] = owner_head
        if not version_at_least(evidence["vcToolsVersion"], (14, 51)):
            raise RuntimeError("MSVC_14_51_MINIMUM_UNPROVEN")
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64", 0,
                            winreg.KEY_READ | winreg.KEY_WOW64_64KEY) as key:
            runtime_version = winreg.QueryValueEx(key, "Version")[0]
            runtime_installed = winreg.QueryValueEx(key, "Installed")[0]
        evidence["hostX64RuntimeVersion"] = runtime_version
        if runtime_installed != 1 or not version_at_least(runtime_version, (14, 51)):
            raise RuntimeError("HOST_X64_RUNTIME_14_51_MINIMUM_UNPROVEN")
        cmake_version = run([tools["cmake"], "--version"], workspace, capture=True)
        ninja_version = run([tools["ninja"], "--version"], workspace, capture=True)
        if not cmake_version.startswith("cmake version 3.31.6\n") or ninja_version != "1.12.1":
            raise RuntimeError("FIXED_BUILD_TOOL_VERSION_MISMATCH")
        evidence["tools"]["cmake"]["version"] = "3.31.6"
        evidence["tools"]["ninja"]["version"] = "1.12.1"
        source = workspace / "source"
        checkout(lock["repository"], SOURCE, source)
        if git(["rev-parse", "HEAD^{tree}"], source, capture=True) != SOURCE_TREE:
            raise RuntimeError("UPSTREAM_TREE_MISMATCH")
        for entry in manifest["changes"]:
            if entry["baseGitBlob"] is not None:
                observed = git(["rev-parse", "HEAD:" + entry["path"]], source, capture=True)
                if observed != entry["baseGitBlob"]:
                    raise RuntimeError("UPSTREAM_MEMBER_MISMATCH")
        patch_file = workspace / "physical-gamepad-mode.patch"
        patch_file.write_bytes(read_patch(HERE))
        git(["apply", "--check", "--index", "--whitespace=error-all", patch_file], source)
        git(["apply", "--index", "--whitespace=error-all", patch_file], source)
        changed = set(git(["diff", "--cached", "--name-only"], source, capture=True).splitlines())
        if changed != {entry["path"] for entry in manifest["changes"]}:
            raise RuntimeError("PATCH_CHANGED_PATH_SET_MISMATCH")
        verify_candidate(source, manifest)
        build = workspace / "build"
        dependencies = workspace / "dependencies"
        dependencies.mkdir()
        overrides = []
        dependency_paths = {}
        for dep in lock["dependencies"]:
            destination = dependency_checkout_path(workspace, dep["name"])
            destination.parent.mkdir(parents=True, exist_ok=True)
            checkout(dep["repository"], dep["commit"], destination)
            dependency_paths[dep["name"]] = destination
            evidence["dependencies"].append(dict(dep))
            if dep["name"] != "Zycore":
                overrides.append("-DFETCHCONTENT_SOURCE_DIR_" + dep["name"].upper() + "=" + str(destination))
        evidence["verifiedDependencyIncludePaths"] = verify_dependency_include_layout(source, build)
        absent_game = workspace / "not-a-game-installation"
        if absent_game.exists():
            raise RuntimeError("UNEXPECTED_GAME_DESTINATION")
        controls = ["-DFETCHCONTENT_FULLY_DISCONNECTED=ON", "-DFETCHCONTENT_UPDATES_DISCONNECTED=ON",
                    "-DCMAKE_C_COMPILER=" + tools["cl"], "-DCMAKE_CXX_COMPILER=" + tools["cl"], "-DCMAKE_MAKE_PROGRAM=" + tools["ninja"],
                    "-DUSE_STARFIELD_SDK_LITE=ON", "-DSFVR_GAME_1_16_244=ON", "-DXBOX_STORE=OFF", "-DHOOK_METHOD=dxgi",
                    "-DBUILD_WITH_SYSTEM_JSONCPP=OFF", "-DBUILD_TESTING=OFF", "-DBUILD_TESTS=OFF", "-DBUILD_API_LAYERS=OFF",
                    "-DSAFETYHOOK_BUILD_TEST=OFF", "-DSAFETYHOOK_BUILD_DOCS=OFF", "-DSAFETYHOOK_BUILD_EXAMPLES=OFF",
                    "-DSAFETYHOOK_AMALGAMATE=OFF", "-DZYCORE_BUILD_TESTS=OFF", "-DZYCORE_BUILD_EXAMPLES=OFF",
                    "-DZYAN_ZYCORE_PATH=" + str(dependency_paths["Zycore"]), "-DCMAKE_DISABLE_FIND_PACKAGE_Doxygen=TRUE",
                    "-DCMAKE_DISABLE_FIND_PACKAGE_directxmath=TRUE", "-DCMAKE_DISABLE_FIND_PACKAGE_directx-headers=TRUE",
                    "-DCMAKE_FIND_USE_PACKAGE_REGISTRY=OFF", "-DCMAKE_FIND_USE_SYSTEM_PACKAGE_REGISTRY=OFF",
                    "-DSTARFIELD_GAME_DIR=" + str(absent_game), "-DDIRECTX_DXC_TOOL=" + tools["dxc"]]
        run([tools["cmake"], "--preset", lock["configurePreset"], "-S", source, "-B", build, *controls, *overrides], source, timeout=900)
        cache = (build / "CMakeCache.txt").read_text(encoding="utf-8")
        for key in ("USE_STARFIELD_SDK_LITE", "SFVR_GAME_1_16_244"):
            if not re.search(r"^" + key + r":[^=]+=ON$", cache, re.MULTILINE):
                raise RuntimeError("BUILD_CONFIGURATION_MISMATCH: " + key)
        if not re.search(r"^CMAKE_GENERATOR:INTERNAL=Ninja$", cache, re.MULTILINE):
            raise RuntimeError("BUILD_GENERATOR_MISMATCH")
        for key, expected in (("CMAKE_C_COMPILER", tools["cl"]), ("CMAKE_CXX_COMPILER", tools["cl"]), ("CMAKE_MAKE_PROGRAM", tools["ninja"]), ("DIRECTX_DXC_TOOL", tools["dxc"])):
            match = re.search(r"^" + key + r":[^=]+=(.+)$", cache, re.MULTILINE)
            if not match or Path(match.group(1)).resolve() != Path(expected).resolve():
                raise RuntimeError("CONFIGURED_BUILD_TOOL_MISMATCH: " + key)
        compiler = (build / "CMakeFiles" / "3.31.6" / "CMakeCXXCompiler.cmake").read_text(encoding="utf-8")
        if 'set(CMAKE_CXX_COMPILER_ID "MSVC")' not in compiler:
            raise RuntimeError("CONFIGURED_COMPILER_ID_MISMATCH")
        compiler_version = re.search(r'set\(CMAKE_CXX_COMPILER_VERSION "([^"]+)"\)', compiler)
        if not compiler_version or not version_at_least(compiler_version.group(1), (19, 51)):
            raise RuntimeError("CONFIGURED_MSVC_19_51_MINIMUM_UNPROVEN")
        evidence["configuredCompilerVersion"] = compiler_version.group(1)
        shutil.copyfile(build / "CMakeCache.txt", output / "CMakeCache.txt")
        shutil.copyfile(build / "CMakeFiles" / "3.31.6" / "CMakeCXXCompiler.cmake", output / "CMakeCXXCompiler.cmake")
        run([tools["cmake"], "--build", build, "--config", "Release", "--target", "starfield_vr", "--parallel", "2"], source, timeout=2400)
        config_test = workspace / "controller-mode-test.exe"
        run([tools["cl"], "/nologo", "/std:c++20", "/EHsc", "/W4", "/WX", "/I" + str(source / "extern" / "vrcore" / "include"),
             source / "tests" / "controller_mode_test.cpp", "/Fe" + str(config_test), "/Fo" + str(workspace / "controller-mode-test.obj")], workspace)
        run([config_test, workspace / "config-unit-data"], workspace, timeout=60)
        evidence["configurationUnitTestPassed"] = True
        verify_candidate(source, manifest)
        git(["diff", "--exit-code"], source)
        for dep in lock["dependencies"]:
            git(["diff", "--exit-code"], dependency_paths[dep["name"]])
        if absent_game.exists():
            raise RuntimeError("GAME_DESTINATION_CREATED")
        dll = build / "dxgi.dll"
        loader = source / "shipping" / "openxr_loader.dll"
        if blob_sha(loader.read_bytes()) != lock["shippingLoaderGitBlob"]:
            raise RuntimeError("SHIPPING_LOADER_IDENTITY_MISMATCH")
        for binary in (dll, loader):
            entry = pe_x64_dll(binary)
            evidence["artifacts"].append(entry)
            shutil.copyfile(binary, output / binary.name)
        for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
            shutil.copyfile(source / name, output / name)
        for name in ("candidate-manifest.json", "dependency-lock.json"):
            shutil.copyfile(HERE / name, output / name)
        shutil.copyfile(patch_file, output / "physical-gamepad-mode.patch")
        evidence["state"] = "COMPILED_UNQUALIFIED_CANDIDATE"
        evidence["buildPassed"] = True
    except Exception as error:
        evidence["state"] = "BUILD_FAILED"
        evidence["failure"] = str(error)
        raise
    finally:
        evidence["completedAtUtc"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        (output / "build-receipt.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print("COMPILED_UNQUALIFIED_CANDIDATE: " + str(output))


if __name__ == "__main__":
    main()
