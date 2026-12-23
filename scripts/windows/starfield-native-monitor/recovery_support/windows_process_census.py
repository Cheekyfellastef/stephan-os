"""Read-only Toolhelp census for the canonical recovery host.

Rows are snapshot observations, not retained process identities or exclusion of
future children. Command lines, image authentication and recovery admission stay
with the host. No process launch, OpenProcess, debugger or termination capability.
"""
from __future__ import annotations

import ctypes as C
from ctypes import wintypes as W
from dataclasses import dataclass
import os
import threading


class CensusError(RuntimeError):
    pass


@dataclass(frozen=True)
class ProcessRow:
    pid: int
    parent_pid: int
    executable_name: str


class _Entry(C.Structure):
    _fields_ = [("size", W.DWORD), ("usage", W.DWORD), ("pid", W.DWORD),
                ("heap", C.c_size_t), ("module", W.DWORD), ("threads", W.DWORD),
                ("parent", W.DWORD), ("priority", W.LONG), ("flags", W.DWORD),
                ("name", W.WCHAR * 260)]


class _NativeCensus:
    def __init__(self):
        if os.name != "nt" or C.sizeof(C.c_void_p) != 8 or C.sizeof(_Entry) != 568:
            raise CensusError("FIXED_X64_PROCESS_ENTRY_ABI_REQUIRED")
        self.kernel = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        for name, args, result in (
            ("CreateToolhelp32Snapshot", [W.DWORD, W.DWORD], W.HANDLE),
            ("Process32FirstW", [W.HANDLE, C.POINTER(_Entry)], W.BOOL),
            ("Process32NextW", [W.HANDLE, C.POINTER(_Entry)], W.BOOL),
            ("CloseHandle", [W.HANDLE], W.BOOL),
        ):
            fn = getattr(self.kernel, name)
            fn.argtypes, fn.restype = args, result

    def open(self):
        # TH32CS_SNAPPROCESS only; no inherited handle or module/memory access.
        handle = self.kernel.CreateToolhelp32Snapshot(2, 0)
        if handle in (None, 0, C.c_void_p(-1).value):
            raise CensusError("PROCESS_SNAPSHOT_UNAVAILABLE")
        return handle

    def next(self, handle, first):
        entry = _Entry()
        entry.size = C.sizeof(entry)
        fn = self.kernel.Process32FirstW if first else self.kernel.Process32NextW
        if not fn(handle, C.byref(entry)):
            if C.get_last_error() == 18:  # ERROR_NO_MORE_FILES is the only terminator.
                return None
            raise CensusError("PROCESS_SNAPSHOT_ENUMERATION_FAILED")
        return ProcessRow(int(entry.pid), int(entry.parent), entry.name)

    def close(self, handle):
        if not self.kernel.CloseHandle(handle):
            raise CensusError("PROCESS_SNAPSHOT_CLOSE_UNPROVEN")


class WindowsProcessCensus:
    MAX_ROWS = 8192
    _held_close_failures = []

    def __init__(self, *, api=None):
        self.api = _NativeCensus() if api is None else api
        self.thread = threading.get_ident()
        self.held = None
        self.failed = False

    def observe(self):
        if self.failed or self.held is not None or threading.get_ident() != self.thread:
            raise CensusError("CENSUS_HELD_FAILED_OR_WRONG_THREAD")
        handle = self.api.open()
        self.held = handle
        rows, seen, primary = [], set(), None
        try:
            while True:
                row = self.api.next(handle, not rows)
                if row is None:
                    break
                if (type(row) is not ProcessRow or type(row.pid) is not int
                        or not 0 <= row.pid <= 0xffffffff
                        or type(row.parent_pid) is not int or not 0 <= row.parent_pid <= 0xffffffff
                        or type(row.executable_name) is not str
                        or not 0 < len(row.executable_name) < 260
                        or "\0" in row.executable_name or any(x in row.executable_name for x in ("/", "\\"))
                        or row.pid in seen or len(rows) >= self.MAX_ROWS):
                    raise CensusError("CENSUS_INVALID_DUPLICATE_OR_OVERSIZED")
                rows.append(row)
                seen.add(row.pid)
            if not rows:
                raise CensusError("EMPTY_CENSUS_UNPROVEN")
        except BaseException as error:
            primary = error
        try:
            self.api.close(handle)
        except BaseException as close_error:
            self.failed = True
            self._held_close_failures.append((self, handle, primary, close_error))
            # Keep both failures and the still-owned handle; do not mask either.
            raise BaseExceptionGroup("Census close remains uncertain",
                                     [x for x in (primary, close_error) if x is not None])
        self.held = None
        if primary is not None:
            raise primary
        return tuple(sorted(rows, key=lambda row: row.pid))


def descendants(rows, roots):
    """Return snapshot descendants; do not authenticate parentage from PIDs.

    The host must correlate retained birth identities, command lines and native
    signals. A missing root or reachable cycle is an uncertain census.
    """
    if (type(rows) is not tuple or not 0 < len(rows) <= WindowsProcessCensus.MAX_ROWS
            or any(type(r) is not ProcessRow for r in rows)
            or type(roots) is not tuple or not roots or len(set(roots)) != len(roots)
            or any(type(p) is not int or not 0 < p <= 0xffffffff for p in roots)):
        raise CensusError("CENSUS_GRAPH_SHAPE_INVALID")
    by_id = {row.pid: row for row in rows}
    if len(by_id) != len(rows) or any(pid not in by_id for pid in roots):
        raise CensusError("CENSUS_ROOT_MISSING_OR_DUPLICATE")
    result, frontier = set(), set(roots)
    while frontier:
        following = {r.pid for r in rows if r.parent_pid in frontier and r.pid != 0}
        # One requested root may legitimately be another requested root's child.
        # Detect actual ancestry loops separately, not that normal relationship.
        following -= result
        result.update(following)
        frontier = following
    for pid in result | set(roots):
        seen = set()
        cursor = pid
        while cursor in by_id and cursor != 0:
            if cursor in seen:
                raise CensusError("CENSUS_ANCESTRY_CYCLE")
            seen.add(cursor)
            cursor = by_id[cursor].parent_pid
    return tuple(by_id[pid] for pid in sorted(result - set(roots)))


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
