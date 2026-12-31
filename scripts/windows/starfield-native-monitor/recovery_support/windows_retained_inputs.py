"""Read-only Windows input pins for the existing prelaunch recovery adapter.

No process, debugger, deletion, journal writing, approval or CLI capability.
Paths are supplied only by the source-qualified canonical adapter. This module
does not by itself establish that caller qualification or admit recovery.
"""
from __future__ import annotations

import ctypes as C
from ctypes import wintypes as W
from dataclasses import dataclass
from pathlib import Path
import re
import threading


class PinError(RuntimeError):
    pass


class FileInformation(C.Structure):
    _fields_ = [("attributes", W.DWORD), ("creation", W.FILETIME),
                ("access", W.FILETIME), ("write", W.FILETIME),
                ("volume", W.DWORD), ("sizeHigh", W.DWORD), ("sizeLow", W.DWORD),
                ("links", W.DWORD), ("indexHigh", W.DWORD), ("indexLow", W.DWORD)]


@dataclass(frozen=True)
class Identity:
    volume: int
    index: int
    created: int
    directory: bool


@dataclass
class Retained:
    path: Path
    handle: int
    identity: Identity
    initial: bytes | None = None


class WindowsReadPins:
    """Single-threaded retained reads with explicit close and failure custody.

    Share-read-only handles exclude ordinary data writes/delete/rename while
    retained. They are not a claim to exclude all metadata changes, privileged
    mutation or pre-existing writable mappings. Revalidate names, attributes,
    object identities and bytes on every observation. No automatic handoff to a
    writer exists; canonical reconciliation needs a separate reviewed operation.
    """
    MAX_BYTES = 32 * 1024 * 1024
    MAX_HANDLES = 1024
    _held_close_failures = []

    def __init__(self):
        self.thread = threading.get_ident()
        self.closed = False
        self.failed = False
        self.files = {}
        self.directories = {}
        self.kernel = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        signatures = {
            "CreateFileW": ([W.LPCWSTR, W.DWORD, W.DWORD, C.c_void_p,
                             W.DWORD, W.DWORD, W.HANDLE], W.HANDLE),
            "CloseHandle": ([W.HANDLE], W.BOOL),
            "GetFileInformationByHandle": ([W.HANDLE, C.POINTER(FileInformation)], W.BOOL),
            "GetFileInformationByHandleEx": ([W.HANDLE, C.c_int, C.c_void_p, W.DWORD], W.BOOL),
            "GetFileType": ([W.HANDLE], W.DWORD),
            "GetFinalPathNameByHandleW": ([W.HANDLE, W.LPWSTR, W.DWORD, W.DWORD], W.DWORD),
            "GetLongPathNameW": ([W.LPCWSTR, W.LPWSTR, W.DWORD], W.DWORD),
            "GetVolumeInformationByHandleW": ([W.HANDLE, W.LPWSTR, W.DWORD,
                C.POINTER(W.DWORD), C.POINTER(W.DWORD), C.POINTER(W.DWORD), W.LPWSTR, W.DWORD], W.BOOL),
            "SetFilePointerEx": ([W.HANDLE, C.c_longlong, C.POINTER(C.c_longlong), W.DWORD], W.BOOL),
            "ReadFile": ([W.HANDLE, C.c_void_p, W.DWORD, C.POINTER(W.DWORD), C.c_void_p], W.BOOL),
        }
        for name, (args, result) in signatures.items():
            function = getattr(self.kernel, name)
            function.argtypes, function.restype = args, result

    def _check(self):
        if self.closed or self.failed or threading.get_ident() != self.thread:
            raise PinError("PIN_GRAPH_CLOSED_FAILED_OR_WRONG_THREAD")

    @staticmethod
    def _path(value):
        path = Path(value)
        spelling = str(path)
        if (not path.is_absolute() or not re.fullmatch(r"[A-Za-z]:", path.drive)
                or len(spelling) > 30000 or "\x00" in spelling or ":" in spelling[2:]):
            raise PinError("LOCAL_ABSOLUTE_PATH_REQUIRED")
        for part in path.parts[1:]:
            if (part in {".", ".."} or part[-1:] in {" ", "."}
                    or re.search(r'[<>"|?*]', part)
                    or re.fullmatch(r"(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\..*)?", part, re.I)):
                raise PinError("AMBIGUOUS_PATH_REJECTED")
        return path

    @staticmethod
    def _key(path):
        # A distinct requested spelling gets its own retained-object check.
        return str(path)

    @staticmethod
    def _time(value):
        return (value.dwHighDateTime << 32) | value.dwLowDateTime

    def _metadata(self, handle, path, directory):
        info = FileInformation()
        if (self.kernel.GetFileType(handle) != 1
                or not self.kernel.GetFileInformationByHandle(handle, C.byref(info))
                or bool(info.attributes & 0x10) != directory or info.attributes & 0x400
                or (not directory and info.links != 1)):
            raise PinError("PLAIN_SINGLE_LINK_INPUT_REQUIRED")
        if directory:
            case_flags = W.DWORD()
            # FileCaseSensitiveInfo. Unknown flags/query errors are not evidence
            # of the ordinary namespace semantics this adapter supports.
            if (not self.kernel.GetFileInformationByHandleEx(handle, 23,
                    C.byref(case_flags), C.sizeof(case_flags)) or case_flags.value != 0):
                raise PinError("CASE_SENSITIVE_OR_UNKNOWN_NAMESPACE")
        final = C.create_unicode_buffer(32768)
        count = self.kernel.GetFinalPathNameByHandleW(handle, final, len(final), 0)
        long_path = C.create_unicode_buffer(32768)
        length = self.kernel.GetLongPathNameW(str(path), long_path, len(long_path))
        actual = final.value
        if actual.startswith("\\\\?\\"):
            actual = actual[4:]
        if (not 0 < count < len(final) or not 0 < length < len(long_path)
                or actual.rstrip("\\") != long_path.value.rstrip("\\")):
            raise PinError("RETAINED_PATH_IDENTITY_MISMATCH")
        identity = Identity(info.volume, (info.indexHigh << 32) | info.indexLow,
                            self._time(info.creation), directory)
        if not identity.index:
            raise PinError("FILE_IDENTITY_UNPROVEN")
        return identity, (info.sizeHigh << 32) | info.sizeLow

    def _open(self, path, directory):
        if len(self.files) + len(self.directories) >= self.MAX_HANDLES:
            raise PinError("PIN_COUNT_BOUND")
        access = 0x80 if directory else 0x80000000
        handle = self.kernel.CreateFileW(str(path), access, 1, None, 3, 0x02200000, None)
        if handle == C.c_void_p(-1).value:
            error = C.get_last_error()
            raise OSError(error, "INPUT_OPEN_FAILED", str(path))
        retained = Retained(path, handle, Identity(0, 0, 0, directory))
        try:
            identity, _ = self._metadata(handle, path, directory)
            retained.identity = identity
            return retained
        except BaseException:
            if not self.kernel.CloseHandle(handle):
                self.failed = True
                self._held_close_failures.append((self, retained))
            raise

    def _verify(self, item):
        identity, size = self._metadata(item.handle, item.path, item.identity.directory)
        if identity != item.identity:
            raise PinError("RETAINED_OBJECT_CHANGED")
        return size

    def namespaces(self, paths):
        self._check()
        for value in paths:
            path = self._path(value)
            for directory in (*reversed(path.parents), path):
                key = self._key(directory)
                if key in self.directories:
                    self._verify(self.directories[key])
                    continue
                retained = self._open(directory, True)
                # Store before any additional query so failure retains custody.
                self.directories[key] = retained
                if directory == Path(directory.anchor):
                    filesystem = C.create_unicode_buffer(32)
                    if (not self.kernel.GetVolumeInformationByHandleW(retained.handle, None, 0,
                            None, None, None, filesystem, len(filesystem))
                            or filesystem.value != "NTFS"):
                        raise PinError("FIXED_LOCAL_NTFS_REQUIRED")

    def read(self, value, bound):
        self._check()
        if type(bound) is not int or not 0 <= bound <= self.MAX_BYTES:
            raise PinError("READ_BOUND_INVALID")
        path = self._path(value)
        self.namespaces((path.parent,))
        key = self._key(path)
        if key not in self.files:
            self.files[key] = self._open(path, False)
        item = self.files[key]
        size = self._verify(item)
        if size > bound:
            raise PinError("INPUT_EXCEEDS_BOUND")
        if not self.kernel.SetFilePointerEx(item.handle, 0, None, 0):
            raise PinError("RETAINED_SEEK_FAILED")
        chunks = []
        remaining = size
        while remaining:
            buffer = C.create_string_buffer(min(65536, remaining))
            count = W.DWORD()
            if (not self.kernel.ReadFile(item.handle, buffer, len(buffer), C.byref(count), None)
                    or not 0 < count.value <= min(65536, remaining)):
                raise PinError("RETAINED_READ_FAILED")
            chunks.append(buffer.raw[:count.value])
            remaining -= count.value
        extra, count = C.create_string_buffer(1), W.DWORD()
        if not self.kernel.ReadFile(item.handle, extra, 1, C.byref(count), None) or count.value:
            raise PinError("RETAINED_SIZE_CHANGED")
        raw = b"".join(chunks)
        if self._verify(item) != size or (item.initial is not None and raw != item.initial):
            raise PinError("RETAINED_BYTES_CHANGED")
        item.initial = raw
        return raw

    def absent(self, value):
        self._check()
        path = self._path(value)
        self.namespaces((path.parent,))
        if self._key(path) in self.files:
            self._verify(self.files[self._key(path)])
            return False
        try:
            item = self._open(path, False)
        except OSError as error:
            if error.errno != 2:  # ERROR_FILE_NOT_FOUND only; not ACCESS_DENIED/path error.
                raise
            self.namespaces((path.parent,))
            return True  # Observation only; does not exclude future file creation.
        self.files[self._key(path)] = item
        return False

    def close(self):
        if threading.get_ident() != self.thread:
            raise PinError("PIN_CLOSE_WRONG_THREAD")
        if self.closed:
            return
        failed = False
        for collection in (self.files, self.directories):
            for key, item in reversed(tuple(collection.items())):
                if self.kernel.CloseHandle(item.handle):
                    del collection[key]
                else:
                    failed = True
        if failed:
            self.failed = True
            self._held_close_failures.append(self)
            raise PinError("PIN_CLOSE_UNCERTAIN")
        self.closed = True

    def __enter__(self):
        self._check()
        return self

    def __exit__(self, *unused):
        self.close()


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
