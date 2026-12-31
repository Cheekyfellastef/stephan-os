"""Pure full-argument validation for the original prelaunch controller pair.

The host supplies argv from CommandLineToArgvW after a retained-handle-bracketed
native observation. Success validates argument content only. It does not prove
loaded code, image-file identity, parent birth, liveness or recovery admission.
"""
import hashlib
import json
import re

OLD_LAUNCHER_SHA256 = "9ef97d89865fec017551b15bd3ad7ee55597e615cfc47732089b700a57cfe190"
INSTALLED = r"C:\Users\Stephan Callear\Documents\GitHub\stephan-os"
LAUNCHER = INSTALLED + r"\scripts\windows\launch-starfield-vr-with-splash.ps1"
BRIDGE = INSTALLED + r"\scripts\windows\starfield-native-monitor\splash_monitor_bridge.py"


class ArgumentError(RuntimeError):
    pass


def _require(value, reason):
    if value is not True:
        raise ArgumentError(reason)


def _argv(value):
    _require(type(value) is tuple and 1 <= len(value) <= 128
             and all(type(x) is str and len(x) < 32768 and "\0" not in x for x in value)
             and sum(len(x) for x in value) < 32768,
             "BOUNDED_PARSED_ARGV_REQUIRED")
    # Exact pathname/object binding belongs to the native PinPort. Merely an
    # absolute string is not trusted executable/source provenance.
    _require(re.fullmatch(r"[A-Za-z]:\\[^\r\n]+\.exe", value[0]) is not None,
             "ABSOLUTE_EXECUTABLE_ARGUMENT_REQUIRED")


def original_bootstrap(raw):
    _require(type(raw) is bytes and hashlib.sha256(raw).hexdigest() == OLD_LAUNCHER_SHA256,
             "EXACT_ORIGINAL_LAUNCHER_BYTES_REQUIRED")
    start = b"$monitorBootstrap = @'\r\n"
    _require(raw.count(start) == 1, "UNIQUE_ORIGINAL_BOOTSTRAP_REQUIRED")
    after = raw.index(start) + len(start)
    end = raw.find(b"\r\n'@", after)
    _require(end > after and end - after <= 8192, "ORIGINAL_BOOTSTRAP_BOUND")
    return raw[after:end].decode("utf-8", errors="strict")


def validate_original_arguments(raw_launcher, python_argv, splash_argv, *, parent_pid, parent_filetime):
    _argv(python_argv)
    _argv(splash_argv)
    _require(type(parent_pid) is int and 0 < parent_pid <= 0xffffffff
             and type(parent_filetime) is int and 0 < parent_filetime < 2**64,
             "RETAINED_PARENT_KEY_REQUIRED")
    _require(len(python_argv) == 14 and len(splash_argv) == 6,
             "EXACT_CONTROLLER_ARGV_LENGTH_REQUIRED")
    bootstrap = original_bootstrap(raw_launcher)
    channel = python_argv[-1]
    _require(re.fullmatch(r"[0-9a-f]{32}", channel) is not None, "CHANNEL_SHAPE_INVALID")
    _require(python_argv[1:] == ("-I", "-S", "-B", "-u", "-c", bootstrap, BRIDGE,
             "--parent-pid", str(parent_pid), "--parent-filetime", str(parent_filetime),
             "--channel", channel), "ORIGINAL_PYTHON_ARGUMENTS_MISMATCH")
    _require(splash_argv[1:] == ("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", LAUNCHER),
             "ORIGINAL_SPLASH_ARGUMENTS_MISMATCH")
    sha = lambda value: hashlib.sha256(json.dumps(value, ensure_ascii=True,
        separators=(",", ":")).encode("ascii")).hexdigest()
    return {"pythonArgvSha256": sha(python_argv), "splashArgvSha256": sha(splash_argv),
            "pythonImageArgument": python_argv[0], "splashImageArgument": splash_argv[0],
            "bridgeArgument": BRIDGE, "launcherArgument": LAUNCHER, "channel": channel,
            "argumentContentMatched": True, "imageObjectsAuthenticated": False,
            "loadedCodeAttested": False, "runtimeAdmission": False}


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
