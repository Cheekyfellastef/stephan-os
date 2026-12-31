# Starfield2VR physical Xbox: isolated Windows build candidate

This is a prepared extension of the existing Starfield Native Build Boundary Proof workflow. It has not run on Windows. It adds no native command, controller, task, provider-selection permission or installation route.

## Source and outcome

The input is Kingmemarley/Starfield2VR v1.3.0 source at commit `905cc4c86b687734f05d9b49a6b123aeaec48007`, Git tree `4312f5686f57693d9114ac650dc3cf35105cacc1`, plus the frozen physical-gamepad patch:

- Patch SHA-256: `1416be9fa95c8bdd5574eded34c9d57173a1c1e3564f1e6b5c656662a6b514e0`.
- Candidate manifest SHA-256: `c631d196b32ddf5715b03b476ccbf6e31bfe730f1909f1ef5dd9381e900df99c`.
- Dependency lock SHA-256: `b8ccb0b28dd872aa9dab83eff5d1dd9adfec7e5a07ccb453f7579cd06aee0534`.

The script verifies the source checkout, every changed upstream blob, exact patched bytes and the complete 17-file changed set. It applies the already reviewed source patch without altering it. The patch still defaults to the upstream Touch route; enabling physical mode remains a separately qualified profile choice.

The repository bundle stores the frozen patch as base64 in `physical-gamepad-mode.patch.b64`. This preserves its exact bytes through text checkouts without introducing unified-diff context whitespace into the enclosing repository change. The script decodes it strictly and checks the original patch SHA-256 before applying it; the retained build artifact contains the original decoded patch.

A successful build would produce `COMPILED_UNQUALIFIED_CANDIDATE`, two AMD64 DLL artifacts and a build receipt. It would be a **local v1.3.0 derivative**, not the official v1.3.0 binary. Keep its version, provenance and local patch distinct from the official updater's package. The proof says nothing about a real physical Xbox, Meta runtime, Air Link, a loaded save or headset playability.

## Existing owner and publication location

Retain the existing owners: #1591 product, #1769 readiness/build continuation, #1595 Battle Bridge runtime worker, #1596 discovery/freshness, and #1904 qualification/promotion/recovery. #2707 remains the separate Hybrid AER programme.

The committed paired-observer README identifies the original retained branch `feature/starfield-native-monitor-splash-20261106`. Its observed head was `e14ffc78ab2b6b609d2d905c80fcd4bf200f5098`; PR #3512, “Build and observe paired Starfield eye sources through a guarded native route”, is merged. A bounded open-PR search found no open PR for that branch. This is source-continuity evidence, not a live publication lease.

The proposed repository changes are a new inert candidate/input directory plus one extra job and path filter in the **existing** `.github/workflows/starfield-native-build-proof.yml`. Its existing two jobs remain intact. The native `BUILD_STARFIELD_VR_PAIRED_OBSERVER` operation stays fixed to its old stage, source recipe and five artifacts; it cannot be relabelled to execute this fork.

Current source baseline for this preparation is protected main `cb3c4ff9f226d3988358c8c55b080c13e259148e`. The existing workflow blob is `0ddcff1a3a32772c6186d5a8377b46cfa48f6a60`.

## Build method

The proposed new job runs on a GitHub-hosted `windows-2025` worker. It keeps `contents: read`, exact PR-head checkout, disabled checkout credentials and the existing PR concurrency. It uses only pinned action commits. It neither publishes a release nor visits the game PC.

1. Install CMake 3.31.6 and Ninja 1.12.1 through pinned `lukka/get-cmake@a1a8216777d3cbbf5602c73b9ddd3e98257ecdc4`. Both caches are disabled, forcing the action's archive verification. The pinned catalog binds the Windows archives to `d163cd3ab4959b0a53fa8988f2ddbd2e6c501658201e6a154386bad9dbe4f836` and `f550fec705b6d6ff58f2db3c374c2277a37691678d6aba463adcbb129108467a`.
2. Discover the installed C++ Visual Studio instance using the runner's existing `vswhere`, then initialize its x64 compiler environment.
3. Require actual VCTools 14.51 or newer and an installed x64 VC runtime at least 14.51. Later require CMake to identify the selected compiler as MSVC 19.51 or newer. Missing or older observations fail the build precondition; the script does not install Visual Studio or a runtime.
4. Fetch the fixed upstream commit and all 12 fixed dependency commits into a new directory under the disposable runner's temporary directory. Do not initialize the unused CommonLibSF root submodule.
5. Apply and verify the frozen patch, then configure the exact Steam 1.16.244 SDK-lite preset. Every FetchContent source has an explicit verified checkout and network fetches are disabled during CMake configuration. Disable system JsonCpp, optional tests/docs/amalgamation and package registries. Supply the pinned Zycore checkout directly.
6. Supply and verify the actual C and C++ compiler, Ninja and DXC paths. Preserve CMakeCache and compiler identification in the artifact. Build only the `starfield_vr` target, with two-way Ninja parallelism.
7. Compile and run only the isolated controller-configuration unit executable with MSVC. It exercises configuration files and immutable mode selection in the runner. The mod DLL is never loaded.
8. Reverify changed source bytes and clean tracked working copies. Verify AMD64 DLL headers and the upstream shipping loader Git blob. Preserve notices, patch, lock, manifest, logs and a receipt with every native gameplay/qualification/installation claim false.

The 1.16.244 CMake source disables its game-copy post-build branch. The script also binds `STARFIELD_GAME_DIR` to a deliberately absent location inside its disposable workspace and rejects that location being created. It does not point at any real game directory.

## Dependency closure

All dependency trees were inspected without truncation. The fixed closure contains:

| Name | Repository | Commit |
| --- | --- | --- |
| spdlog | gabime/spdlog | 7c02e204c92545f869e2f04edaab1f19fe8b19fd |
| GLM | g-truc/glm | bf71a834948186f4097caa076cd2663c69a10e1e |
| ImGui | ocornut/imgui | 85b2fe8486190fa9326565a2fb5fccb6caea4396 |
| bddisasm | bitdefender/bddisasm | 70db095765ab2066dd88dfb7bbcc42259ed167c5 |
| kananlib | cursey/kananlib | 43cb5353615dcbc5d4945b1b9ab685b11e8b0d37 |
| Safetyhook | cursey/safetyhook | b046e123dc69821f2c375161e0adef3c6d9c9db4 |
| OpenXR SDK | KhronosGroup/OpenXR-SDK | 458984d7f59d1ae6dc1b597d94b02e4f7132eaba |
| DirectXTK12 | microsoft/DirectXTK12 | be5dfc7e391aefaa4eeab8e8a08f7e2669e56cbb |
| OpenVR | ValveSoftware/openvr | 4c85abcb7f7f1f02adaf3812018c99fc593bc341 |
| ViGEmClient | nefarius/ViGEmClient | b66d02d57e32cc8595369c53418b843e958649b4 |
| Zydis | zyantific/zydis | 1ba75aeefae37094c7be8eba07ff81d4fe0f1f20 |
| Zycore | zyantific/zycore-c | 1401fb85ac313f6605ec795c52bf99ea3f292a69 |

OpenVR's upstream moving tag v1.16.8 and Safetyhook's Zydis v4.0.0 tag are replaced by their observed commit bindings through prepopulated FetchContent source directories. Zydis contains the sole gitlink in this closure, to the pinned Zycore commit. Its CMake receives `ZYAN_ZYCORE_PATH` directly.

The packaged `shipping/openxr_loader.dll` is an upstream prebuilt binary, Git blob `a419292ffe66044baa0e1c67e249585419e27316`. Its actual bytes are hashed independently. The build does not claim that this shipped loader was rebuilt from the SDK source, even though the SDK participates in linking.

## Toolchain limits and actual evidence still required

The upstream source build document says Visual Studio 2022 or newer, while the release README states an x64 runtime floor of 14.51. Those are different claims. This prepared job conservatively requires the latter compiler/runtime generation; it does not assert that every upstream translation unit intrinsically requires that compiler.

The Windows 2022 runner inventory currently lists VS2022 17.14 and a 14.44 debug runtime. The runner project's newer transition announcement says Windows 2025 images now carry VS2027, while its general README still has older inventory. Consequently this recipe does not infer actual compiler sufficiency from the runner label. Live tool versions and CMake's selected compiler must satisfy the explicit preconditions.

MSVC, SDK and DXC come from the hosted image and their actual identity is recorded. This is a replayable source-bound build recipe, **not demonstrated byte-for-byte reproducibility across image updates**. DXC compiles DirectXTK12 shaders; compiler and SDK changes can change generated code. No hosted build, MSVC unit result or binary output has yet been observed for this prepared job.

The real native qualification remains a separate original-owner step: isolated provider staging, actual Xbox enumeration and hotplug, Quest 3 seated tracking, Meta OpenXR/Air Link behavior, menus and controls, identified save/load, normal exit, and verified complete provider/profile restoration. Nothing in this CI result authorizes activation or supplies those observations.

## Verification performed on the preparation

- The five portable build-input checks pass.
- Python syntax and workflow YAML parse.
- The base workflow matches its exact protected Git blob.
- Independent review found and repaired dependency-lock and actual-tool binding gaps.
- The physical-gamepad patch and its manifest remain byte-identical to the previously frozen candidate.
- The prepared diff must still undergo normal source review and hosted execution.

## Primary source references

- [Pinned upstream build instructions](https://github.com/Kingmemarley/Starfield2VR/blob/905cc4c86b687734f05d9b49a6b123aeaec48007/BUILDING.md)
- [Pinned presets](https://github.com/Kingmemarley/Starfield2VR/blob/905cc4c86b687734f05d9b49a6b123aeaec48007/CMakePresets.json)
- [Pinned vrcore dependencies](https://github.com/Kingmemarley/Starfield2VR/blob/905cc4c86b687734f05d9b49a6b123aeaec48007/extern/vrcore/CMakeLists.txt)
- [Pinned upstream release workflow](https://github.com/Kingmemarley/Starfield2VR/blob/905cc4c86b687734f05d9b49a6b123aeaec48007/.github/workflows/dev-release.yml)
- [Existing native owner and scope](https://github.com/Cheekyfellastef/stephan-os/blob/cb3c4ff9f226d3988358c8c55b080c13e259148e/VR-Research-Lab/native/starfield-paired-observer-v1/README.md)
- [Existing native build workflow](https://github.com/Cheekyfellastef/stephan-os/blob/cb3c4ff9f226d3988358c8c55b080c13e259148e/.github/workflows/starfield-native-build-proof.yml)
- [Pinned tool archive catalog](https://github.com/lukka/get-cmake/blob/a1a8216777d3cbbf5602c73b9ddd3e98257ecdc4/src/releases-catalog.ts)
- [Windows image transition notice](https://github.com/actions/runner-images/issues/15373)

The upstream dev-release workflow is not used unchanged: it still targets the older 1.16.236 preset, has floating setup/action selectors and includes release publication.
