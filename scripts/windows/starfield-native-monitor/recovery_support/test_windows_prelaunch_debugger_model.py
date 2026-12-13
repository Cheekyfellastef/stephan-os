"""Pure injected models only: no Windows DLL or process operation is executed."""
from collections import deque
from types import SimpleNamespace
import threading
import unittest
from unittest.mock import patch

import importlib.util
from pathlib import Path
import sys

spec = importlib.util.spec_from_file_location("_debugger_models", Path(__file__).with_name("windows_prelaunch_debugger.py"))
backend = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = backend
spec.loader.exec_module(backend)
BorrowedTarget, DebuggerHeld, WindowsPrelaunchDebugger = backend.BorrowedTarget, backend.DebuggerHeld, backend.WindowsPrelaunchDebugger


class ApiModel:
    def __init__(self, targets):
        self.targets = {t.handle: t for t in targets}
        self.dead, self.events, self.calls = set(), deque(), []
        self.fail = None
        self.pending_pid = None
        self.signal_exit = True

    def call(self, name, value=None):
        self.calls.append((name, value))
        if self.fail == name:
            raise OSError(5, "synthetic " + name)

    def key(self, handle):
        self.call("key", handle)
        t = self.targets[handle]
        return t.pid, t.birth

    def identity(self, handle):
        self.call("identity", handle)
        t = self.targets[handle]
        return t.pid, t.birth, t.image

    def wait(self, handle, milliseconds):
        self.call("wait", handle)
        return handle in self.dead

    def attach(self, pid):
        self.call("attach", pid)
        t = next(t for t in self.targets.values() if t.pid == pid)
        self.events.append(self.event(3, t))

    @staticmethod
    def event(code, t, exit_code=0x53564652):
        return SimpleNamespace(code=code, pid=t.pid, tid=t.pid + 1,
            u=SimpleNamespace(create=SimpleNamespace(hProcess=t.handle, hFile=1000+t.handle),
                              exit=SimpleNamespace(exitCode=exit_code)))

    def prearm(self):
        self.call("prearm")

    def detach(self, pid):
        self.call("detach", pid)

    def receive(self, milliseconds):
        self.call("receive")
        return self.events.popleft() if self.events else None

    def close_event_file(self, event):
        self.call("close_event_file", event.pid)

    def proceed(self, event):
        self.call("proceed", event.pid)
        if event.code == 5 and self.signal_exit:
            self.dead.add(next(t.handle for t in self.targets.values() if t.pid == event.pid))

    def terminate(self, handle, code):
        self.call("terminate", handle)
        t = self.targets[handle]
        if t.role == "splash":
            self.events.append(self.event(5, t, code))
        elif self.signal_exit:
            self.dead.add(handle)

    def exit_code(self, handle):
        self.call("exit_code", handle)
        return 0x53564652


class HostModel:
    """Explicitly synthetic host capability; not an execution authorization."""
    def __init__(self, grant):
        self.grant, self.allowed, self.effects = grant, True, []

    def require_backend_effect(self, backend, operation, target, grant):
        if grant is not self.grant or not self.allowed:
            raise DebuggerHeld("SYNTHETIC_GRANT_REFUSED")
        self.effects.append(operation)


class DebuggerModel(unittest.TestCase):
    def setUp(self):
        self.custody = patch.object(WindowsPrelaunchDebugger, "_uncertain", [])
        self.custody.start()
        self.addCleanup(self.custody.stop)
        self.anchor = BorrowedTarget("anchor", 10, 101, 1001, r"C:\fixture\python.exe")
        self.splash = BorrowedTarget("splash", 20, 102, 1002, r"C:\fixture\splash.exe")
        self.python = BorrowedTarget("python", 30, 103, 1003, r"C:\fixture\python.exe")
        self.api = ApiModel((self.anchor, self.splash, self.python))
        self.grant = object()
        self.host = HostModel(self.grant)
        self.clock_value = 0
        def clock():
            self.clock_value += 0.001
            return self.clock_value
        self.backend = WindowsPrelaunchDebugger(self.host, self.grant, api=self.api, monotonic=clock)

    def held_splash(self):
        self.backend.prearm(self.anchor)
        return self.backend.quiesce_splash(self.splash)

    def test_exact_effect_order_requires_prearm_before_controller_attach(self):
        token = self.held_splash()
        effect_names = [(name, value) for name, value in self.api.calls
                        if name in {"attach", "prearm", "detach", "terminate", "proceed"}]
        self.assertEqual(effect_names, [("attach", 101), ("prearm", None), ("detach", 101), ("attach", 102)])
        self.backend.verify_quiescence(token)
        splash = self.backend.retire_splash(token)
        python = self.backend.retire_python(self.python)
        self.assertEqual(self.backend.state, "CONTROLLERS_EXITED")
        self.assertTrue(splash["signaled"] and python["signaled"])
        self.assertEqual([v for n, v in self.api.calls if n == "terminate"], [20, 30])
        self.assertEqual(self.backend._uncertain, [])

    def test_missing_or_foreign_grant_prevents_native_api_construction(self):
        for grant in (None, object(), {"approved": True}):
            with self.assertRaises(DebuggerHeld):
                WindowsPrelaunchDebugger(self.host, grant, api=self.api)
        self.assertEqual(self.api.calls, [])

    def test_no_controller_attach_before_successful_prearm(self):
        with self.assertRaises(DebuggerHeld):
            self.backend.quiesce_splash(self.splash)
        self.assertEqual(self.api.calls, [])
        self.api.fail = "prearm"
        with self.assertRaises(OSError):
            self.backend.prearm(self.anchor)
        self.assertEqual([v for n, v in self.api.calls if n == "attach"], [101])
        self.assertEqual(self.backend.state, "UNCERTAIN")
        self.assertIn(self.backend, self.backend._uncertain)

    def test_each_anchor_partial_failure_retains_graph_without_controller_effect(self):
        for operation in ("attach", "prearm", "receive", "close_event_file", "detach"):
            with self.subTest(operation=operation), patch.object(WindowsPrelaunchDebugger, "_uncertain", []):
                api = ApiModel((self.anchor, self.splash, self.python))
                backend = WindowsPrelaunchDebugger(self.host, self.grant, api=api)
                api.fail = operation
                with self.assertRaises(OSError):
                    backend.prearm(self.anchor)
                self.assertIn(backend, backend._uncertain)
                self.assertFalse(any(n == "attach" and v == 102 or n == "terminate" for n, v in api.calls))
                with self.assertRaises(DebuggerHeld):
                    WindowsPrelaunchDebugger(self.host, self.grant, api=api)

    def test_detach_abort_never_reports_exit_or_permits_python_retirement(self):
        token = self.held_splash()
        self.backend.abort(token)
        self.assertEqual(self.backend.state, "ABORTED")
        self.assertEqual(self.backend.exits, {})
        with self.assertRaises(DebuggerHeld):
            self.backend.retire_python(self.python)
        self.assertFalse(any(n == "terminate" for n, _ in self.api.calls))

    def test_failed_abort_retains_pending_event_and_same_graph(self):
        token = self.held_splash()
        event = self.backend.pending
        self.api.fail = "detach"
        with self.assertRaises(OSError):
            self.backend.abort(token)
        self.assertIs(self.backend.pending, event)
        self.assertIn(self.backend, self.backend._uncertain)
        self.assertFalse(any(n == "terminate" for n, _ in self.api.calls))

    def test_foreign_token_or_revoked_host_grant_cannot_retire(self):
        token = self.held_splash()
        with self.assertRaises(DebuggerHeld):
            self.backend.retire_splash(object())
        self.host.allowed = False
        with self.assertRaises(DebuggerHeld):
            self.backend.retire_splash(token)
        self.assertFalse(any(n == "terminate" for n, _ in self.api.calls))

    def test_wrong_thread_has_no_effect(self):
        token = self.held_splash()
        errors = []
        before = list(self.api.calls)
        def work():
            try:
                self.backend.retire_splash(token)
            except DebuggerHeld as error:
                errors.append(str(error))
        thread = threading.Thread(target=work)
        thread.start()
        thread.join(2)
        self.assertFalse(thread.is_alive())
        self.assertEqual(len(errors), 1)
        self.assertEqual(self.api.calls, before)

    def test_foreign_initial_event_is_retained_and_never_continued(self):
        self.backend.prearm(self.anchor)
        self.api.events.append(self.api.event(3, self.python))
        with self.assertRaisesRegex(DebuggerHeld, "EVENT_IDENTITY"):
            self.backend.quiesce_splash(self.splash)
        self.assertEqual(self.backend.pending.pid, self.python.pid)
        self.assertIn(self.backend, self.backend._uncertain)
        self.assertFalse(any(n in {"terminate", "proceed"} for n, _ in self.api.calls))

    def test_retained_identity_drift_blocks_effect(self):
        token = self.held_splash()
        old = self.api.targets[20]
        self.api.targets[20] = BorrowedTarget(old.role, old.handle, old.pid, old.birth+1, old.image)
        with self.assertRaises(DebuggerHeld):
            self.backend.retire_splash(token)
        self.assertFalse(any(n == "terminate" for n, _ in self.api.calls))

    def test_termination_or_event_failure_keeps_custody_and_blocks_python(self):
        for operation in ("terminate", "proceed", "receive", "exit_code"):
            with self.subTest(operation=operation), patch.object(WindowsPrelaunchDebugger, "_uncertain", []):
                api = ApiModel((self.anchor, self.splash, self.python))
                backend = WindowsPrelaunchDebugger(self.host, self.grant, api=api)
                backend.prearm(self.anchor)
                token = backend.quiesce_splash(self.splash)
                api.fail = operation
                with self.assertRaises(OSError):
                    backend.retire_splash(token)
                self.assertIn(backend, backend._uncertain)
                with self.assertRaises(DebuggerHeld):
                    backend.retire_python(self.python)
                self.assertNotIn(("terminate", 30), api.calls)

    def test_exit_event_without_native_signal_is_not_retirement(self):
        token = self.held_splash()
        self.api.signal_exit = False
        with self.assertRaisesRegex(DebuggerHeld, "EXIT_NOT_OBSERVED"):
            self.backend.retire_splash(token)
        self.assertEqual(self.backend.exits, {})
        self.assertIn(self.backend, self.backend._uncertain)

    def test_exit_event_and_retained_code_must_agree(self):
        token = self.held_splash()
        with patch.object(self.api, "exit_code", return_value=259):
            with self.assertRaisesRegex(DebuggerHeld, "EXIT_DIFFER"):
                self.backend.retire_splash(token)
        self.assertEqual(self.backend.exits, {})

    def test_python_failure_preserves_prior_actual_splash_exit(self):
        token = self.held_splash()
        record = self.backend.retire_splash(token)
        self.api.fail = "terminate"
        with self.assertRaises(OSError):
            self.backend.retire_python(self.python)
        self.assertEqual(self.backend.exits, {"splash": record})
        self.assertIn(self.backend, self.backend._uncertain)


if __name__ == "__main__":
    unittest.main()
