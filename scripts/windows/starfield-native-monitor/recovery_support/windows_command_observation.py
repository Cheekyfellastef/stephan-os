"""Bounded read-only CIM transport and retained-handle observation bracketing.

Only the freshly created fixed read helper can be retired on transport timeout.
Controller handles remain query/synchronize only. No caller script/path/command
or target termination endpoint exists. The canonical host derives the two IDs.
"""
from dataclasses import dataclass
import base64
import hashlib
import json
import os
import subprocess

POWERSHELL = r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"
SCRIPT = r"""
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Set-StrictMode -Version Latest
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Import-Module 'C:\Windows\System32\WindowsPowerShell\v1.0\Modules\CimCmdlets\CimCmdlets.psd1' -ErrorAction Stop
$requestText=[Console]::In.ReadToEnd()
if($requestText.Length -gt 128){throw 'REQUEST_BOUND'}
$ids=ConvertFrom-Json -InputObject $requestText
if($ids.Count -ne 2){throw 'EXACT_PAIR_REQUIRED'}
foreach($item in $ids){if($item -isnot [long] -and $item -isnot [int]){throw 'PID_TYPE'};if($item -le 0 -or $item -gt 4294967295){throw 'PID_BOUND'}}
if($ids[0] -eq $ids[1]){throw 'DUPLICATE_PID'}
$filter='ProcessId='+[string][uint32]$ids[0]+' OR ProcessId='+[string][uint32]$ids[1]
$rows=@(Get-CimInstance -ClassName Win32_Process -Filter $filter -OperationTimeoutSec 5 -ErrorAction Stop)
if($rows.Count -ne 2){throw 'PAIR_OBSERVATION_INCOMPLETE'}
$output=@(foreach($row in $rows){
    if($null -eq $row.CreationDate -or [string]::IsNullOrWhiteSpace($row.CommandLine) -or $row.CommandLine.Length -ge 32768 -or [string]::IsNullOrWhiteSpace($row.ExecutablePath)){throw 'ROW_INCOMPLETE'}
    [ordered]@{pid=[uint32]$row.ProcessId;parentPid=[uint32]$row.ParentProcessId;name=[string]$row.Name;commandLine=[string]$row.CommandLine;image=[string]$row.ExecutablePath;createdFileTime=$row.CreationDate.ToUniversalTime().ToFileTimeUtc().ToString([Globalization.CultureInfo]::InvariantCulture)}
})
$text=ConvertTo-Json -InputObject $output -Depth 3 -Compress
if($text.Length -gt 262144){throw 'OUTPUT_BOUND'}
[Console]::Out.Write($text)
"""


class CommandObservationError(RuntimeError):
    pass


@dataclass(frozen=True)
class CommandObservation:
    pid: int
    parent_pid: int
    native_birth: int
    cim_birth: int
    native_image: str
    cim_image: str
    raw_command: str
    argv: tuple


class FixedCimPairReader:
    _held = []

    def __init__(self, *, popen=None):
        self.popen = subprocess.Popen if popen is None else popen
        self.child = None
        self.failed = False
        self.last_result = None

    def query(self, pids):
        if (self.failed or self.child is not None or self._held or type(pids) is not tuple
                or len(pids) != 2 or len(set(pids)) != 2
                or any(type(pid) is not int or not 0 < pid <= 0xffffffff for pid in pids)):
            raise CommandObservationError("CIM_PAIR_OR_HELPER_CUSTODY_INVALID")
        env = dict(os.environ)
        env["PSModulePath"] = r"C:\Windows\System32\WindowsPowerShell\v1.0\Modules"
        command = [POWERSHELL, "-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
                   base64.b64encode(SCRIPT.encode("utf-16le")).decode("ascii")]
        try:
            self.child = self.popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, env=env, close_fds=True, shell=False,
                creationflags=0x08000000)  # CREATE_NO_WINDOW
        except BaseException as error:
            # Do not assert a constructor exception proves zero process effects.
            self.failed = True
            self._held.append((self, error))
            raise CommandObservationError("CIM_HELPER_START_UNCERTAIN") from error
        child = self.child
        primary, stdout, stderr = None, None, None
        try:
            stdout, stderr = child.communicate(json.dumps(pids).encode("ascii"), timeout=10)
            if child.poll() is None:
                raise CommandObservationError("CIM_HELPER_EXIT_UNPROVEN")
        except BaseException as error:
            primary = error
            try:
                if child.poll() is None:
                    child.terminate()  # Only this fresh Popen's retained handle.
                child.wait(timeout=5)
                # Rejoin the same communicate reader threads before pipe close.
                child.communicate(timeout=5)
                if child.poll() is None:
                    raise CommandObservationError("CIM_HELPER_CLEANUP_UNPROVEN")
            except BaseException as cleanup:
                self.failed = True
                self._held.append((self, child, primary, cleanup))
                raise BaseExceptionGroup("CIM helper custody remains held", [primary, cleanup])
        # communicate closes stdin for EOF and manages reader/output closure.
        # Explicit cleanup and transaction release below follow proven exit.
        try:
            for pipe in (child.stdin, child.stdout, child.stderr):
                if pipe is not None and not pipe.closed:
                    pipe.close()
        except BaseException as close_error:
            self.failed = True
            self._held.append((self, child, primary, close_error))
            raise BaseExceptionGroup("CIM helper pipe custody remains held",
                                     [x for x in (primary, close_error) if x is not None])
        self.child = None
        # Preserve bounded diagnostics only after helper/reader cleanup. This
        # observation never authenticates a row or grants recovery authority.
        self.last_result = {"helperExitCode": child.returncode,
            "stdoutBytes": len(stdout) if type(stdout) is bytes else None,
            "stderrBytes": len(stderr) if type(stderr) is bytes else None,
            "stdoutSha256": hashlib.sha256(stdout).hexdigest() if type(stdout) is bytes else None,
            "stderrSha256": hashlib.sha256(stderr).hexdigest() if type(stderr) is bytes else None,
            "stderrPreview": stderr[:4096].decode("utf8", errors="replace") if type(stderr) is bytes else None,
            "stderrPreviewTruncated": type(stderr) is bytes and len(stderr) > 4096}
        if primary is not None:
            raise CommandObservationError("CIM_QUERY_FAILED_AFTER_HELPER_EXIT") from primary
        if (child.returncode != 0 or type(stdout) is not bytes or type(stderr) is not bytes
                or stderr or not 0 < len(stdout) <= 1024 * 1024):
            raise CommandObservationError("CIM_HELPER_RESULT_UNPROVEN")
        def unique_object(pairs):
            value = {}
            for key, item in pairs:
                if key in value: raise CommandObservationError("CIM_DUPLICATE_JSON_FIELD")
                value[key] = item
            return value
        try:
            return json.loads(stdout.decode("utf-8", errors="strict"), object_pairs_hook=unique_object)
        except (ValueError, UnicodeError) as error:
            raise CommandObservationError("CIM_HELPER_JSON_UNPROVEN") from error


def observe_commands(pins, identities, reader):
    """The same retained process objects must stay alive throughout observation.

    Windows PID uniqueness plus an unsignaled process at both endpoints excludes
    reuse during this query. Parent PID alone never authenticates original parent
    birth. The host must bind parent birth/history and pinned image objects.
    """
    if type(identities) is not tuple or len(identities) != 2:
        raise CommandObservationError("EXACT_RETAINED_PAIR_REQUIRED")
    pids = tuple(identity.pid for identity in identities)
    if len(set(pids)) != 2:
        raise CommandObservationError("DISTINCT_RETAINED_PAIR_REQUIRED")
    def check_alive():
        for identity in identities:
            if pins.retain(identity.pid, expected=identity) != identity or pins.alive(identity) is not True:
                raise CommandObservationError("RETAINED_CONTROLLER_CHANGED_OR_EXITED")
    check_alive()
    rows = reader.query(pids)
    if type(rows) is not list or len(rows) != 2:
        raise CommandObservationError("CIM_EXACT_PAIR_ROWS_REQUIRED")
    indexed = {}
    for row in rows:
        if (type(row) is not dict or set(row) != {"pid", "parentPid", "name", "commandLine", "image", "createdFileTime"}
                or type(row["pid"]) is not int or row["pid"] not in pids or row["pid"] in indexed
                or type(row["parentPid"]) is not int or not 0 < row["parentPid"] <= 0xffffffff
                or any(type(row[key]) is not str or not 0 < len(row[key]) < bound or "\0" in row[key]
                       for key, bound in (("name", 260), ("commandLine", 32768), ("image", 32768), ("createdFileTime", 21)))
                or not row["createdFileTime"].isascii() or not row["createdFileTime"].isdecimal()):
            raise CommandObservationError("CIM_CONTROLLER_ROW_INVALID")
        indexed[row["pid"]] = row
    observations = []
    for identity in identities:
        row = indexed[identity.pid]
        cim_birth = int(row["createdFileTime"])
        # WMI datetime has microsecond precision; this is only corroboration.
        if not 0 < cim_birth < 2**64 or cim_birth // 10 != identity.created_filetime // 10:
            raise CommandObservationError("CIM_CONTROLLER_BIRTH_MISMATCH")
        argv = pins.parse_command_line(row["commandLine"])
        observations.append(CommandObservation(identity.pid, row["parentPid"], identity.created_filetime,
            cim_birth, identity.image, row["image"], row["commandLine"], argv))
    check_alive()  # Include parsing/validation within the retained-object bracket.
    return tuple(observations)


if __name__ == "__main__":
    raise SystemExit("SOURCE_ONLY_CANONICAL_HOST_REQUIRED")
