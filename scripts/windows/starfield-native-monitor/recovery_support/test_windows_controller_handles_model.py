"""Pure injected handle ownership models; no native modules or processes."""
from dataclasses import dataclass
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest

spec = importlib.util.spec_from_file_location("_effect_handle_models", Path(__file__).with_name("windows_controller_handles.py"))
m = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = m
spec.loader.exec_module(m)


@dataclass(frozen=True)
class Identity:
    pid: int
    created_filetime: int
    image: str


@dataclass(frozen=True)
class Target:
    role: str
    handle: int
    pid: int
    birth: int
    image: str


class Queries:
    def __init__(self): self.live = True
    def retain(self, pid, expected): return expected
    def alive(self, identity): return self.live


class Host:
    def __init__(self):
        self.grant, self.closed_allowed = object(), True
        self.ids = {"python": Identity(12, 200, "python.exe"), "splash": Identity(11, 100, "powershell.exe")}
        self.deny = None
    def require_controller_handle(self, owner, operation, role, grant):
        if grant is not self.grant or operation == self.deny: raise RuntimeError("unauthenticated")
        if operation == "close-after-backend-terminal" and not self.closed_allowed: raise RuntimeError("debugger still attached")
        return self.ids.get(role)


class Api:
    def __init__(self):
        self.handles, self.opened, self.closed = {}, [], []
        self.start_error, self.close_error, self.drift, self.live, self.refuse = False, False, False, True, False
    def open(self, identity):
        self.opened.append(identity)
        if self.start_error: raise OSError("unacknowledged native outcome")
        if self.refuse: return 0
        handle = len(self.opened) + 100
        self.handles[handle] = identity
        return handle
    def identity(self, handle):
        value = self.handles[handle]
        return Identity(value.pid, value.created_filetime+1, value.image) if self.drift else value
    def alive(self, handle): return self.live
    def close(self, handle):
        self.closed.append(handle)
        if self.close_error: raise OSError("close uncertain")


class Models(unittest.TestCase):
    def setUp(self):
        self.held = len(m._HELD)
        self.host, self.query, self.api = Host(), Queries(), Api()
    def tearDown(self): del m._HELD[self.held:]  # Only synthetic objects exist.
    def owner(self, grant=None):
        return m.WindowsControllerHandles(self.host, self.host.grant if grant is None else grant,
            self.query, SimpleNamespace(BorrowedTarget=Target), api=self.api)

    def test_missing_authentication_has_no_open(self):
        with self.assertRaises(RuntimeError): self.owner(object())
        self.assertEqual(self.api.opened, [])

    def test_derived_exact_pair_and_explicit_close(self):
        owner = self.owner()
        targets = tuple(owner.retain(role) for role in ("splash", "python"))
        for target in targets: owner.revalidate(target)
        owner.close()
        self.assertTrue(owner.closed)
        self.assertEqual(len(self.api.closed), 2)

    def test_general_or_repeated_role_refused_before_open(self):
        owner = self.owner(); owner.retain("python")
        for role in ("python", "game", "12", None):
            with self.subTest(role=role), self.assertRaises(m.ControllerHandleError): owner.retain(role)
        self.assertEqual(len(self.api.opened), 1)

    def test_retired_query_identity_cannot_acquire_effect_rights(self):
        owner = self.owner(); self.query.live = False
        with self.assertRaises(m.ControllerHandleError): owner.retain("python")
        self.assertEqual(self.api.opened, [])

    def test_same_pid_cannot_be_both_controllers(self):
        self.host.ids["splash"] = self.host.ids["python"]
        owner = self.owner(); owner.retain("python")
        with self.assertRaises(m.ControllerHandleError): owner.retain("splash")
        self.assertEqual(len(self.api.opened), 1)

    def test_unacknowledged_open_retains_reserved_slot_and_blocks_retry(self):
        owner = self.owner(); self.api.start_error = True
        with self.assertRaises(OSError): owner.retain("python")
        self.assertIs(m._HELD[-1], owner)
        self.assertEqual(owner.slots["python"].state, "OPEN_UNACKNOWLEDGED")
        with self.assertRaises(m.ControllerHandleError): owner.retain("splash")
        with self.assertRaises(BaseExceptionGroup): owner.close()
        self.assertFalse(owner.closed)

    def test_wrong_birth_never_becomes_borrowed_target(self):
        owner = self.owner(); self.api.drift = True
        with self.assertRaises(m.ControllerHandleError): owner.retain("python")
        self.assertIsNone(owner.slots["python"].borrowed)
        self.assertIs(m._HELD[-1], owner)

    def test_changed_grant_or_process_refuses_revalidation(self):
        owner = self.owner(); target = owner.retain("python")
        self.host.deny = "revalidate"
        with self.assertRaises(RuntimeError): owner.revalidate(target)
        self.host.deny, self.api.drift = None, True
        with self.assertRaises(m.ControllerHandleError): owner.revalidate(target)

    def test_detached_object_cannot_claim_borrowed_handle(self):
        owner = self.owner(); target = owner.retain("python")
        impostor = Target(target.role, target.handle, target.pid, target.birth, target.image)
        with self.assertRaises(m.ControllerHandleError): owner.revalidate(impostor)

    def test_attached_backend_refuses_handle_close(self):
        owner = self.owner(); owner.retain("python"); self.host.closed_allowed = False
        with self.assertRaises(RuntimeError): owner.close()
        self.assertEqual(self.api.closed, [])

    def test_close_failure_is_not_retried_or_reinterpreted(self):
        owner = self.owner(); owner.retain("python"); self.api.close_error = True
        with self.assertRaises(BaseExceptionGroup): owner.close()
        self.api.close_error = False
        with self.assertRaises(BaseExceptionGroup): owner.close()
        self.assertEqual(len(self.api.closed), 1)
        self.assertEqual(owner.slots["python"].state, "CLOSE_UNACKNOWLEDGED")

    def test_definitive_refused_open_can_close_without_claiming_success(self):
        owner = self.owner(); self.api.refuse = True
        with self.assertRaises(m.ControllerHandleError): owner.retain("python")
        owner.close()
        self.assertTrue(owner.closed)
        self.assertTrue(owner.failed)
        self.assertEqual(self.api.closed, [])


if __name__ == "__main__": unittest.main()
