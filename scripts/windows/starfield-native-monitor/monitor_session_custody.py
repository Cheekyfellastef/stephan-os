"""Shared read-only custody evidence for the existing Starfield monitor owner.

This module cannot create a session, acquire a lease, launch a process, load a
DLL, or change provider state. Both the splash and successor admission consume
this one validator. Its caller must authenticate the core and reviewed hashes.
"""
import hashlib
import os
import re
from types import SimpleNamespace

HEX32 = re.compile(r"[0-9a-f]{32}\Z")
PAIRED_PROFILE = "paired-source-v1"
PAIRED_DLL_SHA256 = "9a4c08bc6b8ce26280b56b551880f799ecab3df3df97cdc0375391dad37a4185"
PAIRED_LOADER_SHA256 = "694a704d2a00f18892bd24e53e0df49862275113323d1f7f662a085d2fdfee04"
PAIRED_SESSION_NAME = "native-paired-source-monitor-session-v1.json"
PREDECESSOR_SCHEMA = "stephanos.starfield-monitor-predecessor.v1"
REPEAT_PREDECESSOR_SCHEMA = "stephanos.starfield-monitor-attempt-predecessor.v1"
ATTEMPT_NAME = re.compile(r"([0-9]{4})-([0-9a-f]{32})\Z")
MAX_REPEAT_ATTEMPTS = 32


class CustodyError(RuntimeError):
    pass


class CleanupInvocationPending(CustodyError):
    """Reservation exists, but the exact executing child is not acknowledged."""


def cleanup_invocation_projection(core, outer, call_id, action, identities, argv_sha256, source_sha256):
    """Separate one authenticated executing cleanup call from closed history.

    Only this validator constructs the evidence projection. It never marks an
    invocation returned or edits the durable journal. INTENT permits waiting,
    never a starter operation; RUNNING must bind both live process births.
    """
    if not isinstance(identities, dict) or set(identities) != {"parent", "child"}:
        raise CustodyError("MONITOR_CLEANUP_PROCESS_IDENTITIES_REQUIRED")
    for value in identities.values():
        if (not isinstance(value, dict) or type(value.get("pid")) is not int or not 0 < value["pid"] < 2**32
                or not isinstance(value.get("createdFileTime"), str)
                or re.fullmatch(r"[1-9][0-9]{16,19}", value["createdFileTime"]) is None):
            raise CustodyError("MONITOR_CLEANUP_PROCESS_IDENTITIES_REQUIRED")
    if identities["parent"]["pid"] == identities["child"]["pid"]:
        raise CustodyError("MONITOR_CLEANUP_PROCESS_IDENTITIES_REQUIRED")
    calls = outer.get("childCalls")
    if (action not in {"status", "finish"} or not isinstance(call_id, str)
            or HEX32.fullmatch(call_id) is None or not isinstance(calls, list) or not calls
            or len(calls) > 2048 or any(not isinstance(row, dict) for row in calls)):
        raise CustodyError("MONITOR_CLEANUP_INVOCATION_INVALID")
    current = calls[-1]
    if (current.get("id") != call_id or sum(row.get("id") == call_id for row in calls) != 1
            or current.get("role") != action
            or current.get("invocationSchema") != "stephanos.starfield-prelaunch-cleanup-call.v1"
            or current.get("parentPid") != identities["parent"]["pid"]
            or current.get("parentCreatedFileTime") != identities["parent"]["createdFileTime"]
            or current.get("argvSha256") != argv_sha256 or current.get("sourceSha256") != source_sha256
            or current.get("stdout") != action + "-" + call_id + ".stdout.txt"
            or current.get("stderr") != action + "-" + call_id + ".stderr.txt"
            or any(key in current for key in ("returnCode", "stdoutSha256", "stderrSha256", "timedOutUtc"))):
        raise CustodyError("MONITOR_CLEANUP_INVOCATION_BINDING_CHANGED")
    if current.get("state") == "INTENT":
        if current.get("pid") is not None or outer.get("activeChild") is not None:
            raise CustodyError("MONITOR_CLEANUP_INTENT_IDENTITY_CONTRADICTION")
        raise CleanupInvocationPending("MONITOR_CLEANUP_CHILD_ACK_REQUIRED")
    if (current.get("state") != "RUNNING" or current.get("pid") != identities["child"]["pid"]
            or current.get("createdFileTime") != identities["child"]["createdFileTime"]
            or core.json_bytes(outer.get("activeChild")) != core.json_bytes(current)):
        raise CustodyError("MONITOR_CLEANUP_EXECUTING_CHILD_UNPROVEN")
    # All other rows still pass the unchanged closed-history validator. In
    # particular, a second unresolved child cannot disappear in this projection.
    return {**outer, "childCalls": calls[:-1], "activeChild": None}


def starter_path(core, helper, outer):
    """Derive the original starter location; caller paths never grant custody."""
    profile = outer.get("sessionProfile")
    attempt = outer.get("attemptId")
    if profile == PAIRED_PROFILE:
        if attempt is not None:
            paths = repeated_attempt_paths(core, attempt)
            if attempt.split("-")[1] != outer.get("runId"):
                raise CustodyError("MONITOR_STARTER_ATTEMPT_MISMATCH")
            return paths["starter"]
        return core.SOURCE / PAIRED_SESSION_NAME
    if profile is not None or attempt is not None:
        raise CustodyError("MONITOR_STARTER_PROFILE_MISMATCH")
    return core.SOURCE / helper.SESSION_NAME


def authenticated_child_output(core, outer, role, raw):
    """Authenticate one returned invocation, never a label copied from status."""
    calls = outer.get("childCalls")
    if (not isinstance(calls, list) or len(calls) > 2048
            or "activeChild" not in outer or outer["activeChild"] is not None):
        raise CustodyError("MONITOR_STARTER_CHILD_UNRESOLVED")
    ids = set()
    selected = []
    for call in calls:
        if (not isinstance(call, dict) or not isinstance(call.get("id"), str)
                or HEX32.fullmatch(call["id"]) is None or call["id"] in ids
                or call.get("role") not in {"start", "status", "finish"}
                or call.get("state") not in {"RETURNED", "NOT_STARTED"}
                or (call["state"] == "RETURNED" and type(call.get("returnCode")) is not int)):
            raise CustodyError("MONITOR_STARTER_CHILD_UNRESOLVED")
        ids.add(call["id"])
        if call["role"] == role:
            selected.append(call)
    if not selected or (role == "start" and len(selected) != 1):
        raise CustodyError("MONITOR_STARTER_INVOCATION_AMBIGUOUS")
    call = selected[-1]
    if (call["state"] != "RETURNED" or call["returnCode"] not in {0, 2}
            or call.get("stdout") != role + "-" + call["id"] + ".stdout.txt"
            or call.get("stdoutSha256") != core.sha256(raw)):
        raise CustodyError("MONITOR_STARTER_RETURNED_BYTES_UNPROVEN")
    return core.strict_json(raw), call


def validate_prelaunch_ownership(core, helper, outer, starter, start_raw, finish_raw=None):
    """Separate never-launched cleanup custody from readiness or capture authority.

    The original returned start bytes, fixed starter and (for retirement) actual
    finish bytes must agree. Missing/changed receipts remain held. This pure
    validator grants no process termination, lock reclamation or runtime action.
    """
    if (not isinstance(outer, dict) or outer.get("schema") != core.SCHEMA
            or outer.get("workspace") != str(core.WORKSPACE)
            or outer.get("handoffSha256") != core.HANDOFF_SHA256
            or not isinstance(outer.get("runId"), str) or HEX32.fullmatch(outer["runId"]) is None
            or outer.get("captureAttempted") is not False
            or outer.get("saveLoadedConfirmed") is not False or outer.get("process") is not None):
        raise CustodyError("MONITOR_PRELAUNCH_OUTER_UNPROVEN")
    path = starter_path(core, helper, outer)
    dll = PAIRED_DLL_SHA256 if outer.get("sessionProfile") == PAIRED_PROFILE else core.DLL_SHA256
    returned, call = authenticated_child_output(core, outer, "start", start_raw)
    if (not isinstance(starter, dict) or not isinstance(returned, dict)
            or starter.get("schema") != helper.SCHEMA or starter.get("workspace") != str(core.WORKSPACE)
            or outer.get("reviewedDllSha256") != dll
            or starter.get("sessionProfile") != outer.get("sessionProfile")
            or starter.get("attemptId") != outer.get("attemptId")
            or returned.get("sessionProfile") != outer.get("sessionProfile")
            or returned.get("statePath") != str(path)
            or not isinstance(returned.get("sessionId"), str) or HEX32.fullmatch(returned["sessionId"]) is None
            or outer.get("starterSessionId") not in {None, returned["sessionId"]}
            or core.json_bytes(outer.get("starterStartReceipt")) != core.json_bytes(returned)
            or returned.get("stage") != "START_FAILED_BEFORE_LAUNCH_PROXY_RESTORED"):
        raise CustodyError("MONITOR_PRELAUNCH_STARTER_UNPROVEN")
    if call["returnCode"] != 2:
        raise CustodyError("MONITOR_PRELAUNCH_STARTER_EXIT_MISMATCH")
    for record in (returned, starter):
        if (record.get("sessionId") != returned["sessionId"]
                or record.get("handoffSha256") != core.HANDOFF_SHA256
                or record.get("reviewedDllSha256") != dll
                or record.get("sourceArchiveSha256") != helper.ARCHIVE_HASH
                or record.get("launchRequested") is not False or record.get("process") is not None
                or any(record.get(field) is not False for field in ("injected", "captureAttempted", "saveLoadedConfirmed"))):
            raise CustodyError("MONITOR_PRELAUNCH_DISPATCH_NOT_EXCLUDED")
    for field in ("createdUtc", "verification", "headsetNeeded"):
        if field not in returned or core.json_bytes(starter.get(field)) != core.json_bytes(returned[field]):
            raise CustodyError("MONITOR_PRELAUNCH_STARTER_IDENTITY_CHANGED")
    # summary() is the unchanged canonical starter projection.
    projection = helper.summary(starter, SimpleNamespace(path=path))
    if finish_raw is None:
        if core.json_bytes(projection) != core.json_bytes(returned):
            raise CustodyError("MONITOR_PRELAUNCH_STARTER_CHANGED")
    else:
        finished, finish_call = authenticated_child_output(core, outer, "finish", finish_raw)
        if (outer.get("starterSessionId") != returned["sessionId"]
                or finish_call["returnCode"] != 0
                or starter.get("stage") != "PRELAUNCH_ABORT_PROXY_RESTORED"
                or starter.get("proxyRestored") is not True
                or (starter.get("gameExitObserved") is not None and starter.get("gameExitObserved") is not False)
                or (starter.get("normalExitProven") is not None and starter.get("normalExitProven") is not False)
                or core.json_bytes(finished) != core.json_bytes(projection)
                or core.json_bytes(outer.get("cleanupReceipt")) != core.json_bytes(finished)):
            raise CustodyError("MONITOR_PRELAUNCH_RETIREMENT_UNPROVEN")
    return {"schema": "stephanos.starfield-prelaunch-ownership.v1", "scope": "cleanup-only",
            "sessionId": returned["sessionId"], "startCallId": call["id"],
            "startStdoutSha256": call["stdoutSha256"], "statePath": str(path),
            "gameLaunchProven": False, "captureAuthority": False}


def read_prelaunch_ownership(core, helper, outer, directory, *, retired=False):
    """Read only source-derived paths for the current owner's closed profile."""
    expected_directory = core.RUN_DIRECTORY
    if outer.get("sessionProfile") == PAIRED_PROFILE:
        expected_directory = (core.RUN_DIRECTORY / PAIRED_PROFILE if outer.get("attemptId") is None else
                              repeated_attempt_paths(core, outer["attemptId"])["directory"])
    if core.plain_path(directory) != core.plain_path(expected_directory):
        raise CustodyError("MONITOR_STARTER_OUTPUT_NAMESPACE_MISMATCH")
    def output(role):
        calls = outer.get("childCalls")
        if not isinstance(calls, list):
            raise CustodyError("MONITOR_STARTER_CHILD_UNRESOLVED")
        selected = [row for row in calls if isinstance(row, dict) and row.get("role") == role]
        if not selected or (role == "start" and len(selected) != 1):
            raise CustodyError("MONITOR_STARTER_INVOCATION_AMBIGUOUS")
        identifier = selected[-1].get("id")
        if not isinstance(identifier, str) or HEX32.fullmatch(identifier) is None:
            raise CustodyError("MONITOR_STARTER_INVOCATION_AMBIGUOUS")
        return core.bounded_bytes(directory / (role + "-" + identifier + ".stdout.txt"), core.MAX_CHILD_BYTES)

    path = starter_path(core, helper, outer)
    starter = core.strict_json(core.bounded_bytes(path, 128 * 1024))
    return validate_prelaunch_ownership(core, helper, outer, starter,
        output("start"), output("finish") if retired else None)


def repeated_attempt_paths(core, attempt):
    """A closed identifier selects a child of the original paired namespace."""
    match = ATTEMPT_NAME.fullmatch(attempt) if isinstance(attempt, str) else None
    if match is None or not 1 <= int(match[1]) <= MAX_REPEAT_ATTEMPTS:
        raise CustodyError("MONITOR_ATTEMPT_ID_INVALID")
    directory = core.plain_path(core.RUN_DIRECTORY / PAIRED_PROFILE / "attempts" / attempt)
    return {"directory": directory, "outer": directory / "session.json",
            "starter": directory / "starter.json", "stockMarker": directory / "stock-child-consumed.json",
            "loadMarker": directory / "loader-child-consumed.json"}


def repeated_attempt_snapshot(core):
    """Bounded observation only. An orphan, gap or ambiguous sequence is a hold."""
    root = core.plain_path(core.RUN_DIRECTORY / PAIRED_PROFILE / "attempts")
    if not root.exists():
        return ()
    if not root.is_dir():
        raise CustodyError("MONITOR_ATTEMPT_NAMESPACE_INVALID")
    entries = []
    for entry in root.iterdir():
        if len(entries) >= MAX_REPEAT_ATTEMPTS:
            raise CustodyError("MONITOR_ATTEMPT_HISTORY_LIMIT")
        core.plain_path(entry)
        if not entry.is_dir() or ATTEMPT_NAME.fullmatch(entry.name) is None:
            raise CustodyError("MONITOR_ATTEMPT_NAMESPACE_INVALID")
        entries.append(entry.name)
    result = []
    for sequence, name in enumerate(sorted(entries), 1):
        paths = repeated_attempt_paths(core, name)
        if int(ATTEMPT_NAME.fullmatch(name)[1]) != sequence:
            raise CustodyError("MONITOR_ATTEMPT_SEQUENCE_AMBIGUOUS")
        value = {"attemptId": name}
        for key in ("outer", "starter", "stockMarker", "loadMarker"):
            path = core.plain_path(paths[key])
            value[key] = core.bounded_bytes(path, 1024 * 1024 if key in {"outer", "starter"} else 8192) if path.exists() else None
        if value["outer"] is None:
            raise CustodyError("MONITOR_ATTEMPT_JOURNAL_ORPHANED")
        result.append(value)
    return tuple(result)


def initial_paired_snapshot(first):
    return {key: first.get(value) for key, value in {
        "outer": "pairedOuter", "starter": "pairedStarter", "stockMarker": "pairedStockMarker",
        "loadMarker": "pairedLoadMarker"}.items()}


def validate_repeated_chain(core, helper, first, repeated, *, runner_hashes, terminal_tail=True):
    """Authenticate historical terminal nodes separately from a current attempt.

    No verdict from this function is executable authority. The existing owner
    must retain its lock, process/file pins and all per-effect admission checks.
    Each successor freezes its predecessor's restoration receipt, since the
    current proxy receipt necessarily changes during a later isolated session.
    """
    if type(terminal_tail) is not bool or not isinstance(repeated, tuple) or len(repeated) > MAX_REPEAT_ATTEMPTS:
        raise CustodyError("MONITOR_ATTEMPT_HISTORY_INVALID")
    prior = initial_paired_snapshot(first)
    if prior["outer"] is None:
        raise CustodyError("MONITOR_ATTEMPT_INITIAL_PAIRED_REQUIRED")
    initial_outer = core.strict_json(prior["outer"])
    if not isinstance(initial_outer, dict):
        raise CustodyError("MONITOR_ATTEMPT_IDENTITY_MISMATCH")
    validate_predecessor(core, helper, first, initial_outer.get("predecessor"), runner_hashes=runner_hashes)
    prior_id = "initial-paired"
    for sequence, snapshot in enumerate(repeated, 1):
        if not isinstance(snapshot, dict):
            raise CustodyError("MONITOR_ATTEMPT_HISTORY_INVALID")
        name = snapshot.get("attemptId")
        match = ATTEMPT_NAME.fullmatch(name) if isinstance(name, str) else None
        if match is None or int(match[1]) != sequence or snapshot.get("outer") is None:
            raise CustodyError("MONITOR_ATTEMPT_SEQUENCE_AMBIGUOUS")
        outer = core.strict_json(snapshot["outer"])
        if (not isinstance(outer, dict) or outer.get("attemptId") != name
                or outer.get("runId") != match[2] or outer.get("sessionProfile") != PAIRED_PROFILE
                or outer.get("predecessor") != initial_outer.get("predecessor")):
            raise CustodyError("MONITOR_ATTEMPT_IDENTITY_MISMATCH")
        if snapshot.get("starter") is not None:
            starter = core.strict_json(snapshot["starter"])
            if not isinstance(starter, dict) or starter.get("attemptId") != name:
                raise CustodyError("MONITOR_ATTEMPT_STARTER_IDENTITY_MISMATCH")
        proof = outer.get("attemptPredecessor")
        if (not isinstance(proof, dict) or proof.get("schema") != REPEAT_PREDECESSOR_SCHEMA
                or proof.get("attemptId") != prior_id or proof.get("identity") != predecessor_identity(prior)
                or "restoreReceipt" not in proof
                or (proof["restoreReceipt"] is not None and not isinstance(proof["restoreReceipt"], dict))
                or proof.get("historicalNormalExitUpgraded") is not False):
            raise CustodyError("MONITOR_ATTEMPT_PREDECESSOR_CHANGED")
        historical = dict(prior, restoreReceipt=core.json_bytes(proof["restoreReceipt"]))
        validate_attempt(core, helper, historical, runner_hashes=runner_hashes, paired=True)
        prior, prior_id = snapshot, name
    if terminal_tail:
        validate_attempt(core, helper, dict(prior, restoreReceipt=first.get("restoreReceipt")),
                         runner_hashes=runner_hashes, paired=True)
    return prior_id, prior


def repeated_predecessor(core, helper, first, repeated, *, runner_hashes):
    """Return exact predecessor evidence after the whole chain is terminal."""
    prior_id, prior = validate_repeated_chain(core, helper, first, repeated,
                                            runner_hashes=runner_hashes)
    restore = core.strict_json(first["restoreReceipt"]) if first.get("restoreReceipt") is not None else None
    return {"schema": REPEAT_PREDECESSOR_SCHEMA, "attemptId": prior_id,
            "identity": predecessor_identity(prior), "restoreReceipt": restore,
            "historicalNormalExitUpgraded": False}


def admit_repeated(core, helper, owner_token, *, runner_hashes, host_factory=None):
    """Observe terminal history under the original lock before reserving a run."""
    first, repeated = custody_snapshot(core, helper), repeated_attempt_snapshot(core)
    owner = core.strict_json(owner_token)
    if (not isinstance(owner, dict) or type(owner.get("pid")) is not int
            or owner["pid"] != os.getpid() or not isinstance(owner.get("owner"), str)
            or HEX32.fullmatch(owner["owner"]) is None or first["outerLock"] != owner_token):
        raise CustodyError("MONITOR_SUCCESSOR_COMMON_LOCK_NOT_OWNED")
    if any(first[key] is not None for key in ("starterLock", "heldProxy")):
        raise CustodyError("MONITOR_ATTEMPT_CUSTODY_HELD")
    if len(repeated) >= MAX_REPEAT_ATTEMPTS:
        raise CustodyError("MONITOR_ATTEMPT_HISTORY_LIMIT")
    proof = repeated_predecessor(core, helper, first, repeated, runner_hashes=runner_hashes)
    host = (host_factory or helper.WindowsHost)()
    games = host.games()
    if not isinstance(games, list) or games or host.proxy_state() != "restored":
        raise CustodyError("MONITOR_SUCCESSOR_CURRENT_EXCLUSION_UNPROVEN")
    if custody_snapshot(core, helper) != first or repeated_attempt_snapshot(core) != repeated:
        raise CustodyError("MONITOR_CUSTODY_CHANGED_DURING_OBSERVATION")
    return {"sequence": len(repeated) + 1, "attemptPredecessor": proof,
            "predecessor": core.strict_json(first["pairedOuter"])["predecessor"]}


def custody_paths(core, helper):
    """Exactly the paths used by the splash's absence-only fast check."""
    return {"outer": core.RUN_DIRECTORY / "session.json",
            "outerLock": core.RUN_DIRECTORY / "operator.lock",
            "stockMarker": core.RUN_DIRECTORY / "stock-child-consumed.json",
            "loadMarker": core.RUN_DIRECTORY / "loader-child-consumed.json",
            "starter": core.SOURCE / helper.SESSION_NAME,
            "starterLock": (core.SOURCE / helper.SESSION_NAME).with_suffix(".lock"),
            "heldProxy": helper.HELD,
            "pairedDirectory": core.RUN_DIRECTORY / PAIRED_PROFILE,
            "pairedOuter": core.RUN_DIRECTORY / PAIRED_PROFILE / "session.json",
            "pairedStockMarker": core.RUN_DIRECTORY / PAIRED_PROFILE / "stock-child-consumed.json",
            "pairedLoadMarker": core.RUN_DIRECTORY / PAIRED_PROFILE / "loader-child-consumed.json",
            "pairedStarter": core.SOURCE / PAIRED_SESSION_NAME}


def custody_snapshot(core, helper):
    values = {}
    for name, path in custody_paths(core, helper).items():
        path = core.plain_path(path)
        if not path.exists():
            values[name] = None
        elif name in {"heldProxy", "pairedDirectory"}:
            # Any held-path presence is a hold; never inspect arbitrary bytes.
            info = path.stat()
            if name == "pairedDirectory" and not path.is_dir():
                raise CustodyError("MONITOR_PAIRED_NAMESPACE_INVALID")
            values[name] = (info.st_size, info.st_mtime_ns)
        else:
            values[name] = core.bounded_bytes(path, 1024 * 1024 if name in {"outer", "starter", "pairedOuter", "pairedStarter"} else 8192)
    if any(values[key] is not None for key in ("outer", "starter", "pairedOuter", "pairedStarter")):
        receipt = core.plain_path(core.SOURCE / "proxy-isolation-receipt.json")
        values["restoreReceipt"] = core.bounded_bytes(receipt, 32768) if receipt.exists() else None
    return values


def validate_released_custody(core, helper, outer, starter, restore, *, runner_hashes, paired=False):
    """Consume typed terminal evidence, never a loose completed/true label."""
    if type(paired) is not bool:
        raise CustodyError("MONITOR_PROFILE_INVALID")
    dll = PAIRED_DLL_SHA256 if paired else core.DLL_SHA256
    if paired and any(record is not None and (not isinstance(record, dict)
                     or record.get("sessionProfile") != PAIRED_PROFILE) for record in (outer, starter)):
        raise CustodyError("MONITOR_PAIRED_PROFILE_MISMATCH")
    if outer is None and starter is None:
        raise CustodyError("MONITOR_CUSTODY_ORPHANED")
    if outer is not None:
        if (not isinstance(outer, dict) or outer.get("schema") != core.SCHEMA
                or outer.get("workspace") != str(core.WORKSPACE)
                or outer.get("handoffSha256") != core.HANDOFF_SHA256
                or outer.get("reviewedDllSha256") != dll
                or not isinstance(outer.get("runId"), str) or HEX32.fullmatch(outer["runId"]) is None
                or outer.get("runnerSha256") not in runner_hashes
                or outer.get("stage") != "CLEANUP_COMPLETE"
                or outer.get("cleanupComplete") is not True
                or "activeChild" not in outer or outer["activeChild"] is not None
                or type(outer.get("captureAttempted")) is not bool
                or type(outer.get("saveLoadedConfirmed")) is not bool
                or not isinstance(outer.get("childCalls"), list) or len(outer["childCalls"]) > 2048):
            raise CustodyError("MONITOR_OUTER_CLEANUP_UNPROVEN")
        child_ids = set()
        for child in outer["childCalls"]:
            if (not isinstance(child, dict) or not isinstance(child.get("id"), str)
                    or HEX32.fullmatch(child["id"]) is None or child["id"] in child_ids
                    or child.get("role") not in {"start", "status", "finish", "modules", "scene", "stock", "load"}
                    or child.get("state") not in {"RETURNED", "NOT_STARTED"}):
                raise CustodyError("MONITOR_CHILD_CUSTODY_UNRESOLVED")
            child_ids.add(child["id"])
        cleanup = outer.get("cleanupReceipt")
        if not isinstance(cleanup, dict) or cleanup.get("proxyRestored") is not True:
            raise CustodyError("MONITOR_CLEANUP_RECEIPT_UNPROVEN")
    else:
        cleanup = None
    if starter is None:
        if (outer.get("starterSessionId") is not None or outer.get("process") is not None
                or outer["captureAttempted"] is not False or outer["saveLoadedConfirmed"] is not False
                or cleanup.get("stage") != "NO_STARTER_SESSION_NO_GAME_PROXY_RESTORED"
                or any(child["role"] != "status" for child in outer["childCalls"])):
            raise CustodyError("MONITOR_STARTER_CUSTODY_MISSING")
    else:
        if (not isinstance(starter, dict) or starter.get("schema") != helper.SCHEMA
                or starter.get("workspace") != str(core.WORKSPACE)
                or starter.get("handoffSha256") != core.HANDOFF_SHA256
                or starter.get("reviewedDllSha256") != dll
                or starter.get("sourceArchiveSha256") != helper.ARCHIVE_HASH
                or not isinstance(starter.get("sessionId"), str) or HEX32.fullmatch(starter["sessionId"]) is None
                or starter.get("proxyRestored") is not True
                or type(starter.get("launchRequested")) is not bool
                or starter.get("injected") is not False or starter.get("captureAttempted") is not False
                or starter.get("saveLoadedConfirmed") is not False):
            raise CustodyError("MONITOR_STARTER_CLEANUP_UNPROVEN")
        if starter["launchRequested"]:
            if (starter.get("stage") != "GAME_EXIT_OBSERVED_PROXY_RESTORED"
                    or starter.get("gameExitObserved") is not True
                    or not core.process_valid(starter.get("process"))):
                raise CustodyError("MONITOR_GAME_EXIT_UNPROVEN")
        elif starter.get("stage") != "PRELAUNCH_ABORT_PROXY_RESTORED" or starter.get("process") is not None:
            raise CustodyError("MONITOR_PRELAUNCH_CLEANUP_UNPROVEN")
        if outer is not None:
            if (outer.get("starterSessionId") != starter["sessionId"]
                    or cleanup.get("sessionId") != starter["sessionId"]
                    or cleanup.get("stage") != starter["stage"]
                    or core.json_bytes(cleanup.get("process")) != core.json_bytes(starter.get("process"))
                    or core.json_bytes(outer.get("process")) != core.json_bytes(starter.get("process"))
                    or (starter["launchRequested"] and cleanup.get("gameExitObserved") is not True)):
                raise CustodyError("MONITOR_CLEANUP_IDENTITY_MISMATCH")
        if (not isinstance(restore, dict) or restore.get("stage") != "restored"
                or restore.get("source") != str(helper.PROXY) or restore.get("held") != str(helper.HELD)
                or restore.get("expectedSha256") != helper.PROXY_HASH
                or restore.get("sourceSha256") != helper.PROXY_HASH
                or "heldSha256" not in restore or restore["heldSha256"] is not None
                or not isinstance(restore.get("utc"), str) or not restore["utc"]):
            raise CustodyError("MONITOR_PROXY_RESTORE_RECEIPT_UNPROVEN")


def validate_attempt(core, helper, first, *, runner_hashes, paired=False):
    outer = core.strict_json(first["outer"]) if first["outer"] is not None else None
    starter = core.strict_json(first["starter"]) if first["starter"] is not None else None
    restore = core.strict_json(first["restoreReceipt"]) if first.get("restoreReceipt") is not None else None
    validate_released_custody(core, helper, outer, starter, restore, runner_hashes=runner_hashes, paired=paired)
    for name in ("stockMarker", "loadMarker"):
        if first[name] is None:
            if name == "loadMarker" and outer is not None and outer.get("probeLoadedProven") is True:
                raise CustodyError("MONITOR_LOAD_RECEIPT_UNPROVEN")
            continue
        marker = core.strict_json(first[name])
        process = outer.get("process") if isinstance(outer, dict) else None
        if (not isinstance(marker, dict) or not core.process_valid(process)
                or marker.get("runId") != outer["runId"] or type(marker.get("pid")) is not int
                or marker["pid"] != process["pid"] or marker.get("createdFileTime") != process["createdFileTime"]):
            raise CustodyError("MONITOR_INVOCATION_CUSTODY_MISMATCH")
        if name == "loadMarker" and (outer.get("captureAttempted") is not True
                or marker.get("attemptToken") != outer.get("captureAttemptToken")
                or marker.get("starterSessionId") != outer.get("starterSessionId")
                or marker.get("reviewedDllSha256") != (PAIRED_DLL_SHA256 if paired else core.DLL_SHA256)
                or marker.get("loaderSha256") != (PAIRED_LOADER_SHA256 if paired else core.LOADER_SHA256)):
            raise CustodyError("MONITOR_LOAD_CUSTODY_MISMATCH")
    return outer, starter, restore


def predecessor_identity(snapshot):
    """Exact immutable owner records; current proxy receipt is separately mutable."""
    return {key + "Sha256": hashlib.sha256(snapshot[key]).hexdigest()
            if snapshot[key] is not None else None
            for key in ("outer", "starter", "stockMarker", "loadMarker")}


def validate_predecessor(core, helper, snapshot, proof, *, runner_hashes):
    if (not isinstance(proof, dict) or proof.get("schema") != PREDECESSOR_SCHEMA
            or proof.get("identity") != predecessor_identity(snapshot)
            or snapshot["outer"] is None or snapshot["starter"] is None
            or not isinstance(proof.get("restoreReceipt"), dict)):
        raise CustodyError("MONITOR_PREDECESSOR_IDENTITY_CHANGED")
    historical = dict(snapshot, restoreReceipt=core.json_bytes(proof["restoreReceipt"]))
    validate_attempt(core, helper, historical, runner_hashes=runner_hashes)


def admit_successor(core, helper, owner_token, *, runner_hashes, host_factory=None):
    """Read-only prerequisite under the already-held common operator lock.

    This returns predecessor evidence, not permission to inject. The caller must
    retain the lock, reserve its attempt, pin inputs and require the fresh button.
    Unknown historical normal exit stays unknown; current absence is separate.
    """
    first = custody_snapshot(core, helper)
    owner = core.strict_json(owner_token)
    if (not isinstance(owner, dict) or type(owner.get("pid")) is not int
            or owner["pid"] != os.getpid() or not isinstance(owner.get("owner"), str)
            or HEX32.fullmatch(owner["owner"]) is None or first["outerLock"] != owner_token):
        raise CustodyError("MONITOR_SUCCESSOR_COMMON_LOCK_NOT_OWNED")
    if any(first[key] is not None for key in ("starterLock", "heldProxy", "pairedDirectory",
            "pairedOuter", "pairedStarter", "pairedStockMarker", "pairedLoadMarker")):
        raise CustodyError("MONITOR_SUCCESSOR_ALREADY_PRESENT_OR_CUSTODY_HELD")
    if first["outer"] is None or first["starter"] is None:
        raise CustodyError("MONITOR_SUCCESSOR_PREDECESSOR_REQUIRED")
    _outer, _starter, restore = validate_attempt(core, helper, first, runner_hashes=runner_hashes)
    host = (host_factory or helper.WindowsHost)()
    games = host.games()
    if not isinstance(games, list) or games or host.proxy_state() != "restored":
        raise CustodyError("MONITOR_SUCCESSOR_CURRENT_EXCLUSION_UNPROVEN")
    if custody_snapshot(core, helper) != first:
        raise CustodyError("MONITOR_CUSTODY_CHANGED_DURING_OBSERVATION")
    return {"schema": PREDECESSOR_SCHEMA, "identity": predecessor_identity(first),
            "restoreReceipt": restore, "historicalNormalExitUpgraded": False}


def provider_custody(core, helper, host_factory=None, *, runner_hashes):
    """Observe the bounded attempt chain under its common locks; never mutate."""
    first = custody_snapshot(core, helper)
    repeated = repeated_attempt_snapshot(core)
    if all(value is None for value in first.values()):
        if custody_snapshot(core, helper) != first:
            raise CustodyError("MONITOR_CUSTODY_CHANGED_DURING_OBSERVATION")
        return {"allowed": True, "providerSlotReleased": True, "reason": "NO_MONITOR_CUSTODY",
                "observationsCurrent": True, "noMutationPerformed": True}
    if any(first[key] is not None for key in ("outerLock", "starterLock", "heldProxy")):
        return {"allowed": False, "providerSlotReleased": False, "reason": "MONITOR_CUSTODY_HELD",
                "observationsCurrent": True, "noMutationPerformed": True}
    validate_attempt(core, helper, first, runner_hashes=runner_hashes)
    if any(first[key] is not None for key in ("pairedDirectory", "pairedOuter", "pairedStarter",
                                            "pairedStockMarker", "pairedLoadMarker")):
        if first["pairedDirectory"] is None or first["pairedOuter"] is None:
            raise CustodyError("MONITOR_PAIRED_CUSTODY_ORPHANED")
        validate_repeated_chain(core, helper, first, repeated, runner_hashes=runner_hashes)
    host = (host_factory or helper.WindowsHost)()
    # A later legitimate VorpX/MutaR selection can change dxgi.dll. Completed
    # monitor custody is proved by its terminal owner/restore records, absent
    # locks and held path, and no live game; do not freeze the provider forever
    # to the monitor's original proxy hash. Existing slot validation still runs.
    games = host.games()
    if not isinstance(games, list) or games:
        raise CustodyError("MONITOR_GAME_STILL_PRESENT_OR_UNOBSERVED")
    if custody_snapshot(core, helper) != first or repeated_attempt_snapshot(core) != repeated:
        raise CustodyError("MONITOR_CUSTODY_CHANGED_DURING_OBSERVATION")
    return {"allowed": True, "providerSlotReleased": True, "reason": "MONITOR_CUSTODY_RELEASED",
            "observationsCurrent": True, "noMutationPerformed": True}
