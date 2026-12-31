"""Canonical Journal transition tests; synthetic host, temporary files only.

These tests do not qualify native exclusion, deletion, exit or authentication.
The adapter's separate tests cover its complete receipt validator. Here its
verdict is injected to exercise the actual Journal's ownership/failure behavior.
"""
import base64
import copy
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import test_prelaunch_ownership as ownership
ATTEMPT, m, helper, custody, paired = (ownership.ATTEMPT, ownership.m, ownership.helper, ownership.custody, ownership.paired)


class Reconciliation(unittest.TestCase):
    call = staticmethod(ownership.PrelaunchFixture.call)

    def setUp(self):
        ownership.PrelaunchFixture.setUp(self)
        m._HELD_PRELAUNCH_RECONCILIATIONS.clear()
        self.addCleanup(m._HELD_PRELAUNCH_RECONCILIATIONS.clear)
        self.outer.update(stage='CLEANUP_REQUIRED', outcome='BLOCKED_BEFORE_PROBE',
            error='Preserved initial failure', operatorLockOwner='e' * 32, windowProcessId=412,
            runnerSha256='7e2e4aa7ddbe1ce1473fa69b8714c94d6b6e303182491fecf9d0b93c4946598b')
        self.old_lock = m.json_bytes({'owner': 'e' * 32, 'pid': 412, 'utc': 'original'})
        self.raw = {'outer': m.json_bytes(self.outer), 'starter': m.json_bytes(self.starter),
                    'startStdout': self.start_raw, 'lock': self.old_lock}
        self.outer_path = self.directory / 'session.json'
        self.lock_path = m.RUN_DIRECTORY / 'operator.lock'
        self.marker_path = m.RUN_DIRECTORY / 'prelaunch-reconciliation.json'
        self.outer_path.write_bytes(self.raw['outer'])
        self.path.write_bytes(self.raw['starter'])
        self.lock_path.write_bytes(self.old_lock)
        self.plan = {'attemptId': ATTEMPT, 'runId': self.outer['runId'], 'lockOwner': 'e' * 32,
            'controllers': {'python': {'pid': 412}},
            'rawEvidence': {key: base64.b64encode(value).decode('ascii') for key, value in self.raw.items()}}
        self.inspection = SimpleNamespace(sha256='a' * 64)
        self.receipt = {'syntheticAuthenticatedRetirement': True, 'exactExitedControllers': [412, 413]}
        self.binding = {'scope': 'cleanup-only', 'attemptId': ATTEMPT,
                        'freshLaunchAllowed': False, 'normalExitProven': False}
        self.recovery = SimpleNamespace(read_inspection=lambda unused: copy.deepcopy(self.plan),
            validate_exit_receipt=lambda receipt, inspection, digest: copy.deepcopy(self.binding))
        journal_type, _, _ = paired.classes(m, helper, custody, m.reviewed_runner_hashes(), ATTEMPT)
        self.journal = journal_type()
        fixture = self

        class Host:
            def __init__(self):
                self.calls, self.fail, self.compete = [], None, False
                self.closed, self.retained, self.reserved, self.committed = False, False, None, None
            def call(self, name):
                self.calls.append(name)
                if self.fail == name:
                    raise OSError('Synthetic ' + name + ' failure')
            def reconciliation_exclusion(self, inspection, receipt):
                self.call('exclude')
                return self
            def authenticate_retirement_result(self, retained, inspection, receipt):
                self.call('authenticate')
                if receipt != fixture.receipt:
                    raise m.Blocked('Untrusted receipt')
                return m.sha256(m.json_bytes(receipt))
            def verify_reconciliation_environment(self, retained, inspection):
                self.call('verify')
            def read_reconciliation_inputs(self, retained):
                self.call('read')
                return {**fixture.raw, 'outer': fixture.outer_path.read_bytes(),
                        'starter': fixture.path.read_bytes(), 'lock': fixture.lock_path.read_bytes()}
            def reserve_reconciliation_new(self, retained, transition, token):
                self.reserved = copy.deepcopy(transition)  # Model write-before-ack failure.
                fixture.marker_path.write_bytes(m.json_bytes(transition))
                self.call('reserve')
            def verify_reconciliation_marker(self, retained, transition):
                self.call('marker')
                fixture.assertEqual(fixture.marker_path.read_bytes(), m.json_bytes(transition))
            def remove_exact_dead_lock(self, retained, raw):
                self.call('remove')
                fixture.assertEqual(fixture.lock_path.read_bytes(), raw)
                fixture.lock_path.unlink()  # TEST ONLY; production requires retained native handle.
                self.call('remove-ack')
                if self.compete:
                    fixture.lock_path.write_bytes(b'synthetic competing owner')
            def verify_replacement_lock(self, retained, token):
                self.call('replacement')
                fixture.assertEqual(fixture.lock_path.read_bytes(), token)
            def begin_cleanup_journal_write(self, retained, original):
                self.call('journal-handoff')
                fixture.assertEqual(fixture.outer_path.read_bytes(), original)
            def pin_cleanup_journal_result(self, retained, expected_digest):
                self.call('journal-repin')
                fixture.assertEqual(m.sha256(fixture.outer_path.read_bytes()), expected_digest)
            def commit_reconciliation_new(self, retained, transition):
                self.committed = copy.deepcopy(transition)
                self.call('commit')
            def remove_consumed_reconciliation_marker(self, retained, transition):
                self.call('consume-marker')
                fixture.assertEqual(fixture.marker_path.read_bytes(), m.json_bytes(transition))
                fixture.marker_path.unlink()  # TEST ONLY fixed temporary marker.
            def retain_reconciliation(self, retained, inspection, token):
                self.retained = True
                self.call('retain')
            def close_reconciliation(self, retained):
                self.call('close')
                self.closed = True
        self.host = Host()

    def apply(self, receipt=None):
        return self.journal.reconcile_prelaunch_owner(self.recovery, self.host, self.inspection,
            self.receipt if receipt is None else receipt)

    def assert_held(self):
        self.assertTrue(self.journal.write_uncertain)
        self.assertIsNotNone(self.journal.reconciliation_custody)
        self.assertIn(self.inspection.sha256, m._HELD_PRELAUNCH_RECONCILIATIONS)
        before = self.lock_path.read_bytes() if self.lock_path.exists() else None
        self.journal.release()
        self.assertEqual(self.lock_path.read_bytes() if self.lock_path.exists() else None, before)
        with self.assertRaises(m.Blocked):
            self.journal.acquire()
        actions = object.__new__(m.WindowsActions)
        actions.journal = self.journal
        with mock.patch.object(m.subprocess, 'Popen') as launch, self.assertRaises(m.Blocked):
            actions._run('finish', [], 1)
        launch.assert_not_called()

    def test_reconciliation_preserves_failed_truth_and_reopens_cleanup_only(self):
        self.assertEqual(self.apply(), self.binding)
        self.assertTrue(self.host.closed)
        self.assertFalse(self.journal.acquire())
        self.assertEqual(self.journal.state['outcome'], 'BLOCKED_BEFORE_PROBE')
        self.assertEqual(self.journal.state['error'], self.outer['error'])
        self.assertIsNone(self.journal.state['starterSessionId'])
        self.assertFalse(self.journal.state['captureAttempted'])
        self.assertEqual(self.host.committed['newOuterSha256'], m.sha256(self.outer_path.read_bytes()))
        self.assertEqual(self.host.committed['newLockSha256'], m.sha256(self.lock_path.read_bytes()))
        self.assertEqual(self.journal.state['recoveryOwner']['scope'], 'cleanup-only')
        with self.assertRaises(m.Blocked):
            self.journal.acquire()  # One pickup only, not reusable fresh admission.

    def test_untrusted_receipt_changes_no_original_files(self):
        with self.assertRaises(m.Blocked):
            self.apply({'syntheticAuthenticatedRetirement': False})
        self.assertEqual(self.outer_path.read_bytes(), self.raw['outer'])
        self.assertEqual(self.lock_path.read_bytes(), self.old_lock)
        self.assertTrue(self.host.closed)
        self.assertNotIn('reserve', self.host.calls)

    def test_changed_evidence_is_not_adopted(self):
        self.outer_path.write_bytes(m.json_bytes({**self.outer, 'process': {'unknown': True}}))
        with self.assertRaises(m.Blocked):
            self.apply()
        self.assertEqual(self.lock_path.read_bytes(), self.old_lock)
        self.assertNotIn('reserve', self.host.calls)

    def test_another_journal_namespace_cannot_reclaim_lock(self):
        self.journal.path = self.directory / 'foreign.json'
        with self.assertRaises(m.Blocked):
            self.apply()
        self.assertEqual(self.host.calls, [])

    def fail_after_reservation(self, phase):
        self.host.fail = phase
        with self.assertRaises(OSError):
            self.apply()
        self.assert_held()

    def test_partial_reservation_write_retains_custody(self):
        self.fail_after_reservation('reserve')
        self.assertEqual(self.lock_path.read_bytes(), self.old_lock)
        self.assertNotIn('remove', self.host.calls)

    def test_uncertain_old_lock_deletion_retains_transaction(self):
        self.fail_after_reservation('remove')
        self.assertEqual(self.outer_path.read_bytes(), self.raw['outer'])

    def test_lost_lock_race_never_rewrites_journal_or_deletes_winner(self):
        self.host.compete = True
        with self.assertRaises(m.Blocked):
            self.apply()
        self.assert_held()
        self.assertIsNone(self.journal.token)
        self.assertEqual(self.lock_path.read_bytes(), b'synthetic competing owner')
        self.assertEqual(self.outer_path.read_bytes(), self.raw['outer'])

    def test_replacement_verification_failure_retains_new_token(self):
        self.fail_after_reservation('replacement')
        self.assertIsNotNone(self.journal.token)
        self.assertEqual(self.outer_path.read_bytes(), self.raw['outer'])

    def test_failed_consumption_ack_holds_even_after_state_write(self):
        self.fail_after_reservation('commit')
        self.assertEqual(self.journal.state['outcome'], 'BLOCKED_BEFORE_PROBE')
        self.assertFalse(self.journal.reconciled_open_pending)

    def test_failed_exclusion_release_retains_graph(self):
        self.fail_after_reservation('close')

    def test_changed_post_commit_state_blocks_pickup(self):
        self.apply()
        self.outer_path.write_bytes(b'{}')
        with self.assertRaises(m.Blocked):
            self.journal.acquire()
        self.assertTrue(self.journal.write_uncertain)

    def test_pickup_read_exception_preserves_replacement_lock(self):
        self.apply()
        original_reader = m.bounded_bytes
        def unavailable(path, maximum):
            if path == self.outer_path:
                raise PermissionError('Synthetic unreadable journal')
            return original_reader(path, maximum)
        token = self.lock_path.read_bytes()
        with mock.patch.object(m, 'bounded_bytes', side_effect=unavailable), self.assertRaises(PermissionError):
            self.journal.acquire()
        self.assertTrue(self.journal.write_uncertain)
        self.journal.release()
        self.assertEqual(self.lock_path.read_bytes(), token)

    def test_second_journal_cannot_acquire_after_uncertain_deletion(self):
        self.fail_after_reservation('remove-ack')
        self.assertFalse(self.lock_path.exists())
        other = m.Journal(self.directory)
        other.lock = self.lock_path
        with self.assertRaises(m.Blocked):
            other.acquire_lock()
        self.assertFalse(self.lock_path.exists())

    def test_durable_marker_holds_a_separate_process_without_in_memory_graph(self):
        self.fail_after_reservation('remove-ack')
        m._HELD_PRELAUNCH_RECONCILIATIONS.clear()  # Model a new process.
        other = m.Journal(self.directory)
        other.lock = self.lock_path
        with self.assertRaises(m.Blocked):
            other.acquire_lock()
        actions = object.__new__(m.WindowsActions)
        actions.journal = other
        with self.assertRaises(m.Blocked):
            actions._run('finish', [], 1)
        self.assertFalse(self.lock_path.exists())

    def test_journal_handoff_failure_does_not_rewrite_original(self):
        self.fail_after_reservation('journal-handoff')
        self.assertEqual(self.outer_path.read_bytes(), self.raw['outer'])

    def test_result_repin_failure_keeps_token_and_marker(self):
        self.fail_after_reservation('journal-repin')
        self.assertTrue(self.marker_path.exists())

    def test_consumed_marker_failure_keeps_shared_hold(self):
        self.fail_after_reservation('consume-marker')
        self.assertTrue(self.marker_path.exists())


if __name__ == '__main__':
    import unittest
    unittest.main()
