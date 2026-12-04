"""Disposable in-memory host model only. No native handles/processes/files."""
import base64
import copy
from contextlib import contextmanager
import unittest

import importlib.util
from pathlib import Path
import sys
_spec = importlib.util.spec_from_file_location("prelaunch_recovery_v2", Path(__file__).with_name("prelaunch_recovery_v2.py"))
recovery = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = recovery
_spec.loader.exec_module(recovery)


def observation():
    raw = {"outer": b"fixture failed outer", "starter": b"fixture starter",
           "startStdout": b"fixture returned start", "lock": b"fixture original lock"}
    python = {"pid": 101, "createdFileTime": "200", "image": "C:/fixture/python.exe",
              "imageSha256": "1" * 64, "argvSha256": "2" * 64, "parentPid": 100}
    splash = {"pid": 100, "createdFileTime": "100", "image": "C:/fixture/powershell.exe",
              "imageSha256": "3" * 64, "argvSha256": "4" * 64, "parentPid": 90}
    result = {
        "schema": recovery.PLAN_SCHEMA, "attemptId": "0001-" + "a" * 32, "runId": "a" * 32,
        "starterSessionId": "b" * 32, "lockOwner": "c" * 32,
        "historySha256": "5" * 64, "sourceClosureSha256": "6" * 64,
        "oldSourceClosureSha256": "7" * 64, "outcome": "BLOCKED_BEFORE_PROBE",
        "controllers": {"python": python, "splash": splash},
        "adoptedBaselineSha256": "d" * 64,
        "passiveObligations": {},
        "rawEvidence": {name: base64.b64encode(value).decode("ascii") for name, value in raw.items()},
        "facts": {name: True for name in (
            "latestCanonicalAttempt", "canonicalPrelaunchValidated", "readFromRetainedHandles",
            "sourceAndNamespacePinsHeld", "exactSourceOwnedArguments", "retainedControllerHandles",
            "bothControllersAlive", "allRecordedChildrenRetired", "unknownDescendantsAbsent", "passiveObligationsAuthenticated",
            "gameAbsent", "proxyRestored", "starterOperationIdle", "captureMarkersAbsent")},
    }
    result["facts"].update({name: False for name in ("launchRequested", "captureAttempted",
        "saveLoadedConfirmed", "gameIdentityPresent", "activeChildPresent")})
    for name, hash_name in (("outer", "outerSha256"), ("starter", "starterSha256"),
                            ("startStdout", "startStdoutSha256"), ("lock", "lockSha256")):
        result[hash_name] = recovery.digest(raw[name])
    result["binding"] = {"schema": "stephanos.starfield-prelaunch-ownership.v1", "scope": "cleanup-only",
        "sessionId": result["starterSessionId"], "startStdoutSha256": result["startStdoutSha256"],
        "gameLaunchProven": False, "captureAuthority": False}
    for role, parent, pid, born in (("splashConsole", splash, 102, "150"), ("pythonConsole", python, 103, "250")):
        result["passiveObligations"][role] = {"kind": recovery.PASSIVE_KIND,
            "identity": {"pid": pid, "createdFileTime": born, "image": recovery.CONHOST_IMAGE,
                "imageSha256": "e" * 64, "argvSha256": "f" * 64, "parentPid": parent["pid"]},
            "imageObject": {"volumeSerial": 1, "fileId": 2},
            "ownershipProven": False, "consoleAssociationProven": False,
            "allowedEffect": "WAIT_FOR_NATURAL_EXIT", "accessMask": 0x101000}
    return result


class FakeHost:
    """Not a qualification receipt or native implementation."""
    def __init__(self):
        self.value = observation()
        self.calls = []
        self.clock = 10.0
        self.fail = None
        self.qualified = False
        self.retained = object()
        self.grant = object()
        self.token = object()
        self.durable_snapshot = None
        self.result = None
        self.exits = set()
        self.closed = False
        self.on_observe = None

    def step(self, name):
        self.calls.append(name)
        if self.fail == name: raise recovery.Held("Synthetic failure: " + name)

    def monotonic(self): return self.clock

    @contextmanager
    def inspection(self):
        self.step("inspection")
        try: yield self.retained
        finally: self.step("inspection_closed")

    def observe_latest(self, retained):
        if retained is not self.retained: raise AssertionError("Foreign guard")
        self.step("observe")
        if self.on_observe: self.on_observe(self)
        return copy.deepcopy(self.value)

    def admit_apply(self, action, inspection, operator_intent):
        self.step("admit")
        if action != recovery.ACTION or not self.qualified or operator_intent != "fixture-only-intent":
            raise recovery.Held("No qualified canonical host grant")
        return self.grant, "8" * 64

    def exclusion(self, grant, inspection):
        self.step("exclusion")
        if grant is not self.grant: raise AssertionError("Foreign grant")
        return self.retained

    def close_exclusion(self, retained):
        self.step("close_exclusion")
        self.closed = True

    def preserve_snapshot_new(self, retained, inspection, grant):
        self.step("snapshot_new")
        if self.durable_snapshot is not None: raise recovery.Held("One-shot snapshot exists")
        self.durable_snapshot = inspection.snapshot

    def quiesce_splash(self, retained, grant):
        self.step("quiesce")
        return self.token

    def verify_quiescence(self, retained, token, grant):
        self.step("verify_quiescence")
        if token is not self.token: raise recovery.Held("No retained quiescence token")

    def assert_accounted_descendants_and_no_runtime(self, retained, obligations, phase):
        if obligations != self.value["passiveObligations"]: raise recovery.Held("Changed obligation")
        self.step("idle_" + phase)
    def verify_inputs_unchanged(self, retained, inspection): self.step("unchanged")
    def retire_splash(self, retained, quiescence, grant): self.step("retire_splash")
    def retire_python(self, retained, grant): self.step("retire_python")

    def wait_exact_exit(self, retained, role, milliseconds):
        self.step("wait_" + role)
        if milliseconds != 5000: raise AssertionError("Unbounded wait")
        self.exits.add(role)
        return {"identity": copy.deepcopy(self.value["controllers"][role]), "signaled": True,
                "exitCode": 0x53545052, "observedByRetainedHandle": True}

    def record_result_new(self, retained, record):
        self.step("result_new")
        self.result = copy.deepcopy(record)

    def wait_passive_exit(self, retained, role, milliseconds):
        self.step("wait_" + role)
        if milliseconds != 5000: raise AssertionError("Unbounded wait")
        return {"identity": copy.deepcopy(self.value["passiveObligations"][role]["identity"]),
            "signaled": True, "exitCode": 0, "observedByRetainedHandle": True,
            "queryAccessOnly": True, "hostAppliedProcessEffects": False, "exitCauseAttributed": False}

    def retain_uncertain(self, retained, token, record):
        self.step("retain_uncertain")
        self.result = copy.deepcopy(record)


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.assertFalse(recovery._HELD_RECOVERIES)
        # Clearing fixture-only references is not a production recovery API.
        self.addCleanup(recovery._HELD_RECOVERIES.clear)
        self.host = FakeHost()
        self.inspection = recovery.inspect(self.host)
        self.host.calls.clear()

    def run_apply(self):
        self.host.qualified = True
        return recovery.apply(self.host, self.inspection, "fixture-only-intent")

    def test_inspection_is_not_authority(self):
        report = self.inspection.report()
        self.assertFalse(report["executionAuthorized"])
        self.assertFalse(report["nativeCaptureProven"])
        self.assertFalse(report["gamePerformanceMeasured"])
        self.assertEqual(report["snapshotSha256"], recovery.digest(self.inspection.snapshot))

    def test_default_host_refuses_apply_before_effects(self):
        with self.assertRaises(recovery.Held):
            recovery.apply(self.host, self.inspection, {"approved": True})
        self.assertEqual(self.host.calls, ["admit"])

    def test_host_qualification_still_requires_bound_intent(self):
        self.host.qualified = True
        with self.assertRaises(recovery.Held): recovery.apply(self.host, self.inspection, "foreign")
        self.assertEqual(self.host.calls, ["admit"])

    def test_source_plan_and_pid_drift_before_effects(self):
        for field in ("sourceClosureSha256", "oldSourceClosureSha256", "historySha256", "lockSha256"):
            host = FakeHost(); host.qualified = True
            host.value[field] = "9" * 64
            with self.subTest(field=field), self.assertRaises(recovery.Held):
                recovery.apply(host, self.inspection, "fixture-only-intent")
            self.assertNotIn("quiesce", host.calls)
            self.assertTrue(host.closed)

    def test_changed_birth_is_not_same_pid(self):
        self.host.value["controllers"]["python"]["createdFileTime"] = "300"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("quiesce", self.host.calls)

    def test_missing_or_wrong_typed_fact_holds(self):
        for name, valid in observation()["facts"].items():
            for value in (None, not valid, int(valid), str(valid)):
                changed = observation(); changed["facts"][name] = value
                with self.subTest(name=name, value=value), self.assertRaises(recovery.Held):
                    recovery.validate_observation(changed)

    def test_identity_and_scope_substitutions(self):
        cases = [("attemptId", "../../outside"), ("attemptId", "0033-" + "a" * 32),
                 ("runId", "d" * 32), ("starterSessionId", "invalid"),
                 ("outcome", "CAPTURE_PASSED"), ("lockOwner", True)]
        for key, value in cases:
            changed = observation(); changed[key] = value
            with self.subTest(key=key), self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_wrong_parent_relationship(self):
        changed = observation(); changed["controllers"]["python"]["parentPid"] = 999
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_raw_evidence_corruption(self):
        changed = observation(); changed["rawEvidence"]["outer"] = base64.b64encode(b"forged").decode()
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_stale_future_nan_clocks(self):
        for value in (-200, 200, float("nan"), float("inf"), True):
            stale = recovery.Inspection(self.inspection.snapshot, self.inspection.sha256, value)
            with self.subTest(value=value), self.assertRaises(recovery.Held):
                recovery.apply(self.host, stale, "fixture-only-intent")
        self.assertEqual(self.host.calls, [])

    def test_noncanonical_snapshot_refused(self):
        raw = self.inspection.snapshot + b" "
        changed = recovery.Inspection(raw, recovery.digest(raw), 10.0)
        with self.assertRaises(recovery.Held): recovery.apply(self.host, changed, "fixture-only-intent")
        self.assertEqual(self.host.calls, [])

    def test_happy_model_order_and_truth(self):
        result = self.run_apply()
        expected = ["admit", "exclusion", "observe", "snapshot_new", "quiesce", "verify_quiescence",
                    "observe", "idle_BEFORE_CONTROLLERS", "unchanged", "retire_splash", "wait_splash", "idle_BETWEEN_CONTROLLERS", "unchanged",
                    "retire_python", "wait_python", "idle_AFTER_CONTROLLERS", "wait_splashConsole", "wait_pythonConsole",
                    "idle_ALL_EXITS_OBSERVED", "unchanged", "result_new", "close_exclusion"]
        self.assertEqual(self.host.calls, expected)
        self.assertEqual(result["state"], "EXACT_CONTROLLERS_AND_PASSIVE_OBLIGATIONS_EXITED_LOCK_PRESERVED")
        self.assertEqual(result["originalOutcome"], "BLOCKED_BEFORE_PROBE")
        for key in ("lockReleased", "journalRewritten", "ordinaryCleanupReceipt", "gameExitObserved",
                    "normalExitProven", "nativeCaptureProven", "captureAuthority"):
            self.assertIs(result[key], False)
        self.assertFalse(recovery._HELD_RECOVERIES)

    def test_every_effect_failure_retains_graph_and_blocks_retry(self):
        steps = ("quiesce", "verify_quiescence", "idle_BEFORE_CONTROLLERS", "unchanged", "retire_splash", "wait_splash",
                 "idle_BETWEEN_CONTROLLERS", "retire_python", "wait_python", "idle_AFTER_CONTROLLERS",
                 "wait_splashConsole", "wait_pythonConsole", "idle_ALL_EXITS_OBSERVED", "result_new")
        for step in steps:
            with self.subTest(step=step):
                recovery._HELD_RECOVERIES.clear()
                host = FakeHost(); host.qualified = True; host.fail = step
                with self.assertRaises(recovery.Held): recovery.apply(host, self.inspection, "fixture-only-intent")
                self.assertFalse(host.closed)
                self.assertIn(self.inspection.sha256, recovery._HELD_RECOVERIES)
                with self.assertRaises(recovery.Held): recovery.apply(FakeHost(), self.inspection, "fixture-only-intent")
                if step in ("quiesce", "verify_quiescence", "idle_BEFORE_CONTROLLERS", "unchanged", "retire_splash", "wait_splash", "idle_BETWEEN_CONTROLLERS"):
                    self.assertNotIn("retire_python", host.calls)

    def test_receipt_store_failure_cannot_drop_pins(self):
        self.host.fail = "result_new"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertEqual(self.host.exits, {"splash", "python"})
        self.assertFalse(self.host.closed)
        self.assertIs(recovery._HELD_RECOVERIES[self.inspection.sha256][1], self.host.retained)

    def test_exclusion_close_failure_retains_graph_and_blocks_retry(self):
        self.host.fail = "close_exclusion"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertEqual(self.host.exits, {"splash", "python"})
        self.assertFalse(self.host.closed)
        held = recovery._HELD_RECOVERIES[self.inspection.sha256]
        self.assertIs(held[0], self.host)
        self.assertIs(held[1], self.host.retained)
        with self.assertRaises(recovery.Held): self.run_apply()

    def test_quiesced_snapshot_drift_retains_without_retirement(self):
        def drift_when_quiesced(host):
            if "quiesce" in host.calls:
                host.value["controllers"]["splash"]["argvSha256"] = "f" * 64
        self.host.on_observe = drift_when_quiesced
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("retire_splash", self.host.calls)
        self.assertNotIn("retire_python", self.host.calls)
        self.assertFalse(self.host.closed)
        self.assertIn(self.inspection.sha256, recovery._HELD_RECOVERIES)

    def test_uncertain_reporting_failure_also_retains_graph(self):
        def failed_quiesce(*_args): raise recovery.Held("uncertain partial attach")
        self.host.quiesce_splash = failed_quiesce
        self.host.fail = "retain_uncertain"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertFalse(self.host.closed)
        self.assertIn(self.inspection.sha256, recovery._HELD_RECOVERIES)

    def test_snapshot_write_failure_precedes_effects(self):
        self.host.fail = "snapshot_new"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("quiesce", self.host.calls)
        self.assertFalse(self.host.closed)
        self.assertIn(self.inspection.sha256, recovery._HELD_RECOVERIES)

    def test_snapshot_created_then_ack_failure_retains_same_reservation(self):
        create = self.host.preserve_snapshot_new
        def create_then_fail(*args):
            create(*args)
            raise OSError("Synthetic flush or acknowledgement failure")
        self.host.preserve_snapshot_new = create_then_fail
        with self.assertRaises(OSError): self.run_apply()
        self.assertEqual(self.host.durable_snapshot, self.inspection.snapshot)
        self.assertNotIn("quiesce", self.host.calls)
        self.assertNotIn("retire_splash", self.host.calls)
        self.assertNotIn("retire_python", self.host.calls)
        self.assertFalse(self.host.closed)
        held = recovery._HELD_RECOVERIES[self.inspection.sha256]
        self.assertIs(held[0], self.host)
        self.assertIs(held[1], self.host.retained)
        self.assertEqual(held[4]["state"], "RECOVERY_UNCERTAIN_CUSTODY_HELD")
        prior_calls = list(self.host.calls)
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertEqual(self.host.calls, prior_calls)

    def test_snapshot_failure_and_reporting_failure_still_retain_graph(self):
        def create_then_fail(*_args):
            self.host.durable_snapshot = self.inspection.snapshot
            raise OSError("Synthetic uncertain reservation")
        self.host.preserve_snapshot_new = create_then_fail
        self.host.fail = "retain_uncertain"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertFalse(self.host.closed)
        self.assertNotIn("quiesce", self.host.calls)
        self.assertIs(recovery._HELD_RECOVERIES[self.inspection.sha256][1], self.host.retained)

    def test_snapshot_is_one_shot(self):
        self.run_apply()
        self.host.calls.clear()
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("quiesce", self.host.calls)

    def test_wrong_exit_identity_keeps_python_alive(self):
        original = self.host.wait_exact_exit
        def wrong(*args):
            value = original(*args)
            value["identity"]["createdFileTime"] = "999"
            return value
        self.host.wait_exact_exit = wrong
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("retire_python", self.host.calls)
        self.assertFalse(self.host.closed)

    def test_unsigned_timeout_is_not_an_exit(self):
        self.host.wait_exact_exit = lambda *_: {"identity": self.host.value["controllers"]["splash"],
            "signaled": False, "exitCode": 259, "observedByRetainedHandle": True}
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("retire_python", self.host.calls)

    def test_receipt_is_cleanup_only(self):
        result = self.run_apply()
        accepted = recovery.validate_exit_receipt(result, self.inspection, recovery.digest(recovery.canonical(result)))
        self.assertEqual(accepted["scope"], "cleanup-only")
        self.assertFalse(accepted["freshLaunchAllowed"])

    def test_changed_receipt_cannot_expand_authority(self):
        original = self.run_apply()
        for key, value in (("normalExitProven", True), ("nativeCaptureProven", True), ("lockReleased", True),
                           ("journalRewritten", True), ("state", "CLEANUP_COMPLETE"), ("extra", "authority")):
            changed = copy.deepcopy(original); changed[key] = value
            with self.subTest(key=key), self.assertRaises(recovery.Held):
                recovery.validate_exit_receipt(changed, self.inspection, recovery.digest(recovery.canonical(changed)))

    def test_partial_exit_receipt_not_consumable(self):
        result = self.run_apply(); del result["exits"]["python"]
        with self.assertRaises(recovery.Held):
            recovery.validate_exit_receipt(result, self.inspection, recovery.digest(recovery.canonical(result)))

    def test_passive_obligation_fields_cannot_expand_effects(self):
        changes = (("ownershipProven", True), ("consoleAssociationProven", True), ("accessMask", 0x101001),
                   ("allowedEffect", "TERMINATE"), ("kind", "IGNORE_CONHOST"))
        for key, value in changes:
            changed = observation(); changed["passiveObligations"]["splashConsole"][key] = value
            with self.subTest(key=key), self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_passive_identity_parent_image_and_duplicates_refuse(self):
        for key, value in (("parentPid", 999), ("createdFileTime", "99"), ("pid", 101),
                           ("image", "C:/elsewhere/conhost.exe"), ("imageSha256", "0" * 64)):
            changed = observation(); changed["passiveObligations"]["splashConsole"]["identity"][key] = value
            with self.subTest(key=key), self.assertRaises(recovery.Held): recovery.validate_observation(changed)
        changed = observation(); changed["passiveObligations"]["pythonConsole"]["identity"]["pid"] = 102
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_passive_file_object_or_missing_baseline_refuse(self):
        changed = observation(); changed["passiveObligations"]["pythonConsole"]["imageObject"]["fileId"] = 3
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)
        changed = observation(); del changed["adoptedBaselineSha256"]
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_live_or_missing_passive_exit_holds_after_controllers(self):
        original = self.host.wait_passive_exit
        def still_alive(*args):
            value = original(*args); value["signaled"] = False; value["exitCode"] = 259
            return value
        self.host.wait_passive_exit = still_alive
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertEqual(self.host.exits, {"splash", "python"})
        self.assertFalse(self.host.closed)
        self.assertNotIn("result_new", self.host.calls)
        self.assertIn(self.inspection.sha256, recovery._HELD_RECOVERIES)

    def test_passive_exit_changed_birth_is_not_same_instance(self):
        original = self.host.wait_passive_exit
        def reused(*args):
            value = original(*args); value["identity"]["createdFileTime"] = "999"
            return value
        self.host.wait_passive_exit = reused
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertFalse(self.host.closed)

    def test_unknown_new_descendant_between_controllers_holds_before_python(self):
        self.host.fail = "idle_BETWEEN_CONTROLLERS"
        with self.assertRaises(recovery.Held): self.run_apply()
        self.assertNotIn("retire_python", self.host.calls)
        self.assertFalse(self.host.closed)

    def test_partial_or_forged_passive_receipts_cannot_reconcile(self):
        result = self.run_apply()
        variants = []
        changed = copy.deepcopy(result); del changed["passiveExits"]["pythonConsole"]; variants.append(changed)
        for key, value in (("signaled", False), ("queryAccessOnly", False), ("hostAppliedProcessEffects", True), ("exitCauseAttributed", True)):
            changed = copy.deepcopy(result); changed["passiveExits"]["pythonConsole"][key] = value; variants.append(changed)
        changed = copy.deepcopy(result); changed["adoptedBaselineSha256"] = "0" * 64; variants.append(changed)
        for changed in variants:
            with self.subTest(changed=changed["passiveExits"]), self.assertRaises(recovery.Held):
                recovery.validate_exit_receipt(changed, self.inspection, recovery.digest(recovery.canonical(changed)))

    def test_old_v1_shape_cannot_hide_support_obligations(self):
        changed = observation(); changed["schema"] = "stephanos.starfield-prelaunch-recovery-plan.v1"
        del changed["passiveObligations"]; del changed["adoptedBaselineSha256"]
        with self.assertRaises(recovery.Held): recovery.validate_observation(changed)

    def test_exit_code_259_requires_signal_even_for_passive_process(self):
        original = self.host.wait_passive_exit
        def signaled_259(*args):
            value = original(*args); value["exitCode"] = 259
            return value
        self.host.wait_passive_exit = signaled_259
        result = self.run_apply()
        self.assertEqual(result["passiveExits"]["pythonConsole"]["exitCode"], 259)


if __name__ == "__main__":
    unittest.main()
