"""Actual v2 validator + canonical Journal, temporary-file modeled host only.

No native APIs or actual owner paths are used. The source-derived fixture patches
all journal paths into its newly created temporary directory before any writes.
This proves adapter/consumer interoperability, not host authentication or native
dead-owner deletion/exclusion qualification.
"""
import base64
import copy
import sys
from pathlib import Path
import unittest

HERE = Path(__file__).parent
MONITOR = HERE.parent
sys.path.insert(0, str(MONITOR))
sys.path.insert(0, str(HERE))
import test_prelaunch_reconciliation as original
import test_prelaunch_recovery_v2 as model
recovery = model.recovery


class Composition(unittest.TestCase):
    call = staticmethod(original.ownership.PrelaunchFixture.call)

    def setUp(self):
        original.Reconciliation.setUp(self)
        self.assertFalse(recovery._HELD_RECOVERIES)
        self.addCleanup(recovery._HELD_RECOVERIES.clear)
        plan = model.observation()
        plan.update(attemptId=original.ATTEMPT, runId=self.outer["runId"],
            starterSessionId=self.starter["sessionId"], lockOwner=self.outer["operatorLockOwner"],
            rawEvidence={key: base64.b64encode(raw).decode("ascii") for key, raw in self.raw.items()})
        for key, field in (("outer", "outerSha256"), ("starter", "starterSha256"),
                           ("startStdout", "startStdoutSha256"), ("lock", "lockSha256")):
            plan[field] = recovery.digest(self.raw[key])
        plan["binding"] = original.custody.validate_prelaunch_ownership(original.m, original.helper,
            self.outer, self.starter, self.start_raw)
        plan["controllers"]["python"].update(pid=412, parentPid=411)
        plan["controllers"]["splash"].update(pid=411)
        plan["passiveObligations"]["splashConsole"]["identity"].update(pid=413, parentPid=411)
        plan["passiveObligations"]["pythonConsole"]["identity"].update(pid=414, parentPid=412)
        adapter_host = model.FakeHost()
        adapter_host.value, adapter_host.qualified = plan, True
        self.inspection = recovery.inspect(adapter_host)
        self.receipt = recovery.apply(adapter_host, self.inspection, "fixture-only-intent")
        self.plan, self.recovery = plan, recovery
        self.binding = recovery.validate_exit_receipt(self.receipt, self.inspection,
            recovery.digest(recovery.canonical(self.receipt)))
        def authenticate_v2(_retained, _inspection, receipt):
            self.host.call("authenticate")
            if receipt != self.receipt: raise original.m.Blocked("Untrusted model receipt")
            # Adapter receipts use their own exact canonical wire bytes, not the
            # Journal's pretty-printed JSON representation used by the v1 fake.
            return recovery.digest(recovery.canonical(receipt))
        self.host.authenticate_retirement_result = authenticate_v2

    def apply(self):
        return original.Reconciliation.apply(self)

    def test_complete_v2_receipt_reaches_cleanup_only_canonical_state(self):
        result = self.apply()
        self.assertTrue(result["allPassiveExitsRequired"])
        self.assertEqual(result["adoptedBaselineSha256"], self.plan["adoptedBaselineSha256"])
        self.assertEqual(result["passiveObligationsSha256"], recovery.digest(recovery.canonical(self.plan["passiveObligations"])))
        self.assertFalse(self.journal.acquire())
        self.assertEqual(self.journal.state["outcome"], "BLOCKED_BEFORE_PROBE")
        self.assertFalse(self.journal.state["captureAttempted"])
        self.assertEqual(self.journal.state["recoveryOwner"]["scope"], "cleanup-only")
        self.assertTrue(self.host.committed)

    def test_missing_passive_exit_cannot_reach_reservation_or_delete(self):
        del self.receipt["passiveExits"]["pythonConsole"]
        with self.assertRaisesRegex(recovery.Held, "ALL_PASSIVE_EXITS_REQUIRED"): self.apply()
        self.assertNotIn("reserve", self.host.calls)
        self.assertNotIn("remove", self.host.calls)
        self.assertEqual(self.lock_path.read_bytes(), self.old_lock)
        self.assertEqual(self.outer_path.read_bytes(), self.raw["outer"])

    def test_claimed_parent_exit_cannot_substitute_for_passive_signal(self):
        self.receipt["passiveExits"]["pythonConsole"].update(signaled=False, exitCode=259)
        with self.assertRaisesRegex(recovery.Held, "EXACT_CONTROLLER_EXIT_UNPROVEN"): self.apply()
        self.assertNotIn("remove", self.host.calls)

    def test_host_fresh_support_uncertainty_blocks_complete_old_receipt(self):
        # The receipt predicate is necessary but not sufficient: the actual host
        # must independently recheck the retained exits/environment here.
        self.host.fail = "verify"
        with self.assertRaises(OSError): self.apply()
        self.assertNotIn("reserve", self.host.calls)
        self.assertEqual(self.lock_path.read_bytes(), self.old_lock)

    def test_v1_schema_cannot_hide_passive_exits_in_actual_consumer(self):
        self.receipt["schema"] = "stephanos.starfield-prelaunch-controller-exit.v1"
        del self.receipt["passiveExits"]
        with self.assertRaises(recovery.Held): self.apply()
        self.assertNotIn("remove", self.host.calls)

    def test_partial_consumption_retains_same_marker_and_replacement(self):
        self.host.fail = "commit"
        with self.assertRaises(OSError): self.apply()
        original.Reconciliation.assert_held(self)
        self.assertTrue(self.marker_path.exists())
        self.assertEqual(self.journal.state["outcome"], "BLOCKED_BEFORE_PROBE")


if __name__ == "__main__": unittest.main()
