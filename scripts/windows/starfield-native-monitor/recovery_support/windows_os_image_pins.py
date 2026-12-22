"""Separate read-only byte identity for two fixed, normally hardlinked OS images.

The original single-link source/journal/lock PinPort is unchanged. This adapter
does not verify a Microsoft signature or attest loaded process memory. A host
must independently authenticate its expected image policy before relying on it.

Retention protects the fixed name/ancestors and ordinary object data writes.
OTHER hardlink names may be renamed or removed. Link count is only a current
metadata observation, not an alias list, history proof or namespace exclusion.
No consumer may rely on unobserved aliases being frozen by this adapter.
"""
import ctypes as C
from ctypes import wintypes as W
from dataclasses import dataclass
import hashlib
from pathlib import Path

from windows_retained_inputs import FileInformation, PinError, WindowsReadPins


@dataclass(frozen=True)
class _ImageIdentity:
    volume: int
    index: int
    created: int
    directory: bool
    size: int
    write: int
    attributes: int
    links: int


class _HardlinkedImageReadPins(WindowsReadPins):
    """Internal object-sharing implementation; no filesystem mutations."""
    def __init__(self, fixed_image):
        self.fixed_image = self._path(fixed_image)
        super().__init__()

    def _metadata(self, handle, path, directory):
        if directory:
            return super()._metadata(handle, path, directory)
        if str(path) != str(self.fixed_image):
            raise PinError("FIXED_OS_IMAGE_ONLY")
        info = FileInformation()
        if (self.kernel.GetFileType(handle) != 1
                or not self.kernel.GetFileInformationByHandle(handle, C.byref(info))
                or info.attributes & (0x10 | 0x400) or not 1 <= info.links <= 64):
            raise PinError("PLAIN_BOUNDED_OS_IMAGE_REQUIRED")
        final, spelling = C.create_unicode_buffer(32768), C.create_unicode_buffer(32768)
        count = self.kernel.GetFinalPathNameByHandleW(handle, final, len(final), 0)
        length = self.kernel.GetLongPathNameW(str(path), spelling, len(spelling))
        actual = final.value
        if actual.startswith("\\\\?\\"):
            actual = actual[4:]
        if (not 0 < count < len(final) or not 0 < length < len(spelling)
                or actual.rstrip("\\") != spelling.value.rstrip("\\")):
            raise PinError("RETAINED_OS_IMAGE_PATH_MISMATCH")
        size = (info.sizeHigh << 32) | info.sizeLow
        identity = _ImageIdentity(info.volume, (info.indexHigh << 32) | info.indexLow,
            self._time(info.creation), False, size, self._time(info.write), info.attributes, info.links)
        if not identity.index or not identity.created or size == 0:
            raise PinError("OS_IMAGE_OBJECT_UNPROVEN")
        return identity, size


def _fixed_image(role):
    # A closed role map, not a caller-provided path/hash/Windows-prefix exception.
    if role == "splash-powershell":
        return Path(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe")
    if role == "console-support":
        return Path(r"C:\Windows\System32\conhost.exe")
    raise PinError("FIXED_OS_IMAGE_ROLE_REQUIRED")


class FixedOsImagePins:
    def __init__(self, role):
        if type(role) is not str:
            raise PinError("FIXED_OS_IMAGE_ROLE_REQUIRED")
        self.role, self.path = role, _fixed_image(role)
        self._pins = _HardlinkedImageReadPins(self.path)

    def observe(self):
        # Base read retains ancestors and share-read-only file handles, reads
        # bytes through that handle and rechecks the full metadata identity.
        raw = self._pins.read(self.path, 32 * 1024 * 1024)
        item = self._pins.files[str(self.path)]
        identity = item.identity
        return {"role": self.role, "path": str(self.path), "sha256": hashlib.sha256(raw).hexdigest(),
                "bytes": len(raw), "volume": identity.volume, "fileId": identity.index,
                "createdFileTime": str(identity.created), "writeFileTime": str(identity.write),
                "attributes": identity.attributes, "linkCount": identity.links,
                "readFromRetainedHandle": True, "microsoftProvenanceVerified": False,
                "otherAliasNamespaceFrozen": False, "linkCountIsSnapshotOnly": True,
                "loadedImageAttested": False, "runtimeAdmission": False}

    def close(self):
        self._pins.close()


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
