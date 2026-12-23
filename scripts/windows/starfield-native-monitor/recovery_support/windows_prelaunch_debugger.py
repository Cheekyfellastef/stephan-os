"""Internal Windows backend for the canonical prelaunch recovery transaction.

SOURCE PREPARATION ONLY: no qualified host or execution admission is supplied.
The host owns every independent process handle, source pin and one-use grant.
It must keep this dedicated debugger thread alive on uncertainty. No CLI,
process discovery, OpenProcess, privilege, memory or thread-context operation.
"""
from __future__ import annotations

import ctypes as C
from ctypes import wintypes as W
from dataclasses import dataclass
import os
import threading
import time


class DebuggerHeld(RuntimeError):
    pass


@dataclass(frozen=True)
class BorrowedTarget:
    role: str
    handle: int
    pid: int
    birth: int
    image: str


class _ExceptionRecord(C.Structure):
    _fields_ = [("code", W.DWORD), ("flags", W.DWORD), ("record", C.c_void_p),
                ("address", C.c_void_p), ("count", W.DWORD), ("values", C.c_size_t * 15)]


class _ExceptionInfo(C.Structure):
    _fields_ = [("record", _ExceptionRecord), ("firstChance", W.DWORD)]


class _CreateProcess(C.Structure):
    _fields_ = [("hFile", W.HANDLE), ("hProcess", W.HANDLE), ("hThread", W.HANDLE),
                ("base", C.c_void_p), ("offset", W.DWORD), ("size", W.DWORD),
                ("threadLocal", C.c_void_p), ("start", C.c_void_p),
                ("imageName", C.c_void_p), ("unicode", W.WORD)]


class _LoadDll(C.Structure):
    _fields_ = [("hFile", W.HANDLE), ("base", C.c_void_p), ("offset", W.DWORD),
                ("size", W.DWORD), ("imageName", C.c_void_p), ("unicode", W.WORD)]


class _Exit(C.Structure):
    _fields_ = [("exitCode", W.DWORD)]


class _EventUnion(C.Union):
    _fields_ = [("exception", _ExceptionInfo), ("create", _CreateProcess),
                ("load", _LoadDll), ("exit", _Exit)]


class _Event(C.Structure):
    _fields_ = [("code", W.DWORD), ("pid", W.DWORD), ("tid", W.DWORD), ("u", _EventUnion)]


class _WindowsApi:
    def __init__(self):
        if os.name != "nt" or C.sizeof(C.c_void_p) != 8 or C.sizeof(_Event) != 176 or _Event.u.offset != 16:
            raise DebuggerHeld("FIXED_X64_DEBUG_EVENT_ABI_REQUIRED")
        self.k = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        signatures = {
            "DebugActiveProcess": ([W.DWORD], W.BOOL),
            "DebugActiveProcessStop": ([W.DWORD], W.BOOL),
            "DebugSetProcessKillOnExit": ([W.BOOL], W.BOOL),
            "WaitForDebugEvent": ([C.POINTER(_Event), W.DWORD], W.BOOL),
            "ContinueDebugEvent": ([W.DWORD, W.DWORD, W.DWORD], W.BOOL),
            "TerminateProcess": ([W.HANDLE, W.UINT], W.BOOL),
            "WaitForSingleObject": ([W.HANDLE, W.DWORD], W.DWORD),
            "GetProcessId": ([W.HANDLE], W.DWORD),
            "GetProcessTimes": ([W.HANDLE] + [C.POINTER(W.FILETIME)] * 4, W.BOOL),
            "QueryFullProcessImageNameW": ([W.HANDLE, W.DWORD, W.LPWSTR, C.POINTER(W.DWORD)], W.BOOL),
            "GetExitCodeProcess": ([W.HANDLE, C.POINTER(W.DWORD)], W.BOOL),
            "CloseHandle": ([W.HANDLE], W.BOOL),
        }
        for name, (args, result) in signatures.items():
            function = getattr(self.k, name)
            function.argtypes, function.restype = args, result

    @staticmethod
    def check(ok, operation):
        if not ok:
            raise OSError(C.get_last_error(), operation)

    def key(self, handle):
        times = [W.FILETIME() for _ in range(4)]
        pid = self.k.GetProcessId(handle)
        self.check(pid and self.k.GetProcessTimes(handle, *(C.byref(t) for t in times)), "retained process key")
        return int(pid), (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime

    def identity(self, handle):
        pid, birth = self.key(handle)
        image, size = C.create_unicode_buffer(32768), W.DWORD(32768)
        self.check(self.k.QueryFullProcessImageNameW(handle, 0, image, C.byref(size)), "retained image observation")
        if not 0 < size.value < len(image) or len(image.value) != size.value:
            raise DebuggerHeld("IMAGE_OBSERVATION_BOUND")
        return pid, birth, image.value

    def wait(self, handle, milliseconds):
        value = self.k.WaitForSingleObject(handle, milliseconds)
        if value not in (0, 258):
            raise DebuggerHeld("PROCESS_SIGNAL_UNKNOWN")
        return value == 0

    def attach(self, pid):
        self.check(self.k.DebugActiveProcess(pid), "attach admitted exact target")

    def prearm(self):
        self.check(self.k.DebugSetProcessKillOnExit(False), "pre-arm debugger exit protection")

    def detach(self, pid):
        self.check(self.k.DebugActiveProcessStop(pid), "detach exact target")

    def receive(self, milliseconds):
        event = _Event()
        if not self.k.WaitForDebugEvent(C.byref(event), milliseconds):
            if C.get_last_error() == 121:
                return None
            self.check(False, "receive debug event")
        return event

    def close_event_file(self, event):
        handle = event.u.create.hFile if event.code == 3 else event.u.load.hFile if event.code == 6 else None
        if handle:
            self.check(self.k.CloseHandle(handle), "close debug event image file")

    def proceed(self, event):
        self.check(self.k.ContinueDebugEvent(event.pid, event.tid, 0x10002), "continue retiring target event")

    def terminate(self, handle, code):
        self.check(self.k.TerminateProcess(handle, code), "retire exact retained target")

    def exit_code(self, handle):
        code = W.DWORD()
        self.check(self.k.GetExitCodeProcess(handle, C.byref(code)), "observe signaled process exit code")
        return int(code.value)


class WindowsPrelaunchDebugger:
    """One thread, one host grant, one anchor and the exact two controllers.

    host.require_backend_effect(backend, operation, target, grant) must authenticate
    its own opaque grant, source/qualification, retained handle and reservation.
    Target data and a host-shaped object are not independently valid admission.
    Only the source-qualified canonical host may construct this internal port.
    """
    EXIT_CODE = 0x53564652
    _uncertain = []

    def __init__(self, host, grant, *, api=None, monotonic=time.monotonic):
        if grant is None or self._uncertain:
            raise DebuggerHeld("HOST_GRANT_REQUIRED_OR_EXISTING_CUSTODY_HELD")
        self.host, self.grant = host, grant
        self.thread, self.clock = threading.get_ident(), monotonic
        self.state, self.anchor, self.splash, self.python = "NEW", None, None, None
        self.pending, self.event_file_closed, self.token = None, False, None
        self.exits = {}
        host.require_backend_effect(self, "construct", None, grant)
        self.api = api if api is not None else _WindowsApi()

    def _check(self, state):
        if self.state != state or threading.get_ident() != self.thread:
            raise DebuggerHeld("BACKEND_STATE_OR_DEDICATED_THREAD_MISMATCH")

    def _target(self, target, role):
        if (type(target) is not BorrowedTarget or target.role != role
                or type(target.handle) is not int or not 0 < target.handle < 2**64 - 1
                or type(target.pid) is not int or not 0 < target.pid <= 0xffffffff
                or type(target.birth) is not int or not 0 < target.birth < 2**64
                or type(target.image) is not str or not 0 < len(target.image) < 32768
                or self.api.identity(target.handle) != (target.pid, target.birth, target.image)
                or self.api.wait(target.handle, 0)):
            raise DebuggerHeld("EXACT_RETAINED_LIVE_TARGET_REQUIRED")

    def _held(self):
        self.state = "UNCERTAIN"
        if not any(item is self for item in self._uncertain):
            self._uncertain.append(self)

    def _receive(self, target, milliseconds, *, initial=False):
        if self.pending is not None:
            raise DebuggerHeld("UNCONSUMED_DEBUG_EVENT")
        event = self.api.receive(milliseconds)
        if event is None:
            return None
        # Retain even an unexpected event before any fallible validation.
        self.pending, self.event_file_closed = event, False
        if event.pid != target.pid or not event.tid or event.code not in range(1, 10):
            raise DebuggerHeld("UNEXPECTED_DEBUG_EVENT_IDENTITY")
        if initial and (event.code != 3 or self.api.identity(event.u.create.hProcess)
                        != (target.pid, target.birth, target.image)):
            raise DebuggerHeld("INITIAL_EVENT_DIFFERS_FROM_RETAINED_TARGET")
        self.api.close_event_file(event)
        self.event_file_closed = True
        return event

    def prearm(self, anchor):
        self._check("NEW")
        self._target(anchor, "anchor")
        self.host.require_backend_effect(self, "fresh-owned-anchor", anchor, self.grant)
        self.anchor, self.state = anchor, "ANCHOR_ATTACH_PENDING"
        try:
            self.api.attach(anchor.pid)
            self.state = "ANCHOR_ATTACHED"
            self.api.prearm()  # Same debugger thread, before ANY controller attach.
            event = self._receive(anchor, 5000, initial=True)
            if event is None:
                raise DebuggerHeld("ANCHOR_INITIAL_EVENT_TIMEOUT")
            self.api.detach(anchor.pid)
            self.pending, self.state = None, "ARMED"
        except BaseException:
            self._held()
            raise

    def quiesce_splash(self, splash):
        self._check("ARMED")
        self._target(splash, "splash")
        if splash.pid == self.anchor.pid:
            raise DebuggerHeld("ANCHOR_IS_NOT_CONTROLLER")
        self.host.require_backend_effect(self, "quiesce-splash", splash, self.grant)
        self.splash, self.state = splash, "SPLASH_ATTACH_PENDING"
        try:
            self.api.attach(splash.pid)
            self.state = "SPLASH_ATTACHED"
            if self._receive(splash, 5000, initial=True) is None:
                raise DebuggerHeld("SPLASH_INITIAL_EVENT_TIMEOUT")
            self._target(splash, "splash")
            self.token, self.state = object(), "SPLASH_HELD"
            return self.token
        except BaseException:
            self._held()
            raise

    def verify_quiescence(self, token):
        self._check("SPLASH_HELD")
        if token is not self.token or self.pending is None or not self.event_file_closed:
            raise DebuggerHeld("BACKEND_QUIESCENCE_TOKEN_REQUIRED")
        self._target(self.splash, "splash")
        self.host.require_backend_effect(self, "verify-quiescence", self.splash, self.grant)

    def abort(self, token):
        self.verify_quiescence(token)
        self.host.require_backend_effect(self, "abort-splash-hold", self.splash, self.grant)
        try:
            self.api.detach(self.splash.pid)
            self.pending, self.token, self.state = None, None, "ABORTED"
            # Detach grants no retirement, lock transfer or fresh launch.
        except BaseException:
            self._held()
            raise

    def _exit(self, target, milliseconds):
        if (not self.api.wait(target.handle, milliseconds)
                or self.api.key(target.handle) != (target.pid, target.birth)):
            raise DebuggerHeld("EXACT_PROCESS_EXIT_NOT_OBSERVED")
        return {"pid": target.pid, "createdFileTime": str(target.birth),
                "image": target.image, "signaled": True,
                "exitCode": self.api.exit_code(target.handle)}

    def retire_splash(self, token):
        self.verify_quiescence(token)
        self.host.require_backend_effect(self, "retire-splash", self.splash, self.grant)
        self.state = "SPLASH_TERMINATION_PENDING"
        try:
            self.api.terminate(self.splash.handle, self.EXIT_CODE)
            deadline, count, observed_exit = self.clock() + 10, 0, None
            while self.clock() < deadline and count < 4096:
                event = self.pending if self.pending is not None else self._receive(self.splash, 100)
                if event is None:
                    continue
                if not self.event_file_closed:
                    raise DebuggerHeld("EVENT_FILE_CLOSE_UNPROVEN")
                count += 1
                if event.code == 5:
                    observed_exit = int(event.u.exit.exitCode)
                self.api.proceed(event)
                self.pending = None
                if observed_exit is not None:
                    break
            if observed_exit is None:
                raise DebuggerHeld("SPLASH_EXIT_EVENT_NOT_RECONCILED")
            record = self._exit(self.splash, 5000)
            if record["exitCode"] != observed_exit:
                raise DebuggerHeld("EVENT_AND_RETAINED_EXIT_DIFFER")
            self.exits["splash"], self.state = record, "SPLASH_EXITED"
            return dict(record)
        except BaseException:
            self._held()
            raise

    def retire_python(self, python):
        self._check("SPLASH_EXITED")
        self._target(python, "python")
        if python.pid in (self.anchor.pid, self.splash.pid):
            raise DebuggerHeld("DISTINCT_PYTHON_TARGET_REQUIRED")
        self.host.require_backend_effect(self, "retire-python", python, self.grant)
        self.python, self.state = python, "PYTHON_TERMINATION_PENDING"
        try:
            # The host must still hold the journal barrier and reprove no
            # outstanding child/runtime activity after the splash actually exited.
            self.api.terminate(python.handle, self.EXIT_CODE)
            record = self._exit(python, 5000)
            self.exits["python"], self.state = record, "CONTROLLERS_EXITED"
            return dict(record)
        except BaseException:
            self._held()
            raise


if __name__ == "__main__":
    raise SystemExit("QUALIFIED_CANONICAL_HOST_REQUIRED")
