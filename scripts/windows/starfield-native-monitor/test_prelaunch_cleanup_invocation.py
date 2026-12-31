"""Actual _run journal sequencing with synthetic retained-process identities.

Popen and native identity queries are replaced; no game or native helper runs.
The production dispatch, binding validator, journal and starter finish run here.
"""
import copy
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest import mock

import test_prelaunch_ownership as fixture
m, helper, custody, paired, ATTEMPT = fixture.m, fixture.helper, fixture.custody, fixture.paired, fixture.ATTEMPT


class CleanupInvocation(unittest.TestCase):
    call = staticmethod(fixture.PrelaunchFixture.call)

    def setUp(self):
        fixture.PrelaunchFixture.setUp(self)
        self.starter['events'] = []
        self.receipt = helper.summary(self.starter, self)
        self.start_raw = m.json_bytes(self.receipt)
        self.outer['starterStartReceipt'] = copy.deepcopy(self.receipt)
        self.outer['childCalls'][0]['stdoutSha256'] = m.sha256(self.start_raw)
        self.directory.parent.parent.mkdir(exist_ok=True)
        m.SOURCE.mkdir()
        self.identities = {'parent': {'pid': os.getpid(), 'createdFileTime': '134400000000000000'},
                           'child': {'pid': os.getpid() + 1000000, 'createdFileTime': '134400000000000001'}}
        self.current_hash = m.sha256(Path(m.__file__).read_bytes())
        self.outer.update(runnerSha256='7e2e4aa7ddbe1ce1473fa69b8714c94d6b6e303182491fecf9d0b93c4946598b',
            stage='CLEANUP_REQUIRED', outcome='BLOCKED_BEFORE_PROBE', events=[], cleanupComplete=False,
            operatorLockOwner='e' * 32, windowProcessId=41,
            recoveryOwner={'scope': 'cleanup-only', 'runId': self.outer['runId'], 'owner': 'f' * 32,
                           'pid': os.getpid(), 'runnerSha256': self.current_hash})
        self.journal = m.Journal(self.directory)
        self.journal.dll_sha256 = custody.PAIRED_DLL_SHA256
        self.journal.lock = m.RUN_DIRECTORY / 'operator.lock'
        self.journal.token = m.json_bytes({'owner': 'f' * 32, 'pid': os.getpid()})
        self.journal.lock.write_bytes(self.journal.token)
        self.journal.state = self.outer
        self.journal.save(new=True)
        self.path.write_bytes(m.json_bytes(self.starter))
        (self.directory / self.outer['childCalls'][0]['stdout']).write_bytes(self.start_raw)
        self.model = SimpleNamespace(custody_snapshot=mock.Mock(return_value={}), validate_predecessor=mock.Mock(),
            repeated_attempt_snapshot=mock.Mock(return_value=()),
            validate_repeated_chain=mock.Mock(return_value=(ATTEMPT, {})),
            read_prelaunch_ownership=custody.read_prelaunch_ownership,
            cleanup_invocation_projection=custody.cleanup_invocation_projection,
            CleanupInvocationPending=custody.CleanupInvocationPending)
        proxy = self.root / 'proxy.dll'
        proxy.write_bytes(b'synthetic proxy')
        for name, value in (('PROXY', proxy), ('HELD', self.root / 'held.dll'), ('PROXY_HASH', m.sha256(proxy.read_bytes()))):
            patch = mock.patch.object(helper, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.actions = object.__new__(m.WindowsActions)
        self.actions.journal = self.journal
        self.actions.children = {}
        self.actions.runner_path = Path(m.__file__)
        self.actions.custody, self.actions.helper_module = custody, helper
        self.effects, self.early_waits, self.spawned = [], [], []

    def admit(self, action, call_id, argv_hash, identities=None):
        with mock.patch.object(paired.os, 'getppid', return_value=self.identities['parent']['pid']):
            return paired.child_owner(m, helper, self.model, m.reviewed_runner_hashes(), action, ATTEMPT,
                call_id, identities or self.identities, argv_hash)

    def dispatch(self, action, *, fail_ack=False):
        test = self
        class Child:
            def __init__(self, argv, **arguments):
                self.pid, self._handle, self.returncode = test.identities['child']['pid'], 19, None
                self.argv_hash = m.sha256(m.json_bytes(argv))
                self.call_id = argv[-1]
                self.output = Path(arguments['stdout'].name)
                test.spawned.append(self)
                # Popen has returned a process while the durable journal still
                # says INTENT. This exact child must have zero starter effects.
                with test.assertRaises(custody.CleanupInvocationPending):
                    test.admit(action, self.call_id, self.argv_hash)
                test.early_waits.append(action)

            def poll(self):
                if self.returncode is None:
                    test.admit(action, self.call_id, self.argv_hash)
                    test.effects.append(action)
                    _, _, store_type = paired.classes(m, helper, custody, m.reviewed_runner_hashes(), ATTEMPT)
                    store = store_type()
                    if action == 'finish':
                        host = SimpleNamespace(games=lambda: [], proxy_state=lambda: 'restored')
                        result = helper.summary(helper.finish(store, host), store)
                    else:
                        result = {'session': helper.summary(store.load(), store), 'operationLockPresent': False,
                                  'games': [], 'proxyState': 'restored'}
                    self.output.write_bytes(m.json_bytes(result))
                    self.returncode = 0
                return self.returncode

        original_save = self.journal.save
        def save(*args, **kwargs):
            if fail_ack and self.outer['childCalls'][-1]['state'] == 'RUNNING':
                self.journal.write_uncertain = True
                raise OSError('Synthetic parent acknowledgement write failure')
            return original_save(*args, **kwargs)
        with mock.patch.object(m.subprocess, 'Popen', Child), mock.patch.object(m, 'native_process_birth',
            side_effect=lambda handle=None: copy.deepcopy(self.identities['parent' if handle is None else 'child'])), \
            mock.patch.object(self.journal, 'save', side_effect=save):
            return self.actions._run(action, [m.sys.executable, '-I', '-S', '-B', str(self.actions.runner_path),
                '--paired-helper', action, '--paired-attempt', ATTEMPT], 1, prelaunch_cleanup=True)

    def pending_row(self, action='status'):
        call_id = '9' * 32
        row = {'id': call_id, 'role': action, 'state': 'RUNNING',
            'pid': self.identities['child']['pid'], 'createdFileTime': self.identities['child']['createdFileTime'],
            'invocationSchema': 'stephanos.starfield-prelaunch-cleanup-call.v1',
            'parentPid': self.identities['parent']['pid'], 'parentCreatedFileTime': self.identities['parent']['createdFileTime'],
            'argvSha256': 'a' * 64, 'sourceSha256': self.current_hash,
            'stdout': action + '-' + call_id + '.stdout.txt', 'stderr': action + '-' + call_id + '.stderr.txt'}
        self.outer['childCalls'].append(row)
        self.outer['activeChild'] = row.copy()
        self.journal.save()
        return row

    def test_dispatch_waits_for_identity_then_finish_and_terminal_status_work(self):
        self.dispatch('status')
        self.actions.bind_prelaunch_starter()
        finished = self.dispatch('finish')
        self.outer.update(cleanupReceipt=finished, cleanupComplete=True)
        self.journal.save()
        self.assertEqual(self.dispatch('status')['session']['stage'], 'PRELAUNCH_ABORT_PROXY_RESTORED')
        self.assertEqual(self.effects, ['status', 'finish', 'status'])
        self.assertEqual(self.early_waits, self.effects)
        self.assertEqual(self.outer['outcome'], 'BLOCKED_BEFORE_PROBE')
        self.assertFalse(self.outer['captureAttempted'])
        with self.assertRaises(m.Blocked):
            self.dispatch('finish')

    def test_parent_ack_failure_has_no_starter_effect_and_child_times_out(self):
        with self.assertRaises(OSError):
            self.dispatch('status', fail_ack=True)
        child = self.spawned[-1]
        clock = SimpleNamespace(monotonic=mock.Mock(side_effect=[0.0, 6.0]), sleep=mock.Mock())
        with mock.patch.object(m, 'time', clock), mock.patch.object(paired.os, 'getppid', return_value=os.getpid()), self.assertRaises(m.Blocked):
            paired.await_cleanup_owner(m, helper, self.model, m.reviewed_runner_hashes(), 'status', ATTEMPT,
                child.call_id, self.identities, child.argv_hash)
        self.assertEqual(self.effects, [])
        self.assertTrue(self.journal.write_uncertain)
        self.assertEqual(m.strict_json(self.path.read_bytes())['stage'], 'START_FAILED_BEFORE_LAUNCH_PROXY_RESTORED')

    def test_changed_call_binding_never_admits(self):
        original = copy.deepcopy(self.outer)
        changes = {'id': '8' * 32, 'role': 'finish', 'pid': 9999, 'createdFileTime': '134400000000000009',
            'parentPid': 9999, 'parentCreatedFileTime': '134400000000000009', 'argvSha256': 'b' * 64,
            'sourceSha256': 'b' * 64, 'state': 'RETURNED', 'stdout': 'other.stdout.txt'}
        for field, value in changes.items():
            self.outer.clear(); self.outer.update(copy.deepcopy(original))
            row = self.pending_row()
            row[field] = value
            self.outer['activeChild'] = row.copy()
            self.journal.save()
            with self.subTest(field=field), self.assertRaises((custody.CustodyError, m.Blocked)):
                self.admit('status', '9' * 32, 'a' * 64)

    def test_duplicate_process_cannot_consume_same_call(self):
        self.pending_row()
        duplicate = copy.deepcopy(self.identities)
        duplicate['child']['createdFileTime'] = '134400000000000002'
        with self.assertRaises(custody.CustodyError):
            self.admit('status', '9' * 32, 'a' * 64, duplicate)

    def test_second_unresolved_child_and_mismatched_active_row_are_held(self):
        row = self.pending_row()
        self.outer['childCalls'].insert(-1, {**row, 'id': '8' * 32})
        self.journal.save()
        with self.assertRaises(custody.CustodyError):
            self.admit('status', '9' * 32, 'a' * 64)
        self.outer['childCalls'].pop(-2)
        self.outer['activeChild'] = None
        self.journal.save()
        with self.assertRaises(custody.CustodyError):
            self.admit('status', '9' * 32, 'a' * 64)

    def test_premature_terminal_or_missing_actual_finish_does_not_admit(self):
        self.pending_row()
        self.outer['cleanupComplete'] = True
        self.journal.save()
        with self.assertRaises(custody.CustodyError):
            self.admit('status', '9' * 32, 'a' * 64)

    def test_parent_exit_while_waiting_never_admits(self):
        row = self.pending_row()
        row.update(state='INTENT')
        row.pop('pid'); row.pop('createdFileTime')
        self.outer['activeChild'] = None
        self.journal.save()
        reader = mock.Mock(side_effect=[copy.deepcopy(self.identities), m.Blocked('Synthetic parent exited')])
        clock = SimpleNamespace(monotonic=lambda: 0.0, sleep=mock.Mock())
        with mock.patch.object(m, 'time', clock), mock.patch.object(paired.os, 'getppid', return_value=os.getpid()), self.assertRaises(m.Blocked):
            paired.await_cleanup_owner(m, helper, self.model, m.reviewed_runner_hashes(), 'status', ATTEMPT,
                '9' * 32, self.identities, 'a' * 64, identity_reader=reader)
        self.assertEqual(reader.call_count, 2)
        self.assertEqual(self.effects, [])

    def test_altered_returned_finish_is_rejected_before_another_dispatch(self):
        self.dispatch('status')
        self.actions.bind_prelaunch_starter()
        finished = self.dispatch('finish')
        self.outer.update(cleanupReceipt=finished, cleanupComplete=True)
        self.journal.save()
        (self.directory / self.outer['childCalls'][-1]['stdout']).write_bytes(b'{}')
        with self.assertRaises(m.Blocked):
            self.dispatch('status')
        self.assertEqual(self.effects, ['status', 'finish'])

    def test_duplicate_call_id_and_changed_lock_are_rejected(self):
        row = self.pending_row()
        self.outer['childCalls'].insert(-1, copy.deepcopy(row))
        self.journal.save()
        with self.assertRaises(custody.CustodyError):
            self.admit('status', '9' * 32, 'a' * 64)
        self.outer['childCalls'].pop(-2)
        self.journal.save()
        self.journal.lock.write_bytes(m.json_bytes({'owner': '2' * 32, 'pid': os.getpid()}))
        with self.assertRaises(m.Blocked):
            self.admit('status', '9' * 32, 'a' * 64)


if __name__ == '__main__':
    unittest.main()
