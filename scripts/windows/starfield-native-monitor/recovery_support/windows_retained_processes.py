"""Read-only process identity support for the canonical prelaunch recovery host.

No launch, terminate, debug, suspend, privilege or public command capability.
The qualified host must derive targets from authenticated canonical inputs.
These observations do not grant admission or exclude future process creation.
"""
from __future__ import annotations

import ctypes as C
from ctypes import wintypes as W
from dataclasses import dataclass
import os
import threading


class ProcessPinError(RuntimeError):
    pass


@dataclass(frozen=True)
class ProcessIdentity:
    pid: int
    created_filetime: int
    image: str


class WindowsProcessPins:
    """Query/synchronize handles retained until explicit close, on one thread."""
    MAX_HANDLES = 16
    _held_close_failures = []

    def __init__(self):
        if os.name != "nt" or C.sizeof(C.c_void_p) != 8:
            raise ProcessPinError("FIXED_X64_WINDOWS_REQUIRED")
        self.thread = threading.get_ident()
        self.closed = False
        self.failed = False
        self.items = {}
        self.kernel = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        self.shell = C.WinDLL(r"C:\Windows\System32\shell32.dll", use_last_error=True)
        signatures = {
            "OpenProcess": ([W.DWORD, W.BOOL, W.DWORD], W.HANDLE),
            "GetProcessId": ([W.HANDLE], W.DWORD),
            "GetProcessTimes": ([W.HANDLE] + [C.POINTER(W.FILETIME)] * 4, W.BOOL),
            "QueryFullProcessImageNameW": ([W.HANDLE, W.DWORD, W.LPWSTR, C.POINTER(W.DWORD)], W.BOOL),
            "WaitForSingleObject": ([W.HANDLE, W.DWORD], W.DWORD),
            "GetExitCodeProcess": ([W.HANDLE, C.POINTER(W.DWORD)], W.BOOL),
            "CloseHandle": ([W.HANDLE], W.BOOL),
            "LocalFree": ([W.HLOCAL], W.HLOCAL),
        }
        for name, (args, result) in signatures.items():
            function = getattr(self.kernel, name)
            function.argtypes, function.restype = args, result
        self.shell.CommandLineToArgvW.argtypes = [W.LPCWSTR, C.POINTER(C.c_int)]
        self.shell.CommandLineToArgvW.restype = C.POINTER(W.LPWSTR)

    def _check(self):
        if self.closed or self.failed or threading.get_ident() != self.thread:
            raise ProcessPinError("PROCESS_PINS_CLOSED_FAILED_OR_WRONG_THREAD")

    def _process_key(self, handle):
        pid = self.kernel.GetProcessId(handle)
        times = [W.FILETIME() for _ in range(4)]
        if not pid or not self.kernel.GetProcessTimes(handle, *(C.byref(x) for x in times)):
            raise ProcessPinError("RETAINED_PROCESS_IDENTITY_UNPROVEN")
        born = (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime
        if not born:
            raise ProcessPinError("RETAINED_PROCESS_IDENTITY_UNPROVEN")
        return int(pid), born

    def _identity(self, handle):
        pid, born = self._process_key(handle)
        image, size = C.create_unicode_buffer(32768), W.DWORD(32768)
        if (not self.kernel.QueryFullProcessImageNameW(handle, 0, image, C.byref(size))
                or not 0 < size.value < len(image)):
            raise ProcessPinError("RETAINED_PROCESS_IDENTITY_UNPROVEN")
        if len(image.value) != size.value:
            raise ProcessPinError("RETAINED_PROCESS_IDENTITY_UNPROVEN")
        # Do not case-fold names: image/file/namespace equivalence belongs to the
        # host's independently retained file identity checks, never string guesswork.
        return ProcessIdentity(int(pid), born, image.value)

    @staticmethod
    def _valid_identity(value):
        return (type(value) is ProcessIdentity and type(value.pid) is int
                and 0 < value.pid <= 0xffffffff and type(value.created_filetime) is int
                and 0 < value.created_filetime < 2**64 and type(value.image) is str
                and 0 < len(value.image) < 32768 and "\0" not in value.image)

    def retain(self, pid, expected=None):
        self._check()
        if type(pid) is not int or not 0 < pid <= 0xffffffff:
            raise ProcessPinError("PROCESS_ID_BOUND")
        if expected is not None and (not self._valid_identity(expected) or expected.pid != pid):
            raise ProcessPinError("EXPECTED_PROCESS_IDENTITY_INVALID")
        if pid not in self.items:
            if len(self.items) >= self.MAX_HANDLES:
                raise ProcessPinError("PROCESS_HANDLE_BOUND")
            # PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE. No effect rights.
            handle = self.kernel.OpenProcess(0x101000, False, pid)
            if not handle:
                raise ProcessPinError("PROCESS_QUERY_HANDLE_UNAVAILABLE")
            try:
                observed = self._identity(handle)
                if observed.pid != pid:
                    raise ProcessPinError("RETAINED_PROCESS_PID_MISMATCH")
                self.items[pid] = (handle, observed)
            except BaseException:
                if not self.kernel.CloseHandle(handle):
                    self.failed = True
                    self._held_close_failures.append((self, handle))
                raise
        _, initial = self.items[pid]
        self._item(initial)
        if expected is not None and initial != expected:
            raise ProcessPinError("RETAINED_PROCESS_IDENTITY_MISMATCH")
        return initial

    def _item(self, identity):
        self._check()
        if not self._valid_identity(identity):
            raise ProcessPinError("PROCESS_IDENTITY_REQUIRED")
        item = self.items.get(identity.pid)
        # The image name can become unavailable after exit. Keep the image
        # originally observed through this continuously retained process handle;
        # recheck PID and birth on the same object, never reopen a numeric PID.
        if (item is None or item[1] != identity
                or self._process_key(item[0]) != (identity.pid, identity.created_filetime)):
            raise ProcessPinError("PROCESS_NOT_RETAINED_OR_CHANGED")
        return item

    def alive(self, identity):
        handle, _ = self._item(identity)
        state = self.kernel.WaitForSingleObject(handle, 0)
        if state not in (0, 258):
            raise ProcessPinError("RETAINED_PROCESS_WAIT_UNPROVEN")
        return state == 258

    def exit_record(self, identity):
        handle, _ = self._item(identity)
        if self.kernel.WaitForSingleObject(handle, 0) != 0:
            raise ProcessPinError("RETAINED_PROCESS_EXIT_NOT_OBSERVED")
        code = W.DWORD()
        if not self.kernel.GetExitCodeProcess(handle, C.byref(code)):
            raise ProcessPinError("RETAINED_PROCESS_EXIT_CODE_UNPROVEN")
        # 259 is a valid observed application exit value after handle signal;
        # never use it to infer liveness. No normal-game-exit claim is made.
        return {"pid": identity.pid, "createdFileTime": str(identity.created_filetime),
                "image": identity.image, "signaled": True, "exitCode": int(code.value)}

    def parse_command_line(self, command_line):
        self._check()
        if (type(command_line) is not str or not 0 < len(command_line) < 32768
                or "\0" in command_line or command_line[0].isspace()):
            raise ProcessPinError("COMMAND_LINE_BOUND_OR_AMBIGUOUS_ROOT")
        count = C.c_int()
        arguments = self.shell.CommandLineToArgvW(command_line, C.byref(count))
        if not arguments:
            raise ProcessPinError("WINDOWS_ARGV_PARSE_FAILED")
        try:
            if not 1 <= count.value <= 128:
                raise ProcessPinError("WINDOWS_ARGV_COUNT_BOUND")
            result = tuple(arguments[index] for index in range(count.value))
            if any(type(arg) is not str for arg in result):
                raise ProcessPinError("WINDOWS_ARGV_INVALID")
            return result
        finally:
            if self.kernel.LocalFree(C.cast(arguments, W.HLOCAL)):
                self.failed = True
                self._held_close_failures.append((self, arguments))
                raise ProcessPinError("WINDOWS_ARGV_FREE_UNPROVEN")

    def close(self):
        self._check()
        errors = []
        for pid, (handle, _) in list(self.items.items()):
            if self.kernel.CloseHandle(handle):
                del self.items[pid]
            else:
                errors.append(pid)
        if errors:
            self.failed = True
            self._held_close_failures.append(self)
            raise ProcessPinError("PROCESS_HANDLE_CLOSE_UNPROVEN")
        self.closed = True


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
