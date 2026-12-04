"""Candidate v2 canonical adapter with exact passive natural-exit obligations.

This module has no native bindings, PID/path selectors, launcher, lock deletion,
or journal writer. Not yet an enrolled runtime route. Integration replaces the
canonical host's v1 contract; it must never run beside a v1 apply owner. Original
v1 source/receipt semantics remain unchanged. Production supplies qualified host
ports. Missing capability is a hold, never an alternate execution route.
"""
from __future__ import annotations

from dataclasses import dataclass
import base64
import hashlib
import json
import math
import re
from typing import Protocol

HEX32 = re.compile(r"[0-9a-f]{32}\Z")
HEX64 = re.compile(r"[0-9a-f]{64}\Z")
ATTEMPT = re.compile(r"(?:000[1-9]|00[12][0-9]|003[0-2])-[0-9a-f]{32}\Z")
ACTION = "RETIRE_EXACT_PRELAUNCH_STARFIELD_CONTROLLERS"
PLAN_SCHEMA = "stephanos.starfield-prelaunch-recovery-plan.v2"
RECEIPT_SCHEMA = "stephanos.starfield-prelaunch-controller-exit.v2"
PASSIVE_KIND = "PASSIVE_NATURAL_EXIT_OBLIGATION"
PASSIVE_ROLES = ("splashConsole", "pythonConsole")
CONHOST_IMAGE = r"C:\Windows\System32\conhost.exe"
MAX_SNAPSHOT = 2 * 1024 * 1024
MAX_AGE_SECONDS = 120.0
# A partial effect must not lose its Python/native handle graph when a call
# returns or raises. The canonical host reconciles this same retained transaction.
_HELD_RECOVERIES = {}


class Held(RuntimeError):
    """Uncertain evidence retains canonical custody."""


def canonical(value):
    try:
        raw = json.dumps(value, sort_keys=True, separators=(",", ":"),
                         ensure_ascii=True, allow_nan=False).encode("ascii")
    except (TypeError, ValueError) as error:
        raise Held("INVALID_RECOVERY_EVIDENCE") from error
    if len(raw) > MAX_SNAPSHOT:
        raise Held("RECOVERY_EVIDENCE_OVERSIZED")
    return raw


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def require(condition, reason):
    if condition is not True:
        raise Held(reason)


def hex_value(value, pattern=HEX64):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def process_identity(value):
    require(isinstance(value, dict) and set(value) == {
        "pid", "createdFileTime", "image", "imageSha256", "argvSha256", "parentPid"},
        "PROCESS_IDENTITY_SHAPE")
    require(type(value["pid"]) is int and 0 < value["pid"] <= 0xFFFFFFFF,
            "PROCESS_PID_INVALID")
    require(type(value["parentPid"]) is int and 0 < value["parentPid"] <= 0xFFFFFFFF,
            "PROCESS_PARENT_INVALID")
    born = value["createdFileTime"]
    require(isinstance(born, str) and re.fullmatch(r"[1-9][0-9]{0,19}", born) is not None
            and int(born) <= 0xFFFFFFFFFFFFFFFF, "PROCESS_BIRTH_INVALID")
    require(isinstance(value["image"], str) and 0 < len(value["image"]) <= 2048
            and hex_value(value["imageSha256"]) and hex_value(value["argvSha256"]),
            "PROCESS_IMAGE_OR_COMMAND_UNPROVEN")


def validate_passive_obligations(obligations, controllers):
    require(type(obligations) is dict and set(obligations) == set(PASSIVE_ROLES),
            "EXACT_PASSIVE_OBLIGATIONS_REQUIRED")
    pids = {item["pid"] for item in controllers.values()}
    for role, parent_role in zip(PASSIVE_ROLES, ("splash", "python")):
        item = obligations[role]
        require(type(item) is dict and set(item) == {"kind", "identity", "imageObject",
                "ownershipProven", "consoleAssociationProven", "allowedEffect", "accessMask"},
                "PASSIVE_OBLIGATION_SHAPE")
        require(item["kind"] == PASSIVE_KIND and item["ownershipProven"] is False
                and item["consoleAssociationProven"] is False
                and item["allowedEffect"] == "WAIT_FOR_NATURAL_EXIT"
                and type(item["accessMask"]) is int and item["accessMask"] == 0x101000,
                "PASSIVE_OBLIGATION_SCOPE_CHANGED")
        identity = item["identity"]
        process_identity(identity)
        require(identity["image"] == CONHOST_IMAGE and identity["pid"] not in pids
                and identity["parentPid"] == controllers[parent_role]["pid"]
                and int(identity["createdFileTime"]) > int(controllers[parent_role]["createdFileTime"]),
                "PASSIVE_OBLIGATION_IDENTITY_INVALID")
        pids.add(identity["pid"])
        obj = item["imageObject"]
        require(type(obj) is dict and set(obj) == {"volumeSerial", "fileId"}
                and type(obj["volumeSerial"]) is int and 0 <= obj["volumeSerial"] <= 0xFFFFFFFF
                and type(obj["fileId"]) is int and 0 < obj["fileId"] <= 0xFFFFFFFFFFFFFFFF,
                "PASSIVE_IMAGE_OBJECT_UNPROVEN")
    # Both fixed-name observations must bind to the same retained OS object and
    # bytes. This does not authenticate Microsoft provenance or process memory.
    first, second = (obligations[role] for role in PASSIVE_ROLES)
    require(first["imageObject"] == second["imageObject"]
            and first["identity"]["imageSha256"] == second["identity"]["imageSha256"],
            "PASSIVE_FIXED_IMAGE_BINDING_DIFFERS")


def validate_observation(observation):
    """Validate a host-produced observation; never authenticate a JSON caller.

    CanonicalInputs authenticates file evidence using canonical custody functions.
    Native handle/command/namespace observations come from a separately qualified
    host implementation. This validator does not turn a caller dictionary into a
    process capability or approval.
    """
    require(isinstance(observation, dict), "OBSERVATION_REQUIRED")
    required = {"schema", "attemptId", "runId", "starterSessionId", "lockOwner", "lockSha256",
                "outerSha256", "starterSha256", "startStdoutSha256", "historySha256",
                "sourceClosureSha256", "oldSourceClosureSha256", "binding", "rawEvidence",
                "controllers", "facts", "outcome", "passiveObligations", "adoptedBaselineSha256"}
    require(set(observation) == required and observation["schema"] == PLAN_SCHEMA,
            "OBSERVATION_SHAPE")
    attempt = observation["attemptId"]
    require(isinstance(attempt, str) and ATTEMPT.fullmatch(attempt) is not None
            and observation["runId"] == attempt.split("-")[1], "LATEST_ATTEMPT_INVALID")
    for name in ("starterSessionId", "lockOwner"):
        require(hex_value(observation[name], HEX32), "OWNERSHIP_ID_INVALID")
    for name in ("lockSha256", "outerSha256", "starterSha256", "startStdoutSha256",
                 "historySha256", "sourceClosureSha256", "oldSourceClosureSha256", "adoptedBaselineSha256"):
        require(hex_value(observation[name]), "EVIDENCE_DIGEST_INVALID")
    require(observation["outcome"] == "BLOCKED_BEFORE_PROBE", "FAILED_OUTCOME_CHANGED")
    binding = observation["binding"]
    require(isinstance(binding, dict) and binding.get("schema") == "stephanos.starfield-prelaunch-ownership.v1"
            and binding.get("scope") == "cleanup-only"
            and binding.get("sessionId") == observation["starterSessionId"]
            and binding.get("startStdoutSha256") == observation["startStdoutSha256"]
            and binding.get("gameLaunchProven") is False
            and binding.get("captureAuthority") is False, "CANONICAL_BINDING_INVALID")
    controllers = observation["controllers"]
    require(isinstance(controllers, dict) and set(controllers) == {"python", "splash"},
            "EXACT_TWO_CONTROLLERS_REQUIRED")
    for item in controllers.values(): process_identity(item)
    python, splash = controllers["python"], controllers["splash"]
    require(python["pid"] != splash["pid"] and python["parentPid"] == splash["pid"]
            and int(splash["createdFileTime"]) < int(python["createdFileTime"]),
            "CONTROLLER_RELATIONSHIP_INVALID")
    validate_passive_obligations(observation["passiveObligations"], controllers)
    facts = observation["facts"]
    expected = {
        "latestCanonicalAttempt": True, "canonicalPrelaunchValidated": True,
        "readFromRetainedHandles": True, "sourceAndNamespacePinsHeld": True,
        "exactSourceOwnedArguments": True, "retainedControllerHandles": True,
        "bothControllersAlive": True, "allRecordedChildrenRetired": True,
        "unknownDescendantsAbsent": True, "passiveObligationsAuthenticated": True,
        "gameAbsent": True, "proxyRestored": True,
        "starterOperationIdle": True, "captureMarkersAbsent": True,
        "launchRequested": False, "captureAttempted": False, "saveLoadedConfirmed": False,
        "gameIdentityPresent": False, "activeChildPresent": False,
    }
    require(isinstance(facts, dict) and set(facts) == set(expected)
            and all(facts[name] is value for name, value in expected.items()), "PRELAUNCH_FACTS_UNPROVEN")
    evidence = observation["rawEvidence"]
    require(isinstance(evidence, dict) and set(evidence) == {"outer", "starter", "startStdout", "lock"},
            "RAW_EVIDENCE_INCOMPLETE")
    for name, hash_name in (("outer", "outerSha256"), ("starter", "starterSha256"),
                            ("startStdout", "startStdoutSha256"), ("lock", "lockSha256")):
        try:
            raw = base64.b64decode(evidence[name], validate=True)
        except (ValueError, TypeError) as error:
            raise Held("RAW_EVIDENCE_ENCODING_INVALID") from error
        require(digest(raw) == observation[hash_name], "RAW_EVIDENCE_CHANGED")
    canonical(observation)


@dataclass(frozen=True)
class Inspection:
    snapshot: bytes
    sha256: str
    observed_at: float

    def report(self):
        return {"schema": PLAN_SCHEMA, "snapshotSha256": self.sha256,
                "inspectionOnly": True, "executionAuthorized": False,
                "nativeCaptureProven": False, "gamePerformanceMeasured": False,
                "snapshot": json.loads(self.snapshot)}


class Host(Protocol):
    """Mandatory canonical integration ports; no fallback/default effect methods.

    See HOST-CONTRACT.txt. Host itself must be qualified exact-source code, not
    deserialized user data. Objects passed to native methods retain OS handles.
    """
    def monotonic(self) -> float: ...
    def inspection(self): ...  # context manager: read pins + query/sync handles
    def observe_latest(self, retained) -> dict: ...
    def admit_apply(self, action, inspection, operator_intent): ...
    def exclusion(self, grant, inspection): ...
    def close_exclusion(self, retained): ...
    def preserve_snapshot_new(self, retained, inspection, grant): ...
    def quiesce_splash(self, retained, grant): ...
    def verify_quiescence(self, retained, quiescence, grant): ...
    def assert_accounted_descendants_and_no_runtime(self, retained, obligations, phase): ...
    def retire_splash(self, retained, quiescence, grant): ...
    def retire_python(self, retained, grant): ...
    def wait_exact_exit(self, retained, role, milliseconds): ...
    def wait_passive_exit(self, retained, role, milliseconds): ...
    def verify_inputs_unchanged(self, retained, inspection): ...
    def record_result_new(self, retained, record): ...
    def retain_uncertain(self, retained, quiescence, record): ...


def inspect(host: Host) -> Inspection:
    # No approval/quiescence/termination/cleanup method is invoked here.
    with host.inspection() as retained:
        first = host.observe_latest(retained)
        validate_observation(first)
        second = host.observe_latest(retained)
        validate_observation(second)
        require(canonical(first) == canonical(second), "INSPECTION_DRIFT")
        raw = canonical(first)
        return Inspection(raw, digest(raw), host.monotonic())


def exit_observation(value, expected):
    require(isinstance(value, dict) and set(value) == {
        "identity", "signaled", "exitCode", "observedByRetainedHandle"}, "EXIT_OBSERVATION_INVALID")
    require(value["identity"] == expected and value["signaled"] is True
            and value["observedByRetainedHandle"] is True
            and type(value["exitCode"]) is int and 0 <= value["exitCode"] <= 0xFFFFFFFF,
            "EXACT_CONTROLLER_EXIT_UNPROVEN")


def passive_exit_observation(value, expected):
    require(type(value) is dict and set(value) == {"identity", "signaled", "exitCode",
            "observedByRetainedHandle", "queryAccessOnly", "hostAppliedProcessEffects", "exitCauseAttributed"},
            "PASSIVE_EXIT_OBSERVATION_INVALID")
    require(value["queryAccessOnly"] is True and value["hostAppliedProcessEffects"] is False
            and value["exitCauseAttributed"] is False, "PASSIVE_EFFECT_OR_EXIT_UNPROVEN")
    exit_observation({key: value[key] for key in ("identity", "signaled", "exitCode", "observedByRetainedHandle")}, expected)


def base_result(plan, inspection, authority_binding):
    return {"schema": RECEIPT_SCHEMA, "scope": "exceptional-prelaunch-controller-retirement",
            "attemptId": plan["attemptId"], "runId": plan["runId"],
            "starterSessionId": plan["starterSessionId"], "snapshotSha256": inspection.sha256,
            "sourceClosureSha256": plan["sourceClosureSha256"],
            "oldSourceClosureSha256": plan["oldSourceClosureSha256"],
            "operatorIntentBindingSha256": authority_binding,
            "lockSha256": plan["lockSha256"], "lockOwner": plan["lockOwner"],
            "outerSha256": plan["outerSha256"], "starterSha256": plan["starterSha256"],
            "controllers": plan["controllers"], "exits": {},
            "adoptedBaselineSha256": plan["adoptedBaselineSha256"],
            "passiveObligations": plan["passiveObligations"], "passiveExits": {},
            "state": "HELD", "originalOutcome": plan["outcome"],
            "ordinaryCleanupReceipt": False, "gameExitObserved": False,
            "normalExitProven": False, "nativeCaptureProven": False,
            "captureAuthority": False, "lockReleased": False, "journalRewritten": False,
            "reconciliationRequired": True}


def read_inspection(inspection):
    require(isinstance(inspection, Inspection) and type(inspection.snapshot) is bytes
            and len(inspection.snapshot) <= MAX_SNAPSHOT
            and digest(inspection.snapshot) == inspection.sha256, "INSPECTION_INVALID")
    require(type(inspection.observed_at) in (int, float)
            and math.isfinite(inspection.observed_at), "INSPECTION_CLOCK_INVALID")
    try:
        plan = json.loads(inspection.snapshot)
    except (ValueError, UnicodeError) as error:
        raise Held("INSPECTION_JSON_INVALID") from error
    validate_observation(plan)
    require(canonical(plan) == inspection.snapshot, "INSPECTION_NOT_CANONICAL")
    return plan


def apply(host: Host, inspection: Inspection, operator_intent):
    """Called only by an existing authenticated canonical host action.

    There is deliberately no --apply CLI, JSON approval flag or public PID
    selector. Missing qualified host ports raise before effects. Applying is a
    distinct operation from read-only inspection and grants no subsequent launch.
    """
    plan = read_inspection(inspection)
    require(not _HELD_RECOVERIES, "EXISTING_RECOVERY_CUSTODY_HELD")
    age = host.monotonic() - inspection.observed_at
    require(0 <= age <= MAX_AGE_SECONDS, "INSPECTION_EXPIRED")
    # admit_apply MUST verify real source/review/operator intent and qualification
    # of exclusion, parent quiescence, retained-handle retirement AND canonical
    # dead-owner receipt consumption. A caller-provided approved:true is invalid.
    admission = host.admit_apply(ACTION, inspection, operator_intent)
    require(isinstance(admission, tuple) and len(admission) == 2
            and admission[0] is not None and hex_value(admission[1]), "QUALIFIED_HOST_GRANT_REQUIRED")
    grant, authority_binding = admission
    result = base_result(plan, inspection, authority_binding)
    retained = host.exclusion(grant, inspection)
    custody_started = False
    complete = False
    quiescence = None
    try:
        current = host.observe_latest(retained)
        validate_observation(current)
        require(canonical(current) == inspection.snapshot, "APPLY_SNAPSHOT_DRIFT")
        try:
            # Even snapshot creation can succeed before its flush/ack raises.
            # Treat every reservation failure as uncertain, retaining this same
            # transaction. Only the host can later prove that no write occurred.
            custody_started = True
            # This must be durable BEFORE any process effect. A reservation
            # failure never reaches quiescence or either retirement call.
            host.preserve_snapshot_new(retained, inspection, grant)
            quiescence = host.quiesce_splash(retained, grant)
            host.verify_quiescence(retained, quiescence, grant)
            current = host.observe_latest(retained)
            validate_observation(current)
            require(canonical(current) == inspection.snapshot, "QUIESCED_SNAPSHOT_DRIFT")
            host.assert_accounted_descendants_and_no_runtime(retained, plan["passiveObligations"], "BEFORE_CONTROLLERS")
            host.verify_inputs_unchanged(retained, inspection)
            host.retire_splash(retained, quiescence, grant)
            exited = host.wait_exact_exit(retained, "splash", 5000)
            exit_observation(exited, plan["controllers"]["splash"])
            result["exits"]["splash"] = exited
            # Keep Python's journal write barrier and all source/namespace pins.
            # Its EOF path cannot dispatch another child past that barrier.
            host.assert_accounted_descendants_and_no_runtime(retained, plan["passiveObligations"], "BETWEEN_CONTROLLERS")
            host.verify_inputs_unchanged(retained, inspection)
            host.retire_python(retained, grant)
            exited = host.wait_exact_exit(retained, "python", 5000)
            exit_observation(exited, plan["controllers"]["python"])
            result["exits"]["python"] = exited
            host.assert_accounted_descendants_and_no_runtime(retained, plan["passiveObligations"], "AFTER_CONTROLLERS")
            # Only observe natural exits on query/synchronization handles. These
            # instances are retained dependencies, not owned termination targets.
            # Timeout, extra clients or uncertainty holds the original transaction.
            for role in PASSIVE_ROLES:
                exited = host.wait_passive_exit(retained, role, 5000)
                passive_exit_observation(exited, plan["passiveObligations"][role]["identity"])
                result["passiveExits"][role] = exited
            host.assert_accounted_descendants_and_no_runtime(retained, plan["passiveObligations"], "ALL_EXITS_OBSERVED")
            host.verify_inputs_unchanged(retained, inspection)
            result["state"] = "EXACT_CONTROLLERS_AND_PASSIVE_OBLIGATIONS_EXITED_LOCK_PRESERVED"
            result["nextAction"] = "CANONICAL_CLEANUP_ONLY_RECONCILIATION_REQUIRED"
            host.record_result_new(retained, result)
            # NEVER release/unlink/rewrite the operator lock or failed journal.
            # Canonical Journal consumes this distinct receipt in a later step.
            complete = True
            return result
        except BaseException as error:
            result["state"] = "RECOVERY_UNCERTAIN_CUSTODY_HELD"
            result["errorType"] = type(error).__name__
            result["nextAction"] = "RECONCILE_SAME_RECOVERY_NO_AUTOMATIC_RETRY"
            if custody_started:
                # Transfer retained guards to host custody before context exit.
                # This method must also survive receipt-write failure. Failure
                # cannot let exclusion.__exit__ silently release the barrier.
                _HELD_RECOVERIES[inspection.sha256] = (host, retained, quiescence, grant, result)
                host.retain_uncertain(retained, quiescence, result)
            raise
    finally:
        if not custody_started or complete:
            try:
                host.close_exclusion(retained)
            except BaseException:
                _HELD_RECOVERIES[inspection.sha256] = (host, retained, quiescence, grant, result)
                raise


def validate_exit_receipt(receipt, inspection, authenticated_receipt_sha256):
    """Pure predicate for the canonical cleanup-only dead-owner transition.

    Caller must independently authenticate the result from its qualified host,
    recheck both live native handles/process identities and the unchanged lock,
    and own canonical reconciliation exclusion. Matching JSON is not authority.
    """
    require(digest(canonical(receipt)) == authenticated_receipt_sha256, "RECEIPT_BYTES_CHANGED")
    plan = read_inspection(inspection)
    require(hex_value(receipt.get("operatorIntentBindingSha256")), "RECEIPT_INTENT_UNBOUND")
    expected = base_result(plan, inspection, receipt["operatorIntentBindingSha256"])
    expected.update(state="EXACT_CONTROLLERS_AND_PASSIVE_OBLIGATIONS_EXITED_LOCK_PRESERVED",
                    nextAction="CANONICAL_CLEANUP_ONLY_RECONCILIATION_REQUIRED")
    require(isinstance(receipt.get("exits"), dict) and set(receipt["exits"]) == {"python", "splash"},
            "BOTH_EXITS_REQUIRED")
    for role in ("python", "splash"):
        exit_observation(receipt["exits"][role], plan["controllers"][role])
    expected["exits"] = receipt["exits"]
    require(type(receipt.get("passiveExits")) is dict and set(receipt["passiveExits"]) == set(PASSIVE_ROLES),
            "ALL_PASSIVE_EXITS_REQUIRED")
    for role in PASSIVE_ROLES:
        passive_exit_observation(receipt["passiveExits"][role], plan["passiveObligations"][role]["identity"])
    expected["passiveExits"] = receipt["passiveExits"]
    require(canonical(receipt) == canonical(expected), "RECEIPT_SEMANTICS_CHANGED")
    return {"scope": "cleanup-only", "attemptId": plan["attemptId"],
            "lockSha256": plan["lockSha256"], "snapshotSha256": inspection.sha256,
            "adoptedBaselineSha256": plan["adoptedBaselineSha256"],
            "passiveObligationsSha256": digest(canonical(plan["passiveObligations"])),
            "allPassiveExitsRequired": True,
            "freshLaunchAllowed": False, "normalExitProven": False}


if __name__ == "__main__":
    # This source artifact has no independently admitted executable host route.
    # Direct invocation defaults to a read-only capability/status response.
    print(json.dumps({"schema": PLAN_SCHEMA, "mode": "inspect-only",
                      "state": "QUALIFIED_CANONICAL_HOST_REQUIRED",
                      "executionAuthorized": False, "mutationPerformed": False}))
