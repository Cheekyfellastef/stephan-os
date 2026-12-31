"""Injected models only: no process creation, CIM or Windows calls."""
from dataclasses import dataclass
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import unittest

spec = importlib.util.spec_from_file_location("_command_models", Path(__file__).with_name("windows_command_observation.py"))
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)


@dataclass(frozen=True)
class Identity:
    pid: int
    created_filetime: int
    image: str


class Pins:
    def __init__(self):
        self.ids = (Identity(12, 134408039052032173, "python.exe"), Identity(11, 134408038000000001, "powershell.exe"))
        self.log = []
        self.die_at = None
        self.changed = False
    def retain(self, pid, expected):
        self.log.append(("retain", pid))
        return None if self.changed else expected
    def alive(self, identity):
        self.log.append(("alive", identity.pid))
        return len(self.log) != self.die_at
    def parse_command_line(self, value):
        self.log.append(("parse", value))
        return (value,)


def rows(pins):
    return [{"pid": i.pid, "parentPid": 11 if i.pid == 12 else 7, "name": i.image,
        "commandLine": "fixed " + i.image, "image": "C:\\" + i.image,
        "createdFileTime": str(i.created_filetime // 10 * 10)} for i in pins.ids]


class Reader:
    def __init__(self, value): self.value = value
    def query(self, pids): return self.value


class Child:
    def __init__(self, *, result=b"[]", error_output=b"", timeout=False, cleanup_failure=False):
        self.stdin, self.stdout, self.stderr = io.BytesIO(), io.BytesIO(), io.BytesIO()
        self.returncode = None
        self.result, self.timeout, self.cleanup_failure = result, timeout, cleanup_failure
        self.error_output = error_output
        self.effects, self.calls = [], 0
    def communicate(self, request=None, timeout=None):
        self.calls += 1
        if self.timeout and self.calls == 1:
            raise subprocess.TimeoutExpired("fixed helper", 10)
        self.returncode = 0 if self.returncode is None else self.returncode
        return self.result, self.error_output
    def poll(self): return self.returncode
    def terminate(self):
        self.effects.append("terminate fresh helper")
        if self.cleanup_failure: raise OSError("cleanup failed")
        self.returncode = 1
    def wait(self, timeout): return self.returncode


class Models(unittest.TestCase):
    def setUp(self): self.held = len(m.FixedCimPairReader._held)
    def tearDown(self): del m.FixedCimPairReader._held[self.held:]

    def test_native_birth_retained_and_precision_only_corroborated(self):
        pins = Pins()
        result = m.observe_commands(pins, pins.ids, Reader(rows(pins)))
        self.assertEqual(result[0].native_birth, 134408039052032173)
        self.assertEqual(result[0].cim_birth, 134408039052032170)
        self.assertEqual([e[0] for e in pins.log], ["retain", "alive"]*2 + ["parse"]*2 + ["retain", "alive"]*2)

    def test_exit_at_either_bracket_refused(self):
        for point in (2, 4, 8, 10):
            pins = Pins(); pins.die_at = point
            with self.subTest(point=point), self.assertRaises(m.CommandObservationError):
                m.observe_commands(pins, pins.ids, Reader(rows(pins)))

    def test_retained_object_mismatch_refused(self):
        pins = Pins(); pins.changed = True
        with self.assertRaises(m.CommandObservationError): m.observe_commands(pins, pins.ids, Reader(rows(pins)))

    def test_missing_duplicate_and_foreign_pid_refused(self):
        pins = Pins(); data = rows(pins)
        for value in ([], data[:1], data + data, [data[0], data[0]], [dict(data[0], pid=77), data[1]]):
            with self.subTest(value=value), self.assertRaises(m.CommandObservationError):
                m.observe_commands(pins, pins.ids, Reader(value))

    def test_incomplete_unknown_or_malformed_field_refused(self):
        pins = Pins(); data = rows(pins)
        for key, value in (("commandLine", None), ("commandLine", ""), ("commandLine", "a"*32768),
                           ("image", None), ("name", "a\0b"), ("parentPid", 0), ("parentPid", True),
                           ("createdFileTime", "nan"), ("createdFileTime", "９"*18), ("pid", True)):
            changed = [dict(data[0], **{key: value}), data[1]]
            with self.subTest(key=key, value=value), self.assertRaises(m.CommandObservationError):
                m.observe_commands(pins, pins.ids, Reader(changed))
        with self.assertRaises(m.CommandObservationError):
            m.observe_commands(pins, pins.ids, Reader([dict(data[0], approved=True), data[1]]))

    def test_birth_mismatch_refused(self):
        pins = Pins(); data = rows(pins); data[0]["createdFileTime"] = str(pins.ids[0].created_filetime + 10)
        with self.assertRaises(m.CommandObservationError): m.observe_commands(pins, pins.ids, Reader(data))

    def test_fixed_transport_no_shell_hidden_and_powershell_modules(self):
        captured = {}
        child = Child()
        def factory(command, **options): captured.update(command=command, options=options); return child
        reader = m.FixedCimPairReader(popen=factory)
        self.assertEqual(reader.query((12, 11)), [])
        self.assertEqual(captured["command"][0], m.POWERSHELL)
        self.assertFalse(captured["options"]["shell"])
        self.assertEqual(captured["options"]["creationflags"], 0x08000000)
        self.assertEqual(captured["options"]["env"]["PSModulePath"], r"C:\Windows\System32\WindowsPowerShell\v1.0\Modules")
        self.assertTrue(child.stdout.closed)
        self.assertIsNone(reader.child)

    def test_start_exception_retains_uncertainty_and_blocks_retry(self):
        def factory(*args, **kwargs): raise OSError("start uncertain")
        reader = m.FixedCimPairReader(popen=factory)
        with self.assertRaisesRegex(m.CommandObservationError, "START_UNCERTAIN"): reader.query((12, 11))
        self.assertIs(m.FixedCimPairReader._held[-1][0], reader)
        with self.assertRaisesRegex(m.CommandObservationError, "CUSTODY_INVALID"): reader.query((12, 11))

    def test_timeout_retires_only_fresh_helper_and_rejoins_readers(self):
        child = Child(timeout=True)
        reader = m.FixedCimPairReader(popen=lambda *a, **k: child)
        with self.assertRaisesRegex(m.CommandObservationError, "AFTER_HELPER_EXIT"): reader.query((12, 11))
        self.assertEqual(child.effects, ["terminate fresh helper"])
        self.assertEqual(child.calls, 2)
        self.assertTrue(child.stdout.closed)
        self.assertIsNone(reader.child)

    def test_cleanup_failure_preserves_both_errors_and_pipes(self):
        child = Child(timeout=True, cleanup_failure=True)
        reader = m.FixedCimPairReader(popen=lambda *a, **k: child)
        with self.assertRaises(BaseExceptionGroup) as caught: reader.query((12, 11))
        self.assertEqual(len(caught.exception.exceptions), 2)
        self.assertFalse(child.stdout.closed)
        self.assertIs(reader.child, child)

    def test_invalid_ids_have_no_spawn(self):
        def factory(*a, **k): self.fail("invalid query spawned a process")
        for pids in ((12,), (12, 12), (True, 12), (0, 12), (2**32, 12), [12, 11]):
            with self.subTest(pids=pids), self.assertRaises(m.CommandObservationError):
                m.FixedCimPairReader(popen=factory).query(pids)

    def test_malformed_and_duplicate_json_refused_after_exit(self):
        for value in (b"invalid", b'{"pid":1,"pid":2}', b"\xff"):
            child = Child(result=value)
            with self.subTest(value=value), self.assertRaises(m.CommandObservationError):
                m.FixedCimPairReader(popen=lambda *a, **k: child).query((12, 11))
            self.assertTrue(child.stdout.closed)

    def test_failed_helper_preserves_bounded_diagnostics_without_accepting_result(self):
        child = Child(error_output=b"EXACT_PAIR_REQUIRED" + b"x" * 5000)
        reader = m.FixedCimPairReader(popen=lambda *a, **k: child)
        with self.assertRaisesRegex(m.CommandObservationError, "RESULT_UNPROVEN"):
            reader.query((12, 11))
        self.assertEqual(reader.last_result["stderrBytes"], len(child.error_output))
        self.assertEqual(len(reader.last_result["stderrPreview"]), 4096)
        self.assertTrue(reader.last_result["stderrPreviewTruncated"])
        self.assertEqual(reader.last_result["helperExitCode"], 0)
        self.assertIsNone(reader.child)
        self.assertTrue(child.stderr.closed)

    def test_unresolved_helper_does_not_publish_terminal_diagnostics(self):
        child = Child(timeout=True, cleanup_failure=True)
        reader = m.FixedCimPairReader(popen=lambda *a, **k: child)
        with self.assertRaises(BaseExceptionGroup): reader.query((12, 11))
        self.assertIsNone(reader.last_result)
        self.assertIs(reader.child, child)


if __name__ == "__main__": unittest.main()
