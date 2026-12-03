"""One-use monitor core for the existing Starfield splash screen.

No original build/source/checkpoint is replaced. The reviewed starter and
analyzer must be beside this file. The splash adapter owns the operator UI.
"""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import queue
import re
import runpy
import stat
import subprocess
import sys
import threading
import time
import types
import uuid
import zipfile


WORKSPACE = Path.home() / "Documents" / "Codex" / "2026-11-05" / "starfield-vr-did-not-start-and"
SOURCE = WORKSPACE / "work" / "stephanos-openxr"
OUTPUTS = WORKSPACE / "outputs"
RUN_DIRECTORY = OUTPUTS / "Starfield-VR-monitor-one-click-v1"
GAME = Path(r"C:\Program Files (x86)\Steam\steamapps\common\Starfield\Starfield.exe")
SCHEMA = "stephanos.native-eye-output.one-click.v1"
HELPER_NAME = "start_native_eye_output_session.py"
ANALYZER_NAME = "analyze_native_eye_output_session.py"
HELPER_SHA256 = "4ab371616f27de7c424d0de523c4bbf09d948fcda2098ff425a88f0eac15bc9d"
ANALYZER_SHA256 = "18c2ec52d3d0184e7b6c2a77efe45108d5843a524c3386d285f50f83f3395336"
HANDOFF_SHA256 = "2c234970c5bcd7cf54544c496a7f74b398ee2ecaa9055ebcead4f64d5c42685f"
DLL_SHA256 = "43e6fd3b2a3e92abd11312e46d1f17ef427a220185fb4a3271b702b7efab8448"
LOADER_SHA256 = "44d00cd273e767077add83f95b149dfb83edbf2cd3f01988928f153ee5de009c"
MAPPED_IDENTITY_SHA256 = "1673d03577c8a1381983b2fbe130db212fcac577293334d747d4f71fb83efffa"
WAITING = "FRESH_MONITOR_GAME_WAITING_FOR_SAVE"
FINISHED = {"GAME_EXIT_OBSERVED_PROXY_RESTORED", "PRELAUNCH_ABORT_PROXY_RESTORED"}
MAX_CAPTURE_BYTES = 64 * 1024 * 1024
MAX_CHILD_BYTES = 4 * 1024 * 1024
INTERNAL_ACTIONS = {"modules", "stock", "scene", "load"}
CUSTODY_NAME = "monitor_session_custody.py"
CUSTODY_SHA256 = "472c304724ff8c4085d46505971af996a8e2c1de4b859a59a71352dc1055ee59"
PAIRED_ADAPTER_NAME = "paired_session_adapter.py"
PAIRED_ADAPTER_SHA256 = "e8a6bd22b3e3e0dd1db71879a1a0fd8452c1cbedc206b228b545b964fcf3ade8"
REVIEWED_LEGACY_RUNNER_HASHES = frozenset({
    "26cc78b3eb8b8eac551f305a028de3ec5c6f8f80d9e9809544f742ff47ec4c2c",
    "f40df00ff7378b8d3c62714bfb32702226746735f73d804a2c5f3e3727f7ba6c",
    "6e296ff22f3de9fc1ec0ef4a6751cc7cc85b315a2641a8d20c0e1d9bb6c1d4b3"})
# Historical validation only; these hashes do not authorize a current child.
REVIEWED_PAIRED_RUNNER_HASHES = frozenset({
    "81a2e4ab5c97093c4f8d25d8d33ea455d06549ac249d68c2a508625c46c73dec",
    "7e2e4aa7ddbe1ce1473fa69b8714c94d6b6e303182491fecf9d0b93c4946598b"})


class Blocked(RuntimeError):
    pass


class UncertainChild(Blocked):
    """A dispatched child has not returned; it must never be repeated."""


# An incomplete canonical recovery retains its exact exclusion/handle graph.
# It is never converted into automatic expired-lock or PID-only takeover.
_HELD_PRELAUNCH_RECONCILIATIONS = {}


def utc():
    return datetime.now(timezone.utc).isoformat()


def plain_path(path):
    path = Path(path).absolute()
    for item in (path,) + tuple(path.parents):
        try:
            info = item.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 0x400:
            raise Blocked("A required path is a symlink/reparse point: " + str(item))
    return path


def prelaunch_reconciliation_held():
    """Shared conservative hold; absence never proves recovery completion.

    The qualified host reserves this fixed canonical marker before deleting the
    dead owner's lock and removes its exact object only after durable consumption.
    Other processes need no receipt parser to honor the same held transaction.
    """
    if _HELD_PRELAUNCH_RECONCILIATIONS:
        return True
    try:
        plain_path(RUN_DIRECTORY / "prelaunch-reconciliation.json").stat()
    except FileNotFoundError:
        return False
    return True


def bounded_bytes(path, maximum):
    path = plain_path(path)
    if not path.is_file() or path.stat().st_size > maximum:
        raise Blocked("Missing, non-regular or oversized file: " + path.name)
    with path.open("rb") as stream:
        raw = stream.read(maximum + 1)
    if len(raw) > maximum:
        raise Blocked("File grew beyond its read bound: " + path.name)
    return raw


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def strict_json(raw):
    def pairs(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError("Duplicate JSON field: " + key)
            result[key] = value
        return result
    def constant(value):
        raise ValueError("Invalid JSON number: " + value)
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8-sig")
    return json.loads(raw, object_pairs_hook=pairs, parse_constant=constant)


def write_new(path, raw):
    path = plain_path(path)
    descriptor = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_BINARY", 0), 0o600)
    with os.fdopen(descriptor, "wb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())


def json_bytes(record):
    return (json.dumps(record, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")


def process_valid(process):
    return (isinstance(process, dict) and type(process.get("pid")) is int
            and 0 < process["pid"] < 2**32
            and str(process.get("path", "")).casefold() == str(GAME).casefold()
            and isinstance(process.get("createdFileTime"), str)
            and re.fullmatch(r"[1-9][0-9]{16,19}", process["createdFileTime"]) is not None)


def same_process(first, second):
    return (process_valid(first) and process_valid(second)
            and first["pid"] == second["pid"]
            and first["createdFileTime"] == second["createdFileTime"])


def native_process_birth(handle=None):
    """Query only the current process or an already-retained native handle."""
    import ctypes as C
    from ctypes import wintypes as W
    kernel = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
    kernel.GetCurrentProcess.restype = W.HANDLE
    kernel.GetProcessId.argtypes, kernel.GetProcessId.restype = [W.HANDLE], W.DWORD
    kernel.GetProcessTimes.argtypes = [W.HANDLE] + [C.POINTER(W.FILETIME)] * 4
    kernel.GetProcessTimes.restype = W.BOOL
    kernel.WaitForSingleObject.argtypes, kernel.WaitForSingleObject.restype = [W.HANDLE, W.DWORD], W.DWORD
    if handle is None:
        handle = kernel.GetCurrentProcess()
    values = [W.FILETIME() for _ in range(4)]
    pid = kernel.GetProcessId(handle)
    if (not pid or not kernel.GetProcessTimes(handle, *(C.byref(value) for value in values))
            or kernel.WaitForSingleObject(handle, 0) != 258):
        raise Blocked("The exact live helper process identity cannot be observed.")
    return {"pid": int(pid), "createdFileTime": str((values[0].dwHighDateTime << 32) | values[0].dwLowDateTime)}


@contextmanager
def cleanup_process_identities():
    """Retain the actual Python parent while admitting its cleanup child."""
    import ctypes as C
    from ctypes import wintypes as W
    kernel = C.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
    kernel.OpenProcess.argtypes, kernel.OpenProcess.restype = [W.DWORD, W.BOOL, W.DWORD], W.HANDLE
    kernel.CloseHandle.argtypes, kernel.CloseHandle.restype = [W.HANDLE], W.BOOL
    handle = kernel.OpenProcess(0x101000, False, os.getppid())  # query-limited + synchronize only
    if not handle:
        raise Blocked("The cleanup helper's actual parent could not be retained.")
    try:
        yield lambda: {"parent": native_process_birth(handle), "child": native_process_birth()}
    finally:
        kernel.CloseHandle(handle)


def waiting_receipt(session, dll_sha256=DLL_SHA256):
    if (not isinstance(session, dict) or session.get("stage") != WAITING
            or session.get("launchRequested") is not True
            or session.get("handoffSha256") != HANDOFF_SHA256
            or session.get("reviewedDllSha256") != dll_sha256
            or any(session.get(field) is not False for field in
                   ("injected", "captureAttempted", "saveLoadedConfirmed"))
            or not re.fullmatch(r"[0-9a-f]{32}", str(session.get("sessionId", "")))
            or not process_valid(session.get("process"))):
        raise Blocked("The saved starter session is not an unconsumed waiting monitor process.")
    return session


def waiting_session(status, dll_sha256=DLL_SHA256):
    if not isinstance(status, dict) or status.get("operationLockPresent") is not False:
        raise Blocked("The existing starter has a busy or unresolved operation lock.")
    session = waiting_receipt(status.get("session"), dll_sha256)
    games = status.get("games")
    if (not isinstance(games, list) or len(games) != 1
            or not same_process(games[0], session["process"])
            or status.get("proxyState") != "isolated"):
        raise Blocked("The sole live game/proxy does not match the saved monitor process.")
    return session


def readiness_valid(record, pid):
    if not isinstance(record, dict):
        return False
    before, after = record.get("counterBefore"), record.get("counterAfter")
    flags = record.get("loadedFlags")
    # A wrapping counter is refused rather than treated as unobserved progress.
    return (type(record.get("pid")) is int and record["pid"] == pid
            and isinstance(flags, list) and len(flags) == 2
            and all(type(item) is int for item in flags) and flags == [0, 1]
            and record.get("loadedCandidate") is True and record.get("rootStable") is True
            and type(before) is int and type(after) is int
            and 0 <= before < after <= 0xFFFFFFFF)


class Journal:
    """One exclusive owner and CAS-protected durable state, outside SOURCE."""
    def __init__(self, directory):
        self.directory = plain_path(directory)
        self.path = self.directory / "session.json"
        self.lock = self.directory / "operator.lock"
        self.token = None
        self.version = None
        self.write_uncertain = False
        self.state = None
        self.dll_sha256 = DLL_SHA256
        self.reconciliation_custody = None
        self.reconciled_open_pending = False

    def acquire(self):
        if self.reconciliation_custody is not None or prelaunch_reconciliation_held():
            raise Blocked("The same prelaunch reconciliation is still unresolved.")
        if self.reconciled_open_pending:
            self.reconciled_open_pending = False
            was_uncertain = self.write_uncertain
            # Any failed I/O or parse during pickup must retain the replacement
            # token. A failed read is not permission for release() to erase it.
            self.write_uncertain = True
            if (was_uncertain or self.token is None
                    or bounded_bytes(self.lock, 8192) != self.token
                    or sha256(bounded_bytes(self.path, 1024 * 1024)) != self.version):
                raise Blocked("The reconciled cleanup owner changed before pickup.")
            self.write_uncertain = False
            return False  # Existing failed attempt, never fresh launch admission.
        self.acquire_lock()
        self.admit_new_state()
        return self.open_state()

    def admit_new_state(self):
        pass

    def new_fields(self):
        return {}

    def acquire_lock(self):
        if prelaunch_reconciliation_held():
            raise Blocked("A canonical prelaunch reconciliation holds shared custody.")
        self._create_owner_lock(json_bytes({"owner": uuid.uuid4().hex, "pid": os.getpid(), "utc": utc()}))
        if prelaunch_reconciliation_held():
            self.write_uncertain = True
            raise Blocked("Prelaunch reconciliation began during owner acquisition; the new lock is held.")

    def _create_owner_lock(self, token, reconciliation_graph=None):
        if prelaunch_reconciliation_held() and not (
                reconciliation_graph is self.reconciliation_custody
                and reconciliation_graph is not None
                and len(_HELD_PRELAUNCH_RECONCILIATIONS) == 1
                and next(iter(_HELD_PRELAUNCH_RECONCILIATIONS.values())) is reconciliation_graph):
            raise Blocked("Only the retained transaction may create its replacement owner token.")
        plain_path(self.lock.parent.parent)
        self.lock.parent.mkdir(exist_ok=True)
        plain_path(self.lock.parent)
        self.token = token
        try:
            write_new(self.lock, self.token)
        except FileExistsError as exc:
            self.token = None
            raise Blocked("This monitor window is already running, or a previous operation is unresolved. The lock is preserved.") from exc

    def reconcile_prelaunch_owner(self, recovery, host, inspection, receipt):
        """Internal canonical-host transition after authenticated exact-owner exit.

        No CLI, automatic expiry, PID-only inference or receipt-file admission.
        The separately qualified host authenticates the originating retirement
        result and retains reconciliation exclusion across the lock gap. Its
        deletion port acts on the authenticated old file OBJECT, not a pathname.
        Missing ports/authority refuse before effects. See the recovery contract.
        """
        if (self.token is not None or self.state is not None or self.version is not None
                or self.write_uncertain or self.reconciliation_custody is not None
                or _HELD_PRELAUNCH_RECONCILIATIONS):
            raise Blocked("Prelaunch reconciliation requires an unused canonical journal and no held transaction.")
        plan = recovery.read_inspection(inspection)
        attempt = plan["attemptId"]
        if (not isinstance(attempt, str) or re.fullmatch(r"(?:000[1-9]|00[12][0-9]|003[0-2])-[0-9a-f]{32}", attempt) is None
                or plan["runId"] != attempt.split("-")[1]):
            raise Blocked("Prelaunch reconciliation attempt differs.")
        expected = plain_path(RUN_DIRECTORY / "paired-source-v1" / "attempts" / attempt)
        if (self.directory != expected or self.path != expected / "session.json"
                or self.lock != plain_path(RUN_DIRECTORY / "operator.lock")):
            raise Blocked("Reconciliation cannot select another journal or lock.")
        retained = host.reconciliation_exclusion(inspection, receipt)
        graph = (self, host, retained, inspection, receipt)
        reserved = False
        completed = False
        try:
            authenticated_hash = host.authenticate_retirement_result(retained, inspection, receipt)
            binding = recovery.validate_exit_receipt(receipt, inspection, authenticated_hash)
            if (binding.get("scope") != "cleanup-only" or binding.get("attemptId") != attempt
                    or binding.get("freshLaunchAllowed") is not False or binding.get("normalExitProven") is not False):
                raise Blocked("The authenticated retirement result is not cleanup-only.")
            host.verify_reconciliation_environment(retained, inspection)
            inputs = host.read_reconciliation_inputs(retained)
            for name in ("outer", "starter", "startStdout", "lock"):
                if type(inputs.get(name)) is not bytes or inputs[name] != base64.b64decode(plan["rawEvidence"][name], validate=True):
                    raise Blocked("Original prelaunch reconciliation evidence changed: " + name)
            original = strict_json(inputs["outer"])
            old_lock = strict_json(inputs["lock"])
            if (original.get("schema") != SCHEMA or original.get("workspace") != str(WORKSPACE)
                    or original.get("runId") != plan["runId"] or original.get("attemptId") != attempt
                    or original.get("sessionProfile") != "paired-source-v1"
                    or original.get("stage") != "CLEANUP_REQUIRED" or original.get("outcome") != "BLOCKED_BEFORE_PROBE"
                    or original.get("captureAttempted") is not False or original.get("saveLoadedConfirmed") is not False
                    or original.get("process") is not None or original.get("activeChild") is not None
                    or original.get("recoveryOwner") is not None
                    or old_lock.get("owner") != plan["lockOwner"]
                    or old_lock.get("owner") != original.get("operatorLockOwner")
                    or type(old_lock.get("pid")) is not int or old_lock["pid"] != original.get("windowProcessId")
                    or old_lock["pid"] != plan["controllers"]["python"]["pid"]):
                raise Blocked("The original failed owner identity cannot be reconciled.")
            token = json_bytes({"owner": uuid.uuid4().hex, "pid": os.getpid(), "utc": utc()})
            transition = {"schema": "stephanos.starfield-prelaunch-journal-reconciliation.v1",
                "attemptId": attempt, "snapshotSha256": inspection.sha256,
                "retirementReceiptSha256": authenticated_hash, "oldLockSha256": sha256(inputs["lock"]),
                "newLockSha256": sha256(token), "newOwner": strict_json(token),
                "scope": "cleanup-only", "originalOutcome": original["outcome"],
                "freshLaunchAllowed": False, "normalExitProven": False}
            # A partial reservation write is itself uncertain durable custody.
            reserved = True
            self.write_uncertain = True
            self.reconciliation_custody = graph
            _HELD_PRELAUNCH_RECONCILIATIONS[inspection.sha256] = graph
            host.reserve_reconciliation_new(retained, transition, token)
            host.verify_reconciliation_marker(retained, transition)
            host.verify_reconciliation_environment(retained, inspection)
            host.remove_exact_dead_lock(retained, inputs["lock"])
            # Independent exclusion spans this gap. Existing O_EXCL remains the
            # final arbiter: losing to another owner never permits deleting it.
            self._create_owner_lock(token, graph)
            host.verify_replacement_lock(retained, token)
            # Explicit narrow handoff: revalidate the original pinned object,
            # release ONLY its journal write barrier under separate exclusion.
            # All other evidence/namespace/source/receipt pins stay retained.
            host.begin_cleanup_journal_write(retained, inputs["outer"])
            if self.open_state() is not False:
                raise Blocked("Recovery unexpectedly created a new monitor attempt.")
            host.pin_cleanup_journal_result(retained, self.version)
            preserved = lambda value: {key: item for key, item in value.items() if key not in {"updatedUtc", "recoveryOwner"}}
            owner = self.state.get("recoveryOwner")
            if (json_bytes(preserved(self.state)) != json_bytes(preserved(original))
                    or not isinstance(owner, dict) or owner.get("scope") != "cleanup-only"
                    or owner.get("owner") != strict_json(token)["owner"] or owner.get("pid") != os.getpid()
                    or owner.get("runId") != original["runId"]
                    or owner.get("runnerSha256") != sha256(bounded_bytes(Path(__file__), 256 * 1024))):
                raise Blocked("Reconciliation failed to preserve the failed attempt or bind cleanup-only custody.")
            host.commit_reconciliation_new(retained, {**transition,
                "state": "CLEANUP_ONLY_OWNER_BOUND", "newOuterSha256": self.version})
            host.remove_consumed_reconciliation_marker(retained, transition)
            completed = True
        except BaseException:
            if reserved:
                self.write_uncertain = True
                # Retain before secondary reporting; even a reporting failure
                # cannot release the graph or admit another automatic attempt.
                host.retain_reconciliation(retained, inspection, self.token)
            raise
        finally:
            if not reserved or completed:
                try:
                    host.close_reconciliation(retained)
                except BaseException:
                    self.write_uncertain = True
                    self.reconciliation_custody = graph
                    _HELD_PRELAUNCH_RECONCILIATIONS[inspection.sha256] = graph
                    raise
        self.reconciliation_custody = None
        _HELD_PRELAUNCH_RECONCILIATIONS.pop(inspection.sha256)
        self.write_uncertain = False
        self.reconciled_open_pending = True
        return binding
    def open_state(self):
        self.directory.mkdir(exist_ok=True)
        plain_path(self.directory)
        if self.path.exists():
            raw = bounded_bytes(self.path, 1024 * 1024)
            state = strict_json(raw)
            if (not isinstance(state, dict) or state.get("schema") != SCHEMA
                    or state.get("workspace") != str(WORKSPACE)
                    or state.get("handoffSha256") != HANDOFF_SHA256
                    or state.get("reviewedDllSha256") != self.dll_sha256
                    or not re.fullmatch(r"[0-9a-f]{32}", str(state.get("runId", "")))):
                raise Blocked("The existing one-click session identity differs; it is preserved.")
            self.version, self.state = sha256(raw), state
            return False
        self.state = {"schema": SCHEMA, "runId": uuid.uuid4().hex, "workspace": str(WORKSPACE),
                      "handoffSha256": HANDOFF_SHA256, "reviewedDllSha256": self.dll_sha256,
                      "createdUtc": utc(), "stage": "RESERVED", "events": [],
                      "captureAttempted": False, "saveLoadedConfirmed": False,
                      "starterSessionId": None, "process": None, "activeChild": None,
                      "childCalls": [], "probeLoadedProven": False, "probeLoadState": "NOT_ATTEMPTED",
                      "operatorLockOwner": strict_json(self.token)["owner"],
                      "windowProcessId": os.getpid(), "headsetNeeded": False}
        self.state.update(self.new_fields())
        self.save(new=True)
        return True

    def save(self, new=False):
        self.state["updatedUtc"] = utc()
        raw = json_bytes(self.state)
        if len(raw) > 1024 * 1024:
            raise Blocked("Session record would exceed its bound; no further action is admitted.")
        if not new and (self.version is None or sha256(bounded_bytes(self.path, 1024 * 1024)) != self.version):
            self.write_uncertain = True
            raise Blocked("Session changed outside this window; preserving it and its lock.")
        self.write_uncertain = True
        if new:
            write_new(self.path, raw)
        else:
            temporary = self.directory / ("session." + uuid.uuid4().hex + ".tmp")
            write_new(temporary, raw)
            if sha256(bounded_bytes(self.path, 1024 * 1024)) != self.version:
                raise Blocked("Session changed before its durable update; both records are preserved.")
            os.replace(temporary, self.path)
        self.version = sha256(raw)
        self.write_uncertain = False

    def event(self, stage, **fields):
        self.state.update(fields, stage=stage)
        self.state["events"].append({"stage": stage, "utc": utc()})
        self.save()

    def release(self):
        if self.token is None or self.write_uncertain or self.reconciliation_custody is not None or prelaunch_reconciliation_held():
            return
        if self.state and self.state.get("activeChild") is not None:
            return
        if bounded_bytes(self.lock, 8192) != self.token:
            raise Blocked("Operation lock identity changed; preserving it.")
        self.lock.unlink()
        self.token = None


class Monitor:
    """Platform-injected state machine. No GUI callback is synthesized here."""
    def __init__(self, journal, host, notify=lambda _message: None):
        self.journal, self.host, self.notify = journal, host, notify
        self.cancelled = threading.Event()
        self.confirmation_available = False
        self.guard = None
        self.owned_in_this_window = False

    @property
    def state(self):
        return self.journal.state

    def prepare(self):
        fresh = self.journal.acquire()
        self.host.verify_artifacts()
        if not fresh:
            # Reopening can only collect evidence and finish the SAME process.
            self.confirmation_available = False
            return "existing"
        if self.cancelled.is_set():
            return self.finish("CANCELLED_BEFORE_PROBE")
        self.notify("Checking the saved files and current Starfield process…")
        status = self.host.helper("status")
        if status.get("operationLockPresent") is not False:
            raise Blocked("An existing starter operation is unresolved; it will not be repeated.")
        self.host.assert_no_capture()
        if status.get("session") is None:
            if status.get("games") != [] or status.get("proxyState") != "restored":
                raise Blocked("Starfield must be closed and the original proxy restored before this fresh test.")
            self.journal.event("STARTER_LAUNCH_INTENT")
            self.notify("Opening Starfield for the monitor test…")
            if self.cancelled.is_set():
                return self.finish("CANCELLED_BEFORE_PROBE")
            start_receipt = self.host.helper("start")
            self.state["starterStartReceipt"] = start_receipt
            if start_receipt.get("launchRequested") is False:
                # Cleanup custody follows the authenticated returned invocation,
                # even when it never became a waiting game. This grants no
                # Save loaded button, second launch or capture capability.
                self.host.bind_prelaunch_starter()
                self.owned_in_this_window = True
                raise Blocked("Starfield did not launch; the owned prelaunch attempt requires cleanup.")
            returned = waiting_receipt(start_receipt, self.journal.dll_sha256)
            self.state.update(starterSessionId=returned["sessionId"], process=returned["process"],
                              starterSession=returned, ownershipSource="this_window_start_receipt")
            self.journal.save()
            self.owned_in_this_window = True
            status = self.host.helper("status")
        else:
            self.state["adoptedExistingWaitingStarter"] = True
        session = waiting_session(status, self.journal.dll_sha256)
        self.guard = self.host.open_guard(session["process"])
        self.journal.event("WAITING_FOR_FRESH_SAVE_CONFIRMATION", process=session["process"],
                           starterSessionId=session["sessionId"], starterSession=session)
        self.confirmation_available = True
        self.owned_in_this_window = True
        return "waiting"

    def _same_waiting_process(self):
        status = self.host.helper("status")
        session = waiting_session(status, self.journal.dll_sha256)
        if (session["sessionId"] != self.state.get("starterSessionId")
                or not same_process(session["process"], self.state.get("process"))):
            raise Blocked("The waiting process/session changed; no probe will be loaded.")
        if self.guard is None:
            self.guard = self.host.open_guard(self.state["process"])
        if not self.host.guard_alive(self.guard):
            raise Blocked("The owned game process has exited; this attempt cannot be reused.")
        self.state["lastObservedProcessIdentity"] = {"process": status["games"][0], "observedUtc": utc()}
        self.journal.save()
        return session

    def confirm_save_loaded(self):
        """Called ONLY by this window's actual 'Save loaded' button handler."""
        if (not self.confirmation_available or self.state.get("stage") != "WAITING_FOR_FRESH_SAVE_CONFIRMATION"
                or self.state.get("captureAttempted") is not False):
            raise Blocked("A fresh button confirmation is not available for this session.")
        self.confirmation_available = False
        self._same_waiting_process()
        process = self.state["process"]
        self.journal.event("FRESH_SAVE_BUTTON_CONFIRMED", saveLoadedConfirmed=True,
                           saveConfirmation={"source": "current_window_button", "utc": utc(),
                                             "runId": self.state["runId"],
                                             "starterSessionId": self.state["starterSessionId"],
                                             "pid": process["pid"], "createdFileTime": process["createdFileTime"]})
        if self.cancelled.is_set():
            return self.finish("CANCELLED_BEFORE_PROBE")
        self.notify("Returning focus to Starfield. Leave your character still while the test runs.")
        if not self.host.focus_game(process, self.guard):
            raise Blocked("The owned game could not be brought to the foreground. No probe was loaded.")
        self.host.verify_artifacts()
        self._same_waiting_process()
        modules = self.host.original_check("modules", process)
        if (not isinstance(modules, dict) or type(modules.get("pid")) is not int or modules.get("pid") != process["pid"]
                or modules.get("createdFileTime") != process["createdFileTime"]
                or modules.get("independentModulesPassed") is not True):
            raise Blocked("Fresh process / stock-DXGI / provider absence was not verified.")
        scene = self.host.original_check("scene", process)
        self.state["sceneReadiness"] = scene
        if not readiness_valid(scene, process["pid"]):
            # Read-only denial; no stock receipt or capture attempt was created.
            self.journal.event("WAITING_FOR_FRESH_SAVE_CONFIRMATION", saveLoadedConfirmed=False,
                               readinessMessage="The loaded scene/counter was not ready. Load the save, leave the game unpaused, and confirm again.")
            self.confirmation_available = True
            return "waiting"
        self.host.assert_stock_absent(process)
        stock = self.host.original_check("stock", process)
        if (not isinstance(stock, dict) or type(stock.get("pid")) is not int or stock.get("pid") != process["pid"]
                or stock.get("proxyMapped") is not False
                or str(stock.get("systemDxgi", "")).casefold() != r"c:\windows\system32\dxgi.dll"
                or stock.get("rollbackReceipt") != "proxy-isolation-receipt.json"):
            raise Blocked("The stock DXGI receipt did not pass its independent checks.")
        self.state.update(moduleReadiness=modules, stockDxgi=stock)
        self.journal.save()
        self._same_waiting_process()
        self.host.assert_no_capture()
        if self.cancelled.is_set():
            return self.finish("CANCELLED_BEFORE_PROBE")
        attempt = uuid.uuid4().hex
        self.journal.event("CAPTURE_ATTEMPT_RESERVED", captureAttempted=True,
                           captureAttemptToken=attempt, captureAbsentBeforeLoad=True,
                           observedProcessCreatedFileTime=self.state["lastObservedProcessIdentity"]["process"]["createdFileTime"],
                           probeLoadState="UNKNOWN",
                           loaderInvocationUtc=utc())
        start_time = self.host.monotonic()
        deadline = start_time + 210.0
        self.state["watchdogSecondsFromInvocation"] = 210
        self.journal.save()
        if self.cancelled.is_set():
            self.journal.event("CANCELLED_AFTER_RESERVATION_BEFORE_LOADER", probeLoadState="NOT_DISPATCHED")
            return self.finish("CANCELLED_BEFORE_PROBE")
        self.notify("Running the reviewed monitor capture. This stage is bounded to 3½ minutes.")
        try:
            loader = self.host.load_once(process, attempt, deadline)
            self.state["loaderReceipt"] = loader
            self.state["probeLoadedProven"] = bool(isinstance(loader, dict)
                                                   and loader.get("moduleLoaded") is True
                                                   and loader.get("pid") == process["pid"]
                                                   and loader.get("dllSha256") == self.journal.dll_sha256)
            if self.state["probeLoadedProven"]:
                self.state["probeLoadState"] = "MODULE_LOAD_PROVEN"
            deadline = min(deadline, self.host.monotonic() + 180.0)
            self.journal.event("LOADER_RETURNED_CAPTURE_PENDING")
        except UncertainChild as error:
            # The same child may still be running. No new loader is permitted.
            self.state["loaderError"] = str(error)
            self.journal.event("LOADER_DISPATCH_UNRESOLVED")
        except Exception as error:
            # Failed/invalid stdout can occur after injection; still allow the
            # bounded native worker to finish and inspect whatever it recorded.
            self.state["loaderError"] = str(error)
            self.journal.event("LOADER_FAILED_OR_RECEIPT_INVALID")
        terminal_seen = False
        while self.host.monotonic() < deadline:
            if self.cancelled.is_set() or not self.host.guard_alive(self.guard):
                break
            if self.host.capture_terminal_seen(process):
                terminal_seen = True
                self.host.sleep(1.0)  # Native post-restoration/report delay is 250 ms.
                break
            self.host.sleep(min(1.0, max(0.0, deadline - self.host.monotonic())))
        timed_out = not terminal_seen and not self.cancelled.is_set() and self.host.monotonic() >= deadline
        self.journal.event("CAPTURE_WAIT_ENDED", terminalSeen=terminal_seen, timedOut=timed_out,
                           cancelledByOperator=self.cancelled.is_set())
        return self.finish("CAPTURE_WAIT_ENDED")

    def finish(self, reason="OPERATOR_REQUESTED_CLEANUP"):
        self.confirmation_available = False
        if self.state is None:
            raise Blocked("No owned one-click session is available for cleanup.")
        self.notify("Closing the owned game normally and checking proxy restoration…")
        self.state["finishReason"] = reason
        self.journal.save()
        try:
            # An unresolved launcher could still start later. Frozen helper must
            # not be raced. A live loader, unlike a launcher, never starts games.
            active = self.state.get("activeChild")
            if active and active.get("role") != "load":
                raise Blocked("A prior non-loader operation is unresolved; cleanup is held for reconciliation.")
            status = self.host.helper("status")
            if status.get("operationLockPresent") is not False:
                raise Blocked("The original starter is busy/unresolved; no cleanup will race it.")
            session = status.get("session")
            if not isinstance(session, dict):
                if status.get("games") == [] and status.get("proxyState") == "restored":
                    cleanup = {"stage": "NO_STARTER_SESSION_NO_GAME_PROXY_RESTORED", "proxyRestored": True,
                               "gameExitObserved": False, "normalExitProven": False}
                else:
                    raise Blocked("No owned starter session was found; game and proxy are preserved.")
            else:
                expected_id = self.state.get("starterSessionId")
                if expected_id is None and self.state.get("starterStartReceipt", {}).get("launchRequested") is False:
                    # An older owner may have saved the failed return before
                    # binding it. Recover only its exact returned stdout and
                    # fixed starter; status by itself cannot confer ownership.
                    self.host.bind_prelaunch_starter()
                    expected_id = self.state.get("starterSessionId")
                if expected_id is None or session.get("sessionId") != expected_id:
                    raise Blocked("The starter session is not bound to this GUI attempt; cleanup is held.")
                recorded = self.state.get("process")
                if recorded is not None and not same_process(session.get("process"), recorded):
                    raise Blocked("The starter process identity changed; no automatic close is permitted.")
                cleanup = self.host.helper("finish")
            self.state["cleanupReceipt"] = cleanup
            self.state["cleanupComplete"] = (cleanup.get("proxyRestored") is True
                                             and cleanup.get("stage") in FINISHED | {"NO_STARTER_SESSION_NO_GAME_PROXY_RESTORED"})
        except Exception as error:
            self.state.update(cleanupComplete=False, cleanupError=str(error))
        self.journal.event("CLEANUP_COMPLETE" if self.state.get("cleanupComplete") else "CLEANUP_REQUIRED")
        self.host.collect_results(self.state)
        self.journal.save()
        return "done" if self.state.get("cleanupComplete") else "cleanup"

    def fail(self, error):
        self.confirmation_available = False
        if self.state is None or self.journal.write_uncertain:
            return "blocked"
        self.state["error"] = str(error)
        self.journal.event("BLOCKED")
        if (self.owned_in_this_window and self.state.get("starterSessionId") is not None
                and self.state.get("activeChild") is None):
            return self.finish("BLOCKED_AFTER_OWNED_START")
        self.host.collect_results(self.state)
        self.journal.save()
        return "blocked"


def pinned_module(path, expected, module_name):
    """Execute the exact bytes checked, not a second pathname read or pyc."""
    raw = bounded_bytes(path, 256 * 1024)
    if sha256(raw) != expected:
        raise Blocked("Reviewed Python file changed: " + Path(path).name)
    module = types.ModuleType(module_name)
    module.__file__ = str(path)
    module.__spec__ = importlib.util.spec_from_file_location(module_name, path)
    sys.modules[module_name] = module
    exec(compile(raw, str(path), "exec"), module.__dict__)
    return module


def verified_runner_identity(path, bootstrapped_digest):
    """Only the launcher's verified executed bytes may authorize child code."""
    if (not isinstance(bootstrapped_digest, str)
            or re.fullmatch(r"[0-9a-f]{64}", bootstrapped_digest) is None):
        raise Blocked("The verified splash identity is missing. Use the Hybrid / Stephanos VR button.")
    if sha256(bounded_bytes(path, 256 * 1024)) != bootstrapped_digest:
        raise Blocked("The runner file changed after the launcher verified it; no game action is admitted.")
    return bootstrapped_digest


def verify_originals(helper):
    path = OUTPUTS / "Starfield-VR-HANDOFF.json"
    if helper.digest(path) != HANDOFF_SHA256:
        raise Blocked("The original handoff JSON changed.")
    handoff = helper.read_json(path)
    if handoff.get("workspace") != str(WORKSPACE) or handoff.get("activeSource") != str(SOURCE):
        raise Blocked("The handoff names a different workspace.")
    helper.verify_files(SOURCE, handoff["files"])
    archive = OUTPUTS / "Starfield-VR-reviewed-handoff.zip"
    if helper.digest(archive) != helper.ARCHIVE_HASH or archive.stat().st_size != 1399942:
        raise Blocked("The reviewed backup archive changed.")
    expected = {"state": handoff["state"], "captureExecuted": False, "liveGamePid": None,
                "review": handoff["review"], "artifacts": handoff["artifactHashes"],
                "handoff": str(path), "archive": handoff["archive"]}
    saved_checkpoint = helper.read_json(SOURCE / "native-eye-output-v1-checkpoint.json")
    # Python equality conflates JSON false/true with 0/1.  Match the frozen
    # starter's typed comparison, including nested review/artifact fields.
    if json.dumps(saved_checkpoint, sort_keys=True) != json.dumps(expected, sort_keys=True):
        raise Blocked("The saved native experiment checkpoint changed.")
    if helper.digest(GAME) != helper.GAME_HASH:
        raise Blocked("The installed game changed.")
    return handoff


class ReadPins:
    """Keep reviewed input files read-only while this controller is active."""
    def __init__(self):
        import ctypes
        from ctypes import wintypes
        self.ctypes, self.types = ctypes, wintypes
        self.kernel = ctypes.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        self.kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
                                           ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
        self.kernel.CreateFileW.restype = wintypes.HANDLE
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.kernel.CloseHandle.restype = wintypes.BOOL
        self.kernel.GetFinalPathNameByHandleW.argtypes = [wintypes.HANDLE, wintypes.LPWSTR,
                                                         wintypes.DWORD, wintypes.DWORD]
        self.kernel.GetFinalPathNameByHandleW.restype = wintypes.DWORD
        self.kernel.GetLongPathNameW.argtypes = [wintypes.LPCWSTR, wintypes.LPWSTR, wintypes.DWORD]
        self.kernel.GetLongPathNameW.restype = wintypes.DWORD
        self.handles = {}

    def add_namespaces(self, directories):
        """Retain each directory component without write/delete sharing.

        Opening the reparse point itself and comparing the handle's final name
        prevents a pathname check from silently pinning a substituted target.
        Child file creation remains possible; directory replacement does not.
        """
        C, W = self.ctypes, self.types

        class FileInformation(C.Structure):
            _fields_ = [("attributes", W.DWORD), ("creation", W.FILETIME),
                        ("access", W.FILETIME), ("write", W.FILETIME),
                        ("volume", W.DWORD), ("sizeHigh", W.DWORD), ("sizeLow", W.DWORD),
                        ("links", W.DWORD), ("indexHigh", W.DWORD), ("indexLow", W.DWORD)]

        self.kernel.GetFileInformationByHandle.argtypes = [W.HANDLE, C.POINTER(FileInformation)]
        self.kernel.GetFileInformationByHandle.restype = W.BOOL
        for directory in directories:
            directory = plain_path(directory)
            for path in tuple(reversed(directory.parents)) + (directory,):
                if str(path) in self.handles:
                    continue
                handle = self.kernel.CreateFileW(str(path), 0x80, 1, None, 3, 0x02200000, None)
                if handle == C.c_void_p(-1).value:
                    raise Blocked("Cannot retain the reviewed namespace: " + path.name)
                try:
                    info = FileInformation()
                    if (not self.kernel.GetFileInformationByHandle(handle, C.byref(info))
                            or not info.attributes & 0x10 or info.attributes & 0x400):
                        raise Blocked("A retained namespace is not a plain directory.")
                    name = C.create_unicode_buffer(32768)
                    size = self.kernel.GetFinalPathNameByHandleW(handle, name, len(name), 0)
                    # Windows temp roots can use an 8.3 spelling. Compare its
                    # long spelling only after the ancestor handles are held;
                    # accepting a short alias must not admit a reparse target.
                    long_name = C.create_unicode_buffer(32768)
                    long_size = self.kernel.GetLongPathNameW(str(path), long_name, len(long_name))
                    if not 0 < long_size < len(long_name):
                        raise Blocked("The retained namespace spelling could not be authenticated.")
                    expected = long_name.value.rstrip("\\").casefold()
                    observed = name.value
                    if observed.startswith("\\\\?\\"):
                        observed = observed[4:]
                    if not 0 < size < len(name) or observed.rstrip("\\").casefold() != expected:
                        raise Blocked("The retained namespace has a different final identity.")
                    plain_path(path)
                except BaseException:
                    self.kernel.CloseHandle(handle)
                    raise
                self.handles[str(path)] = handle

    def add(self, paths):
        for path in paths:
            path = plain_path(path)
            if str(path) in self.handles:
                continue
            handle = self.kernel.CreateFileW(str(path), 0x80000000, 1, None, 3, 0, None)
            if handle == self.ctypes.c_void_p(-1).value:
                raise Blocked("Cannot hold reviewed input read-only: " + path.name)
            self.handles[str(path)] = handle

    def close(self):
        for handle in self.handles.values():
            self.kernel.CloseHandle(handle)
        self.handles.clear()


class ProcessGuard:
    def __init__(self, process):
        if not process_valid(process):
            raise Blocked("Invalid owned process identity.")
        import ctypes
        from ctypes import wintypes
        self.C, self.W, self.process = ctypes, wintypes, process
        self.kernel = ctypes.WinDLL(r"C:\Windows\System32\kernel32.dll", use_last_error=True)
        self.kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        self.kernel.OpenProcess.restype = wintypes.HANDLE
        self.kernel.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD,
                                                         wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        self.kernel.QueryFullProcessImageNameW.restype = wintypes.BOOL
        self.kernel.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
        self.kernel.GetProcessTimes.restype = wintypes.BOOL
        self.kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        self.kernel.WaitForSingleObject.restype = wintypes.DWORD
        self.kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        self.kernel.CloseHandle.restype = wintypes.BOOL
        self.handle = self.kernel.OpenProcess(0x101000, False, process["pid"])
        if not self.handle:
            raise Blocked("The recorded game process cannot be inspected.")
        try:
            name, size = ctypes.create_unicode_buffer(32768), wintypes.DWORD(32768)
            if not self.kernel.QueryFullProcessImageNameW(self.handle, 0, name, ctypes.byref(size)):
                raise Blocked("The game executable path could not be verified.")
            times = [wintypes.FILETIME() for _ in range(4)]
            if not self.kernel.GetProcessTimes(self.handle, *(ctypes.byref(item) for item in times)):
                raise Blocked("The game creation identity could not be verified.")
            self.filetime = str(times[0].dwLowDateTime | times[0].dwHighDateTime << 32)
            if name.value.casefold() != str(GAME).casefold() or self.filetime != process["createdFileTime"]:
                raise Blocked("The game PID has a different executable or creation identity.")
            if not self.alive():
                raise Blocked("The recorded game process has already exited.")
        except BaseException:
            self.close()
            raise

    def alive(self):
        status = self.kernel.WaitForSingleObject(self.handle, 0)
        if status not in (0, 258):
            raise Blocked("Game process liveness could not be observed.")
        return status == 258

    def close(self):
        if self.handle:
            self.kernel.CloseHandle(self.handle)
            self.handle = None


class WindowsActions:
    capture_prefix = "native-eye-output"
    loader_sha256 = LOADER_SHA256

    @property
    def capture_source(self):
        return getattr(self, "_capture_source", SOURCE)

    @capture_source.setter
    def capture_source(self, directory):
        self._capture_source = Path(directory)

    def __init__(self, journal, package_directory=None):
        if os.name != "nt":
            raise Blocked("Live actions require the Windows Battle Bridge.")
        if not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode):
            raise Blocked("Use the Hybrid / Stephanos VR button (isolated Python is required).")
        self.journal = journal
        self.capture_source = SOURCE
        self.capture_prefix = "native-eye-output"
        self.package = plain_path(package_directory or Path(__file__).parent)
        self.runner_path = self.package / Path(__file__).name
        self.runner_hash = verified_runner_identity(self.runner_path, globals().get("__VERIFIED_RUNNER_SHA256__"))
        self.pins = ReadPins()
        try:
            self.pins.add([self.runner_path, self.package / HELPER_NAME, self.package / ANALYZER_NAME,
                           self.package / CUSTODY_NAME])
            verified_runner_identity(self.runner_path, self.runner_hash)
            self.helper_module = pinned_module(self.package / HELPER_NAME, HELPER_SHA256, "_starfield_frozen_starter")
            self.analyzer = pinned_module(self.package / ANALYZER_NAME, ANALYZER_SHA256, "_starfield_frozen_analyzer")
            self.custody = pinned_module(self.package / CUSTODY_NAME, CUSTODY_SHA256, "_starfield_owner_custody")
        except BaseException:
            self.pins.close()
            raise
        self.children = {}
        self.guards = []

    def verify_artifacts(self):
        for name, expected in ((HELPER_NAME, HELPER_SHA256), (ANALYZER_NAME, ANALYZER_SHA256)):
            if sha256(bounded_bytes(self.package / name, 256 * 1024)) != expected:
                raise Blocked("Frozen package member changed: " + name)
        if sha256(bounded_bytes(self.runner_path, 256 * 1024)) != self.runner_hash:
            raise Blocked("The active GUI runner changed.")
        if self.journal.state is not None:
            saved = self.journal.state.get("runnerSha256")
            if saved is not None and saved != self.runner_hash:
                legacy_cleanup = (saved in REVIEWED_LEGACY_RUNNER_HASHES
                    and self.journal.state.get("sessionProfile") is None
                    and self.journal.state.get("reviewedDllSha256") == DLL_SHA256)
                recovery = self.journal.state.get("recoveryOwner")
                paired_prelaunch_cleanup = (saved in REVIEWED_PAIRED_RUNNER_HASHES
                    and isinstance(recovery, dict) and recovery.get("scope") == "cleanup-only"
                    and recovery.get("runnerSha256") == self.runner_hash
                    and recovery.get("runId") == self.journal.state.get("runId")
                    and type(recovery.get("pid")) is int and recovery["pid"] == os.getpid()
                    and self.journal.state.get("sessionProfile") == "paired-source-v1")
                if paired_prelaunch_cleanup:
                    # Historical paired source never inherits capture authority.
                    # Require exact never-launched evidence before status/finish.
                    self.prelaunch_ownership()
                if not legacy_cleanup and not paired_prelaunch_cleanup:
                    raise Blocked("This session belongs to a different GUI runner build.")
                # Monitor.prepare cannot reconfirm an existing journal. Its
                # original runner/consent fields stay immutable; the internal
                # stock/load gate still requires the exact current runner.
            if saved is None:
                self.journal.state["runnerSha256"] = self.runner_hash
                self.journal.save()
        handoff_path = OUTPUTS / "Starfield-VR-HANDOFF.json"
        self.pins.add([handoff_path, OUTPUTS / "Starfield-VR-reviewed-handoff.zip",
                       SOURCE / "native-eye-output-v1-checkpoint.json", GAME])
        if self.helper_module.digest(handoff_path) != HANDOFF_SHA256:
            raise Blocked("The original handoff JSON changed.")
        handoff = self.helper_module.read_json(handoff_path)
        # Validate relative names before opening the corresponding read pins.
        self.helper_module.verify_files(SOURCE, handoff["files"])
        self.pins.add([SOURCE / name for name in handoff["files"]])
        verify_originals(self.helper_module)

    def assert_no_capture(self):
        for item in plain_path(SOURCE).iterdir():
            name = item.name.lower()
            if name.startswith("native-eye-output-") and name.endswith(".jsonl"):
                raise Blocked("A native-eye-output capture already exists; it will not be overwritten or repeated.")

    def assert_stock_absent(self, process):
        if plain_path(SOURCE / ("stock-dxgi-%d.json" % process["pid"])).exists():
            raise Blocked("This process already has a stock-DXGI receipt; it is preserved.")

    def _refresh_children(self):
        state = self.journal.state
        changed = False
        for entry in state["childCalls"]:
            child = self.children.get(entry["id"])
            if child is not None and entry["state"] in ("RUNNING", "UNRESOLVED") and child.poll() is not None:
                entry.update(state="RETURNED", returnCode=child.returncode, completedUtc=utc())
                changed = True
        pending = [entry for entry in state["childCalls"] if entry["state"] in ("RUNNING", "UNRESOLVED")]
        active = pending[0].copy() if pending else None
        if active != state.get("activeChild"):
            state["activeChild"] = active
            changed = True
        if changed:
            self.journal.save()
        return pending

    def _run(self, role, argv, seconds, *, prelaunch_cleanup=False):
        if self.journal.reconciliation_custody is not None or prelaunch_reconciliation_held():
            raise Blocked("Prelaunch reconciliation must finish before any helper dispatch.")
        pending = self._refresh_children()
        if pending and (any(entry["role"] != "load" for entry in pending) or role not in ("status", "finish")):
            raise UncertainChild("An earlier helper is unresolved; its invocation will not be repeated.")
        call_id = uuid.uuid4().hex
        invocation = {}
        if prelaunch_cleanup:
            if role not in {"status", "finish"}:
                raise Blocked("Only cleanup helpers can use the prelaunch invocation binding.")
            terminal = self.journal.state.get("cleanupComplete") is True
            if terminal and role != "status":
                raise Blocked("A completed prelaunch cleanup cannot dispatch another finish.")
            self.prelaunch_ownership(retired=terminal)
            parent = native_process_birth()
            if parent["pid"] != os.getpid():
                raise Blocked("The cleanup dispatch parent differs.")
            argv = list(argv) + ["--paired-cleanup-call", call_id]
            invocation = {"invocationSchema": "stephanos.starfield-prelaunch-cleanup-call.v1",
                "parentPid": parent["pid"], "parentCreatedFileTime": parent["createdFileTime"],
                "argvSha256": sha256(json_bytes(argv)),
                "sourceSha256": sha256(bounded_bytes(self.runner_path, 256 * 1024))}
        stdout_path = self.journal.directory / (role + "-" + call_id + ".stdout.txt")
        stderr_path = self.journal.directory / (role + "-" + call_id + ".stderr.txt")
        # O_EXCL output files retain exactly this invocation's stdout/stderr.
        entry = {"id": call_id, "role": role, "state": "INTENT", "createdUtc": utc(),
                 "stdout": stdout_path.name, "stderr": stderr_path.name, **invocation}
        self.journal.state["childCalls"].append(entry)
        self.journal.save()
        try:
            with plain_path(stdout_path).open("xb") as out, plain_path(stderr_path).open("xb") as err:
                child = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=out, stderr=err,
                                         cwd=str(SOURCE), creationflags=subprocess.CREATE_NO_WINDOW,
                                         close_fds=True, shell=False)
        except Exception as error:
            entry.update(state="NOT_STARTED", error=str(error))
            self.journal.save()
            raise
        self.children[call_id] = child
        if prelaunch_cleanup:
            try:
                observed = native_process_birth(int(child._handle))
                if observed["pid"] != child.pid:
                    raise Blocked("The retained cleanup child handle names another process.")
                entry["createdFileTime"] = observed["createdFileTime"]
            except BaseException:
                entry.update(state="UNRESOLVED", pid=child.pid)
                self.journal.state["activeChild"] = entry.copy()
                self.journal.save()
                raise
        entry.update(state="RUNNING", pid=child.pid)
        self.journal.state["activeChild"] = (pending[0].copy() if pending else entry.copy())
        self.journal.save()
        deadline = time.monotonic() + max(0.0, seconds)
        while child.poll() is None and time.monotonic() < deadline:
            if stdout_path.stat().st_size > MAX_CHILD_BYTES or stderr_path.stat().st_size > MAX_CHILD_BYTES:
                break
            time.sleep(0.1)
        if child.poll() is None:
            entry.update(state="UNRESOLVED", timedOutUtc=utc())
            self.journal.state["activeChild"] = (pending[0].copy() if pending else entry.copy())
            self.journal.save()
            # Never terminate the game or an uncertain helper to manufacture an
            # exit receipt. Its durable identity and lock remain for inspection.
            raise UncertainChild(role + " did not return within its bound; its exact invocation is retained.")
        self._refresh_children()
        raw_out = bounded_bytes(stdout_path, MAX_CHILD_BYTES)
        raw_err = bounded_bytes(stderr_path, MAX_CHILD_BYTES)
        entry.update(stdoutSha256=sha256(raw_out), stderrSha256=sha256(raw_err))
        self.journal.save()
        try:
            data = strict_json(raw_out) if raw_out.strip() else None
        except (ValueError, UnicodeDecodeError) as error:
            raise Blocked(role + " returned an invalid receipt; no action is automatically retried.") from error
        if child.returncode != 0 and not (role in ("start", "finish") and isinstance(data, dict) and "stage" in data):
            detail = raw_err.decode("utf-8-sig", errors="replace").strip()[-1800:]
            raise Blocked(role + " did not complete successfully. " + detail)
        if not isinstance(data, dict):
            raise Blocked(role + " returned no object receipt.")
        return data

    def helper(self, action):
        if action not in ("start", "status", "finish"):
            raise Blocked("Unregistered starter action.")
        if sha256(bounded_bytes(self.package / HELPER_NAME, 256 * 1024)) != HELPER_SHA256:
            raise Blocked("Frozen starter changed.")
        timeout = {"start": 240, "status": 50, "finish": 100}[action]
        return self._run(action, [sys.executable, "-I", "-S", "-B", str(self.package / HELPER_NAME), action], timeout)

    def prelaunch_ownership(self, retired=False):
        """Read current exact evidence; never launch a helper or reclaim a lock."""
        state = self.journal.state
        core = sys.modules[__name__]
        try:
            binding = self.custody.read_prelaunch_ownership(core, self.helper_module, state,
                self.journal.directory, retired=retired)
            if retired and (self.helper_module.digest(self.helper_module.PROXY) != self.helper_module.PROXY_HASH
                            or plain_path(self.helper_module.HELD).exists()):
                raise Blocked("The prelaunch proxy restoration changed.")
            return binding
        except self.custody.CustodyError as error:
            raise Blocked(str(error)) from error

    def bind_prelaunch_starter(self):
        binding = self.prelaunch_ownership()
        self.journal.state.update(starterSessionId=binding["sessionId"],
            starterOwnership=binding, ownershipSource="authenticated_prelaunch_start_receipt")
        self.journal.save()

    def original_check(self, operation, process):
        if operation not in ("modules", "stock", "scene") or not process_valid(process):
            raise Blocked("Unregistered preflight check.")
        return self._run(operation, [sys.executable, "-I", "-S", "-B", str(self.runner_path),
                                    "--internal", operation, "--pid", str(process["pid"]),
                                    "--filetime", process["createdFileTime"]], 45)

    def load_once(self, process, attempt, deadline):
        return self._run("load", [sys.executable, "-I", "-S", "-B", str(self.runner_path),
                                 "--internal", "load", "--pid", str(process["pid"]),
                                 "--filetime", process["createdFileTime"], "--attempt", attempt],
                         max(0.0, deadline - time.monotonic()))

    def open_guard(self, process):
        guard = ProcessGuard(process)
        self.guards.append(guard)
        return guard

    @staticmethod
    def guard_alive(guard):
        return guard.alive()

    @staticmethod
    def focus_game(process, guard):
        import ctypes
        from ctypes import wintypes
        if not guard.alive():
            return False
        user = ctypes.WinDLL(r"C:\Windows\System32\user32.dll", use_last_error=True)
        callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        user.EnumWindows.argtypes = [callback_type, wintypes.LPARAM]
        user.EnumWindows.restype = wintypes.BOOL
        user.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        user.GetWindowThreadProcessId.restype = wintypes.DWORD
        user.IsWindowVisible.argtypes = [wintypes.HWND]
        user.IsWindowVisible.restype = wintypes.BOOL
        user.SetForegroundWindow.argtypes = [wintypes.HWND]
        user.SetForegroundWindow.restype = wintypes.BOOL
        user.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]
        user.ShowWindowAsync.restype = wintypes.BOOL
        user.GetForegroundWindow.argtypes = []
        user.GetForegroundWindow.restype = wintypes.HWND
        found = []
        @callback_type
        def collect(window, _argument):
            pid = wintypes.DWORD()
            user.GetWindowThreadProcessId(window, ctypes.byref(pid))
            if pid.value == process["pid"] and user.IsWindowVisible(window):
                found.append(window)
            return True
        if not user.EnumWindows(collect, 0) or len(found) != 1 or not guard.alive():
            return False
        user.ShowWindowAsync(found[0], 9)
        user.SetForegroundWindow(found[0])
        for _ in range(20):
            if user.GetForegroundWindow() == found[0] and guard.alive():
                return True
            time.sleep(0.1)
        return False

    def capture_terminal_seen(self, process):
        path = plain_path(self.capture_source / (self.capture_prefix + "-%d.jsonl" % process["pid"]))
        if not path.exists():
            return False
        try:
            raw = bounded_bytes(path, MAX_CAPTURE_BYTES)
            if not raw.endswith(b"\n"):
                return False
            lines = [line for line in raw.splitlines() if line.strip()]
            last = strict_json(lines[-1]) if lines else None
            return isinstance(last, dict) and "originalBytesAndProtectionRestored" in last
        except (ValueError, UnicodeDecodeError, OSError, Blocked):
            return False

    def analysis_arguments(self, state, process):
        return dict(loader_receipt=state.get("loaderReceipt"), expected_pid=process["pid"],
                    expected_process_created_filetime=process["createdFileTime"],
                    observed_process_created_filetime=state.get("observedProcessCreatedFileTime"),
                    timed_out=state.get("timedOut", False))

    def analyze_capture(self, path, state, process):
        return self.analyzer.analyze_file(path, **self.analysis_arguments(state, process))

    def analyze_missing(self, state, process):
        return self.analyzer.analyze_records([], **self.analysis_arguments(state, process),
            parse_errors=[state.get("captureReadError", "Native capture file is absent.")])

    def collect_results(self, state):
        self._refresh_children()
        result_id = uuid.uuid4().hex[:12]
        directory = plain_path(self.journal.directory / ("result-" + result_id))
        directory.mkdir()
        copied = []
        evidence_issues = []
        process = state.get("process")
        analysis = None
        state.pop("captureReadError", None)
        if process_valid(process):
            source = plain_path(self.capture_source / (self.capture_prefix + "-%d.jsonl" % process["pid"]))
            if source.exists():
                try:
                    raw = bounded_bytes(source, MAX_CAPTURE_BYTES)
                    destination = directory / source.name
                    write_new(destination, raw)
                    copied.append(destination)
                    state["captureSnapshot"] = {"name": source.name, "bytes": len(raw), "sha256": sha256(raw),
                                                "copiedUtc": utc(), "cleanupComplete": state.get("cleanupComplete") is True,
                                                "processExitObserved": state.get("cleanupReceipt", {}).get("gameExitObserved") is True}
                    analysis = self.analyze_capture(destination, state, process)
                except Exception as error:
                    state["captureReadError"] = str(error)
            if analysis is None and state.get("captureAttempted"):
                analysis = self.analyze_missing(state, process)
        state["analysis"] = analysis
        accepted = bool(analysis and analysis.get("monitorCaptureAccepted") is True)
        cleaned = state.get("cleanupComplete") is True
        normal = state.get("cleanupReceipt", {}).get("normalExitProven") is True
        pending = bool(state.get("activeChild"))
        state["resultZip"] = str(self.journal.directory / ("Starfield-VR-monitor-result-" + result_id + ".zip"))
        state["playableVRProven"] = False
        for entry in state["childCalls"]:
            for key in ("stdout", "stderr"):
                name = entry.get(key, "")
                if not re.fullmatch(r"(?:start|status|finish|modules|scene|stock|load)-[0-9a-f]{32}\.(?:stdout|stderr)\.txt", name):
                    evidence_issues.append("Unrecognized scoped child receipt name for " + str(entry.get("id")) + ": " + key)
                    continue
                try:
                    content = bounded_bytes(self.journal.directory / name, MAX_CHILD_BYTES)
                    expected_digest = entry.get(key + "Sha256")
                    if not isinstance(expected_digest, str):
                        evidence_issues.append(name + ": the child did not return a finalized receipt hash; this is a snapshot.")
                    elif sha256(content) != expected_digest:
                        evidence_issues.append(name + ": contents differ from the recorded child-return hash.")
                    destination = directory / name
                    write_new(destination, content)
                    copied.append(destination)
                except (OSError, Blocked) as error:
                    evidence_issues.append(name + ": omitted because " + str(error))
        for name, required in (("stock-child-consumed.json", bool(state.get("stockDxgi"))),
                               ("loader-child-consumed.json", state.get("probeLoadedProven") is True)):
            source = plain_path(self.journal.directory / name)
            if not source.exists():
                if required:
                    evidence_issues.append(name + ": required invocation-consumption receipt is absent.")
                continue
            try:
                raw = bounded_bytes(source, 8192)
                receipt = strict_json(raw)
                if (not isinstance(receipt, dict) or receipt.get("runId") != state["runId"]
                        or not process_valid(process) or type(receipt.get("pid")) is not int
                        or receipt.get("pid") != process["pid"] or receipt.get("createdFileTime") != process["createdFileTime"]):
                    raise Blocked("Invocation receipt is not bound to this session/process.")
                if name.startswith("loader") and (receipt.get("attemptToken") != state.get("captureAttemptToken")
                        or receipt.get("starterSessionId") != state.get("starterSessionId")
                        or receipt.get("reviewedDllSha256") != self.journal.dll_sha256
                        or receipt.get("loaderSha256") != self.loader_sha256):
                    raise Blocked("Loader invocation receipt differs from the reserved attempt.")
                destination = directory / name
                write_new(destination, raw)
                copied.append(destination)
            except (ValueError, OSError, Blocked) as error:
                evidence_issues.append(name + ": omitted because " + str(error))
        state["bundleEvidenceIssues"] = evidence_issues
        state["bundleEvidenceIntegrityVerified"] = not evidence_issues
        if accepted and cleaned and normal and not pending and not state.get("cancelledByOperator") and not evidence_issues:
            outcome = "REVIEWED_MONITOR_TEST_PASSED"
        elif accepted and evidence_issues:
            outcome = "CAPTURE_PASSED_RESULT_RECEIPTS_INCOMPLETE"
        elif accepted:
            outcome = "CAPTURE_PASSED_CLEANUP_OR_EXIT_PROVENANCE_INCOMPLETE"
        elif state.get("captureAttempted"):
            outcome = "MONITOR_EVIDENCE_REJECTED_OR_INCOMPLETE"
        elif state.get("finishReason", "").startswith("CANCELLED"):
            outcome = "CANCELLED_BEFORE_PROBE"
        else:
            outcome = "BLOCKED_BEFORE_PROBE"
        state["outcome"] = outcome
        if analysis is not None:
            analysis_path = directory / "capture-analysis.json"
            write_new(analysis_path, json_bytes(analysis))
            copied.append(analysis_path)
        summary = directory / "monitor-result.json"
        write_new(summary, json_bytes(state))
        copied.append(summary)
        text_path = directory / "READ-RESULT.txt"
        lines = ["STEPHANOS STARFIELD VR — MONITOR TEST RESULT", "", "Outcome: " + outcome,
                 "Native capture accepted: " + str(accepted), "Proxy restoration verified: " + str(cleaned),
                 "Normal game exit proven: " + str(normal), "Unresolved helper remains: " + str(pending),
                 "Result receipt integrity verified: " + str(not evidence_issues),
                 "", "This is a bounded monitor experiment. It does not prove playable headset VR.",
                 "View the result in the Starfield VR splash. Detailed evidence remains in this result folder.",
                 "Do not rerun the capture. The same window may only check normal cleanup."]
        for key in ("error", "loaderError", "cleanupError", "captureReadError"):
            if state.get(key):
                lines.extend(["", key + ": " + str(state[key])])
        if analysis:
            lines.extend(["", "Analyzer outcome: " + analysis["outcome"]])
            lines.extend("- " + reason for reason in analysis["reasons"])
        if evidence_issues:
            lines.extend(["", "Receipt omissions or integrity issues:"])
            lines.extend("- " + issue for issue in evidence_issues)
        write_new(text_path, ("\n".join(lines) + "\n").encode("utf-8"))
        copied.append(text_path)
        manifest = directory / "CONTENTS-SHA256.json"
        write_new(manifest, json_bytes({path.name: {"bytes": path.stat().st_size,
                                                  "sha256": sha256(bounded_bytes(path, MAX_CAPTURE_BYTES))}
                                       for path in copied}))
        copied.append(manifest)
        archive_path = plain_path(state["resultZip"])
        with zipfile.ZipFile(archive_path, "x", compression=zipfile.ZIP_DEFLATED) as archive:
            for path in copied:
                archive.write(path, path.name)

    monotonic = staticmethod(time.monotonic)
    sleep = staticmethod(time.sleep)

    def retirement_observation(self):
        """Observe retained handles only; never dispatch cleanup or another load.

        A returned loader does not retire its remote thread. The exact game
        must also retire before any package member or namespace pin is released.
        Child completion may be journaled, so this is runtime-action-free, not
        a claim that no evidence file was written.
        """
        def result(retired, reason):
            return {"retired": retired, "reason": reason, "noRuntimeActionPerformed": True}

        try:
            if self.journal.write_uncertain is not False:
                return result(False, "JOURNAL_WRITE_UNCERTAIN")
            state = self.journal.state
            if state is None:
                return result(not self.children and not self.guards, "NO_SESSION_OR_RUNTIME_HANDLES")
            if (not isinstance(state, dict) or "activeChild" not in state
                    or not isinstance(state.get("childCalls"), list)):
                return result(False, "CHILD_CUSTODY_UNKNOWN")
            calls = state["childCalls"]
            ids = set()
            for entry in calls:
                if (not isinstance(entry, dict) or not isinstance(entry.get("id"), str)
                        or entry["id"] in ids or entry.get("role") not in {"start", "status", "finish", "modules", "scene", "stock", "load"}
                        or entry.get("state") not in {"INTENT", "RUNNING", "UNRESOLVED", "RETURNED", "NOT_STARTED"}):
                    return result(False, "CHILD_CUSTODY_UNKNOWN")
                ids.add(entry["id"])
            active = state["activeChild"]
            if active is not None and (not isinstance(active, dict) or not active
                    or active not in calls or active.get("state") not in {"RUNNING", "UNRESOLVED"}):
                return result(False, "ACTIVE_CHILD_IDENTITY_UNKNOWN")
            if not set(self.children).issubset(ids):
                return result(False, "CHILD_HANDLE_WITHOUT_RECORD")
            self._refresh_children()
            for entry in calls:
                if (entry["state"] not in {"RETURNED", "NOT_STARTED"}
                        or (entry["state"] == "RETURNED" and type(entry.get("returnCode")) is not int)):
                    return result(False, "CHILD_RETIREMENT_UNPROVEN")
            # Check the retained Popen objects even if a record claims RETURNED.
            if any(child.poll() is None for child in self.children.values()):
                return result(False, "CHILD_STILL_RUNNING")
            process = state.get("process")
            if process is not None and not process_valid(process):
                return result(False, "GAME_IDENTITY_UNKNOWN")
            matching_guard = False
            for guard in self.guards:
                if not process_valid(guard.process):
                    return result(False, "GAME_HANDLE_IDENTITY_UNKNOWN")
                if guard.alive() is not False:
                    return result(False, "GAME_STILL_RUNNING")
                matching_guard |= same_process(guard.process, process)
            if process is not None:
                if matching_guard:
                    return result(True, "RETAINED_CHILD_AND_GAME_HANDLES_RETIRED")
                # Cleanup-only reopen has no old live handle. Admit only the
                # exact bound terminal receipt, never a loose cleanup flag.
                cleanup = state.get("cleanupReceipt")
                if (isinstance(cleanup, dict) and cleanup.get("gameExitObserved") is True
                        and cleanup.get("proxyRestored") is True
                        and cleanup.get("stage") == "GAME_EXIT_OBSERVED_PROXY_RESTORED"
                        and isinstance(state.get("starterSessionId"), str)
                        and cleanup.get("sessionId") == state["starterSessionId"]
                        and same_process(cleanup.get("process"), process)
                        and cleanup.get("handoffSha256") == HANDOFF_SHA256
                        and cleanup.get("reviewedDllSha256") == self.journal.dll_sha256):
                    return result(True, "BOUND_CLEANUP_RECEIPT_PROVES_RETIREMENT")
                return result(False, "EXACT_GAME_RETIREMENT_UNPROVEN")
            # A returned launcher without a captured game identity can still
            # leave a delayed Steam launch. Absence is not retirement proof.
            if state.get("starterSessionId") is not None and state.get("cleanupComplete") is True:
                try:
                    binding = self.prelaunch_ownership(retired=True)
                    if binding != state.get("starterOwnership"):
                        return result(False, "PRELAUNCH_OWNER_BINDING_CHANGED")
                    return result(True, "AUTHENTICATED_NEVER_LAUNCHED_STARTER_RETIRED")
                except Exception:
                    return result(False, "PRELAUNCH_RETIREMENT_UNPROVEN")
            if (state.get("starterSessionId") is not None or state.get("captureAttempted") is not False
                    or any(entry["role"] in {"start", "load"} and entry["state"] != "NOT_STARTED" for entry in calls)):
                return result(False, "UNBOUND_LAUNCH_OR_CAPTURE_UNRESOLVED")
            return result(True, "NO_RUNTIME_DISPATCH_TO_RETIRE")
        except Exception:
            return result(False, "RETIREMENT_OBSERVATION_FAILED")

    def close(self):
        observation = self.retirement_observation()
        if observation["retired"] is not True:
            raise Blocked("Package custody retained: " + observation["reason"])
        for guard in self.guards:
            guard.close()
        self.pins.close()


def validate_internal_admission(state, lock, action, pid, filetime, attempt=None, parent_pid=None, *, dll_sha256=DLL_SHA256):
    """Fixed child entry cannot bypass the current GUI's durable admission."""
    if action not in ("stock", "load"):
        raise Blocked("This admission is only for the two receipt/mutation child actions.")
    if (not isinstance(state, dict) or state.get("schema") != SCHEMA
            or state.get("workspace") != str(WORKSPACE)
            or state.get("handoffSha256") != HANDOFF_SHA256
            or state.get("reviewedDllSha256") != dll_sha256
            or not re.fullmatch(r"[0-9a-f]{32}", str(state.get("runId", "")))
            or not re.fullmatch(r"[0-9a-f]{32}", str(state.get("starterSessionId", "")))
            or not process_valid(state.get("process"))
            or type(pid) is not int or pid != state["process"]["pid"]
            or not isinstance(filetime, str) or filetime != state["process"]["createdFileTime"]
            or state.get("saveLoadedConfirmed") is not True):
        raise Blocked("Child invocation lacks the exact confirmed GUI session identity.")
    confirmation = state.get("saveConfirmation")
    if (not isinstance(confirmation, dict) or confirmation.get("source") != "current_window_button"
            or confirmation.get("runId") != state["runId"]
            or confirmation.get("starterSessionId") != state["starterSessionId"]
            or type(confirmation.get("pid")) is not int or confirmation["pid"] != pid
            or confirmation.get("createdFileTime") != filetime
            or not isinstance(confirmation.get("utc"), str)):
        raise Blocked("The current GUI save-loaded confirmation is absent or belongs to another process.")
    if (not isinstance(lock, dict) or not re.fullmatch(r"[0-9a-f]{32}", str(lock.get("owner", "")))
            or lock.get("owner") != state.get("operatorLockOwner")
            or type(lock.get("pid")) is not int or lock["pid"] != state.get("windowProcessId")
            or type(parent_pid) is not int or parent_pid != lock["pid"]):
        raise Blocked("This child was not invoked by the owning GUI process.")
    expected_stage = "CAPTURE_ATTEMPT_RESERVED" if action == "load" else "FRESH_SAVE_BUTTON_CONFIRMED"
    if state.get("stage") != expected_stage or state.get("captureAttempted") is not (action == "load"):
        raise Blocked("The one-attempt capture admission is not in its required stage.")
    if action == "load":
        if (not isinstance(attempt, str) or re.fullmatch(r"[0-9a-f]{32}", attempt) is None
                or attempt != state.get("captureAttemptToken") or state.get("captureAbsentBeforeLoad") is not True
                or state.get("observedProcessCreatedFileTime") != filetime
                or not readiness_valid(state.get("sceneReadiness"), pid)):
            raise Blocked("The capture nonce, absence proof or scene readiness is not bound to this invocation.")
        if (state.get("moduleReadiness", {}).get("independentModulesPassed") is not True
                or state.get("moduleReadiness", {}).get("createdFileTime") != filetime
                or state.get("stockDxgi", {}).get("proxyMapped") is not False
                or state.get("stockDxgi", {}).get("pid") != pid):
            raise Blocked("The capture lacks its process-bound module/DXGI receipts.")
    return state["process"]


def _internal_outer(action, pid, filetime, attempt):
    state = strict_json(bounded_bytes(RUN_DIRECTORY / "session.json", 1024 * 1024))
    lock = strict_json(bounded_bytes(RUN_DIRECTORY / "operator.lock", 8192))
    process = validate_internal_admission(state, lock, action, pid, filetime, attempt, os.getppid())
    own_hash = sha256(bounded_bytes(Path(__file__), 256 * 1024))
    if state.get("runnerSha256") != own_hash:
        raise Blocked("The child runner is not the exact owner-recorded build.")
    return state, process


def _fixed_module_observation(process, api, old_api):
    C, W = api["C"], api["W"]
    handle = api["check"](api["open_process"](0x410, False, process["pid"]))
    try:
        times = [W.FILETIME() for _ in range(4)]
        api["check"](api["process_times"](handle, *(C.byref(item) for item in times)))
        filetime = str(times[0].dwLowDateTime | times[0].dwHighDateTime << 32)
        name, size = C.create_unicode_buffer(32768), W.DWORD(32768)
        api["check"](api["query_image"](handle, 0, name, C.byref(size)))
        if filetime != process["createdFileTime"] or name.value.casefold() != str(GAME).casefold():
            raise Blocked("The read-only module check observed a different game identity.")
        mapped = api["modules"](handle)
        api["verify_independent_audit_modules"](mapped)
        old_probe_names = {value[0].casefold() for value in old_api["PROBES"].values()}
        if any(path.name.casefold() in old_probe_names for path in mapped):
            raise Blocked("An earlier reviewed probe is already resident; a fresh unprobed game is required.")
        return {"pid": process["pid"], "createdFileTime": filetime,
                "independentModulesPassed": True, "oldProbeAbsent": True,
                "systemDxgi": r"C:\Windows\System32\dxgi.dll", "observedUtc": utc()}
    finally:
        api["close"](handle)


def internal_main(args):
    if os.name != "nt" or not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode) or sys.flags.optimize:
        raise Blocked("A non-optimized isolated Windows Python process is required.")
    process = {"pid": args.pid, "path": str(GAME), "createdFileTime": args.filetime}
    if not process_valid(process):
        raise Blocked("The fixed child process identity is invalid.")
    package = plain_path(Path(__file__).parent)
    pins = ReadPins()
    guard = None
    try:
        pins.add([Path(__file__), package / HELPER_NAME, OUTPUTS / "Starfield-VR-HANDOFF.json",
                  OUTPUTS / "Starfield-VR-reviewed-handoff.zip", SOURCE / "native-eye-output-v1-checkpoint.json", GAME])
        helper = pinned_module(package / HELPER_NAME, HELPER_SHA256, "_starfield_child_starter")
        handoff = helper.read_json(OUTPUTS / "Starfield-VR-HANDOFF.json")
        if helper.digest(OUTPUTS / "Starfield-VR-HANDOFF.json") != HANDOFF_SHA256:
            raise Blocked("The original handoff changed.")
        helper.verify_files(SOURCE, handoff["files"])
        pins.add([SOURCE / name for name in handoff["files"]])
        verify_originals(helper)
        guard = ProcessGuard(process)
        pinned_module(SOURCE / "mapped_probe_identity.py", MAPPED_IDENTITY_SHA256, "mapped_probe_identity")
        if args.internal == "modules":
            api = runpy.run_path(str(SOURCE / "load-native-eye-output.py"))
            old_api = runpy.run_path(str(SOURCE / "load-native-trace.py"))
            print(json.dumps(_fixed_module_observation(process, api, old_api)))
            return 0
        if args.internal == "scene":
            script = SOURCE / "check-loaded-scene.py"
            sys.argv = [str(script), str(process["pid"])]
            runpy.run_path(str(script), run_name="__main__")
            return 0
        state, process = _internal_outer(args.internal, args.pid, args.filetime, args.attempt)
        original_host, original_store = helper.WindowsHost(), helper.Store(SOURCE)
        status = {"session": helper.summary(original_store.load(), original_store),
                  "operationLockPresent": plain_path(original_store.lock).exists(),
                  "games": original_host.games(), "proxyState": original_host.proxy_state()}
        session = waiting_session(status)
        if session["sessionId"] != state["starterSessionId"] or not same_process(session["process"], process):
            raise Blocked("The original starter no longer owns this exact waiting game.")
        if args.internal == "stock":
            destination = plain_path(SOURCE / ("stock-dxgi-%d.json" % process["pid"]))
            if destination.exists():
                raise Blocked("An existing stock-DXGI receipt cannot be overwritten.")
            _internal_outer("stock", args.pid, args.filetime, None)
            write_new(RUN_DIRECTORY / "stock-child-consumed.json", json_bytes({"runId": state["runId"],
                      "pid": process["pid"], "createdFileTime": process["createdFileTime"], "utc": utc()}))
            if destination.exists() or not guard.alive():
                raise Blocked("Stock-DXGI receipt/process changed during admission.")
            script = SOURCE / "check-stock-dxgi.py"
            sys.argv = [str(script), str(process["pid"])]
            runpy.run_path(str(script), run_name="__main__")
            return 0
        if args.internal != "load":
            raise Blocked("Unregistered internal operation.")
        for item in plain_path(SOURCE).iterdir():
            if item.name.lower().startswith("native-eye-output-") and item.name.lower().endswith(".jsonl"):
                raise Blocked("A native capture already exists; the loader is not admitted.")
        if helper.digest(SOURCE / "load-native-eye-output.py") != LOADER_SHA256 or helper.digest(SOURCE / "native-eye-output.dll") != DLL_SHA256:
            raise Blocked("Reviewed loader/DLL identity differs.")
        _internal_outer("load", args.pid, args.filetime, args.attempt)
        # This exclusive marker consumes this native invocation before any of
        # the reviewed loader's remote-process mutation can occur.
        write_new(RUN_DIRECTORY / "loader-child-consumed.json", json_bytes({
            "runId": state["runId"], "starterSessionId": state["starterSessionId"],
            "attemptToken": args.attempt, "pid": process["pid"], "createdFileTime": process["createdFileTime"],
            "reviewedDllSha256": DLL_SHA256, "loaderSha256": LOADER_SHA256, "utc": utc()}))
        _internal_outer("load", args.pid, args.filetime, args.attempt)
        if not guard.alive() or plain_path(SOURCE / ("native-eye-output-%d.jsonl" % process["pid"])).exists():
            raise Blocked("Capture path/process changed immediately before the reviewed loader.")
        script = SOURCE / "load-native-eye-output.py"
        sys.argv = [str(script), "--pid", str(process["pid"]), "--expected-process-created-filetime",
                    process["createdFileTime"], "--expected-dll-sha256", DLL_SHA256, "--probe", "native-eye-output"]
        runpy.run_path(str(script), run_name="__main__")
        return 0
    finally:
        if guard is not None:
            guard.close()
        pins.close()


def native_error(message):
    """A missing GUI/dependency must be visible before any game mutation."""
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes
        user = ctypes.WinDLL(r"C:\Windows\System32\user32.dll", use_last_error=True)
        user.MessageBoxW.argtypes = [wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.UINT]
        user.MessageBoxW.restype = ctypes.c_int
        user.MessageBoxW(None, str(message), "Stephanos Starfield monitor test", 0x10)
    else:
        print(str(message), file=sys.stderr)


def reviewed_runner_hashes():
    return REVIEWED_LEGACY_RUNNER_HASHES | REVIEWED_PAIRED_RUNNER_HASHES | {sha256(bounded_bytes(Path(__file__), 256 * 1024))}


def paired_adapter():
    return pinned_module(Path(__file__).with_name(PAIRED_ADAPTER_NAME), PAIRED_ADAPTER_SHA256,
                         "_starfield_fixed_paired_adapter")


def create_monitor(notify):
    """Select one fixed profile; admission is re-proven under its common lock."""
    helper = pinned_module(Path(__file__).with_name(HELPER_NAME), HELPER_SHA256, "_monitor_profile_starter")
    custody = pinned_module(Path(__file__).with_name(CUSTODY_NAME), CUSTODY_SHA256, "_monitor_profile_custody")
    paths = custody.custody_paths(sys.modules[__name__], helper)
    if any(plain_path(paths[key]).exists() for key in
           ("pairedDirectory", "pairedOuter", "pairedStarter", "pairedStockMarker", "pairedLoadMarker")):
        selected = "paired"
    else:
        try:
            result = custody.provider_custody(sys.modules[__name__], helper,
                runner_hashes=reviewed_runner_hashes())
            selected = "paired" if result.get("reason") == "MONITOR_CUSTODY_RELEASED" else "legacy"
        except Exception:
            # An unresolved predecessor may be inspected/closed through its
            # existing owner. It never qualifies a new paired attempt.
            selected = "legacy"
    if selected == "paired":
        journal_type, actions_type, _ = paired_adapter().classes(sys.modules[__name__], helper,
            custody, reviewed_runner_hashes())
        journal = journal_type()
        return Monitor(journal, actions_type(journal), notify)
    journal = Journal(RUN_DIRECTORY)
    return Monitor(journal, WindowsActions(journal), notify)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--internal", choices=sorted(INTERNAL_ACTIONS))
    actions.add_argument("--paired-internal", choices=sorted(INTERNAL_ACTIONS))
    actions.add_argument("--paired-helper", choices=("start", "status", "finish"))
    parser.add_argument("--pid", type=int)
    parser.add_argument("--filetime")
    parser.add_argument("--attempt")
    parser.add_argument("--paired-attempt")
    parser.add_argument("--paired-cleanup-call")
    args = parser.parse_args(argv)
    if args.paired_internal or args.paired_helper:
        if os.name != "nt" or not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode) or sys.flags.optimize:
            raise Blocked("The fixed paired child requires non-optimized isolated Windows Python.")
        adapter = paired_adapter()
        if args.paired_helper:
            if any(value is not None for value in (args.pid, args.filetime, args.attempt)):
                raise Blocked("Paired helper operations cannot take process overrides.")
            if args.paired_cleanup_call is not None and args.paired_helper not in {"status", "finish"}:
                raise Blocked("Cleanup invocation identity cannot admit a starter launch.")
            return adapter.helper_main(sys.modules[__name__], args.paired_helper, args.paired_attempt, args.paired_cleanup_call)
        if args.paired_cleanup_call is not None:
            raise Blocked("Cleanup invocation identity cannot admit a native operation.")
        return adapter.internal_main(sys.modules[__name__], args)
    if args.paired_attempt is not None or args.paired_cleanup_call is not None:
        raise Blocked("An attempt identifier is only accepted by fixed paired child operations.")
    if args.internal:
        return internal_main(args)
    if any(value is not None for value in (args.pid, args.filetime, args.attempt)):
        raise Blocked("Process arguments are only accepted by fixed internal child operations.")
    if os.name != "nt" or not (sys.flags.isolated and sys.flags.no_site and sys.dont_write_bytecode):
        raise Blocked("Use the Hybrid / Stephanos VR button on the existing Windows Battle Bridge.")
    raise Blocked("This core has no separate launcher. Use the Hybrid / Stephanos VR button.")


if __name__ == "__main__":
    child_invocation = any(flag in sys.argv for flag in ("--internal", "--paired-internal", "--paired-helper"))
    try:
        sys.exit(main())
    except Exception as error:
        if child_invocation:
            print(json.dumps({"status": "BLOCKED", "error": str(error), "noAutomaticRetry": True}), file=sys.stderr)
        else:
            native_error("The monitor test could not continue.\n\n" + str(error) + "\n\nNo automatic retry will run.")
        sys.exit(2)
