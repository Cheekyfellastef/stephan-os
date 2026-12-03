"""Never-launched custody regressions. Fake processes; no Windows/game calls."""
import copy
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from types import SimpleNamespace

import test_run_native_eye_output_monitor as fixtures
import start_native_eye_output_session as helper
import monitor_session_custody as custody
import paired_session_adapter as paired

m = fixtures.m
sys.modules[m.__name__] = m
ATTEMPT = '0001-' + 'b' * 32


class PrelaunchFixture(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for name, value in (('SOURCE', self.root / 'original'), ('RUN_DIRECTORY', self.root / 'monitor')):
            patch = mock.patch.object(m, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        self.directory = m.RUN_DIRECTORY / custody.PAIRED_PROFILE / 'attempts' / ATTEMPT
        self.directory.mkdir(parents=True)
        self.path = self.directory / 'starter.json'
        self.starter = {'schema': helper.SCHEMA, 'workspace': str(m.WORKSPACE),
            'sessionId': fixtures.SESSION_ID, 'sessionProfile': custody.PAIRED_PROFILE,
            'attemptId': ATTEMPT, 'stage': 'START_FAILED_BEFORE_LAUNCH_PROXY_RESTORED',
            'createdUtc': '2026-12-03T20:42:46Z', 'updatedUtc': '2026-12-03T20:42:47Z',
            'launchRequested': False, 'process': None, 'injected': False,
            'captureAttempted': False, 'saveLoadedConfirmed': False, 'headsetNeeded': False,
            'handoffSha256': m.HANDOFF_SHA256, 'reviewedDllSha256': custody.PAIRED_DLL_SHA256,
            'sourceArchiveSha256': helper.ARCHIVE_HASH, 'verification': {'fixtureOnly': True},
            'error': 'Synthetic prelaunch helper failure'}
        self.receipt = helper.summary(self.starter, self)
        self.start_raw = m.json_bytes(self.receipt)
        self.outer = {'schema': m.SCHEMA, 'workspace': str(m.WORKSPACE),
            'runId': 'b' * 32, 'sessionProfile': custody.PAIRED_PROFILE, 'attemptId': ATTEMPT,
            'handoffSha256': m.HANDOFF_SHA256, 'reviewedDllSha256': custody.PAIRED_DLL_SHA256,
            'captureAttempted': False, 'saveLoadedConfirmed': False, 'process': None,
            'activeChild': None, 'starterSessionId': None, 'starterStartReceipt': copy.deepcopy(self.receipt),
            'childCalls': [self.call('start', 'c' * 32, self.start_raw, 2)]}

    @staticmethod
    def call(role, identifier, raw, return_code=0):
        return {'id': identifier, 'role': role, 'state': 'RETURNED', 'returnCode': return_code,
                'stdout': role + '-' + identifier + '.stdout.txt', 'stdoutSha256': m.sha256(raw)}

    def validate(self, finish=None):
        return custody.validate_prelaunch_ownership(m, helper, self.outer, self.starter, self.start_raw, finish)

    def complete(self):
        self.outer['starterSessionId'] = fixtures.SESSION_ID
        self.starter.update(stage='PRELAUNCH_ABORT_PROXY_RESTORED', proxyRestored=True)
        self.outer['cleanupReceipt'] = helper.summary(self.starter, self)
        raw = m.json_bytes(self.outer['cleanupReceipt'])
        self.outer['childCalls'].append(self.call('finish', 'd' * 32, raw))
        return raw

    def test_exact_failed_return_binds_cleanup_without_readiness(self):
        binding = self.validate()
        self.assertEqual(binding['scope'], 'cleanup-only')
        self.assertFalse(binding['gameLaunchProven'])
        self.assertFalse(binding['captureAuthority'])
        with self.assertRaises(m.Blocked):
            m.waiting_receipt(self.receipt, custody.PAIRED_DLL_SHA256)

    def test_authentic_prelaunch_finish_proves_retirement_not_game_exit(self):
        before = self.validate()
        self.assertEqual(self.validate(self.complete()), before)
        self.assertIsNot(self.outer['cleanupReceipt'].get('normalExitProven'), True)

    def test_missing_or_altered_identity_cannot_bind(self):
        cases = [('sessionId', 'e' * 32), ('workspace', 'foreign'), ('schema', 'foreign'),
                 ('sessionProfile', 'legacy'), ('attemptId', '0002-' + 'b' * 32),
                 ('handoffSha256', '0' * 64), ('sourceArchiveSha256', '0' * 64),
                 ('reviewedDllSha256', m.DLL_SHA256), ('createdUtc', 'changed')]
        for field, value in cases:
            with self.subTest(field=field), mock.patch.dict(self.starter, {field: value}):
                with self.assertRaises(custody.CustodyError):
                    self.validate()
        for field, value in [('statePath', str(self.root / 'foreign.json')),
                             ('sessionProfile', 'legacy'), ('sessionId', 'e' * 32)]:
            changed = {**self.receipt, field: value}
            raw = m.json_bytes(changed)
            with self.subTest(field=field), mock.patch.dict(self.outer,
                starterStartReceipt=changed, childCalls=[self.call('start', 'c' * 32, raw, 2)]):
                with self.assertRaises(custody.CustodyError):
                    custody.validate_prelaunch_ownership(m, helper, self.outer, self.starter, raw)

    def test_dispatch_boolean_and_unknown_game_fail_closed(self):
        for field in ('launchRequested', 'injected', 'captureAttempted', 'saveLoadedConfirmed'):
            for value in (True, 0, None, 'false'):
                with self.subTest(field=field, value=value), mock.patch.dict(self.starter, {field: value}):
                    with self.assertRaises(custody.CustodyError):
                        self.validate()
        with mock.patch.dict(self.starter, process=fixtures.PROCESS):
            with self.assertRaises(custody.CustodyError):
                self.validate()

    def test_ambiguous_pending_or_replaced_child_is_not_custody(self):
        original = copy.deepcopy(self.outer['childCalls'])
        for field, value in [('state', 'RUNNING'), ('returnCode', True), ('stdoutSha256', '0' * 64),
                             ('stdout', '../other'), ('id', 'invalid'), ('role', 'load')]:
            self.outer['childCalls'] = copy.deepcopy(original)
            self.outer['childCalls'][0][field] = value
            with self.subTest(field=field), self.assertRaises(custody.CustodyError):
                self.validate()
        self.outer['childCalls'] = original + copy.deepcopy(original)
        with self.assertRaises(custody.CustodyError):
            self.validate()
        self.outer['childCalls'] = original
        self.outer['activeChild'] = original[0]
        with self.assertRaises(custody.CustodyError):
            self.validate()

    def test_finish_must_be_actual_return_and_cannot_claim_normal_exit(self):
        raw = self.complete()
        self.outer['childCalls'][-1]['stdoutSha256'] = '0' * 64
        with self.assertRaises(custody.CustodyError):
            self.validate(raw)
        self.outer['childCalls'][-1]['stdoutSha256'] = m.sha256(raw)
        for field in ('normalExitProven', 'gameExitObserved'):
            with mock.patch.dict(self.starter, {field: True}):
                with self.assertRaises(custody.CustodyError):
                    self.validate(raw)

    def controller(self):
        fixture = self
        proxy = self.root / 'proxy.dll'
        proxy.write_bytes(b'fixture proxy; never a game file')
        for name, value in (('PROXY', proxy), ('HELD', self.root / 'held.dll'),
                            ('PROXY_HASH', m.sha256(proxy.read_bytes()))):
            patch = mock.patch.object(helper, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        journal = m.Journal(self.directory)
        journal.dll_sha256 = custody.PAIRED_DLL_SHA256
        journal.new_fields = lambda: {'sessionProfile': custody.PAIRED_PROFILE,
                                      'attemptId': ATTEMPT, 'runId': 'b' * 32}
        class Host(fixtures.FakeHost):
            bind_prelaunch_starter = m.WindowsActions.bind_prelaunch_starter
            prelaunch_ownership = m.WindowsActions.prelaunch_ownership
            def helper(self, action):
                self.calls.append(action)
                if action == 'status':
                    return copy.deepcopy(self.status)
                if action == 'start':
                    fixture.path.write_bytes(m.json_bytes(fixture.starter))
                    raw = fixture.start_raw
                    self.journal.state['childCalls'].append(fixture.call('start', 'c' * 32, raw, 2))
                elif action == 'finish':
                    fixture.starter.update(stage='PRELAUNCH_ABORT_PROXY_RESTORED', proxyRestored=True)
                    fixture.path.write_bytes(m.json_bytes(fixture.starter))
                    raw = m.json_bytes(helper.summary(fixture.starter, fixture))
                    self.journal.state['childCalls'].append(fixture.call('finish', 'd' * 32, raw))
                else:
                    raise AssertionError('No runtime action belongs in this fixture: ' + action)
                row = self.journal.state['childCalls'][-1]
                (self.journal.directory / row['stdout']).write_bytes(raw)
                self.status = {'session': m.strict_json(raw), 'operationLockPresent': False,
                               'games': [], 'proxyState': 'restored'}
                return copy.deepcopy(self.status['session'])
        host = Host(journal)
        host.helper_module, host.custody = helper, custody
        self.addCleanup(journal.release)
        return m.Monitor(journal, host), host

    def test_controller_authenticates_failed_start_before_cleanup(self):
        monitor, host = self.controller()
        with self.assertRaises(m.Blocked) as caught:
            monitor.prepare()
        self.assertEqual(monitor.state['starterSessionId'], fixtures.SESSION_ID)
        self.assertEqual(monitor.fail(caught.exception), 'done')
        self.assertTrue(monitor.state['cleanupComplete'])
        self.assertEqual(host.retirement_observation()['reason'], 'AUTHENTICATED_NEVER_LAUNCHED_STARTER_RETIRED')
        self.assertEqual(host.calls.count('start'), 1)
        self.assertEqual(host.calls.count('finish'), 1)
        self.assertNotIn('load', host.calls)
        self.assertFalse(monitor.confirmation_available)
        self.assertFalse(monitor.state['captureAttempted'])
        self.assertIsNot(monitor.state['cleanupReceipt'].get('normalExitProven'), True)
        with self.assertRaises(m.Blocked):
            monitor.confirm_save_loaded()

    def test_cleanup_recovers_missing_binding_only_from_own_returned_bytes(self):
        monitor, host = self.controller()
        monitor.journal.acquire()
        returned = host.helper('start')
        monitor.state['starterStartReceipt'] = returned
        monitor.state['error'] = 'Original failed attempt remains failed'
        monitor.journal.save()
        self.assertEqual(monitor.finish(), 'done')
        self.assertEqual(monitor.state['error'], 'Original failed attempt remains failed')
        self.assertEqual(host.calls.count('start'), 1)
        self.assertTrue(host.retirement_observation()['retired'])
        self.assertFalse(monitor.confirmation_available)

    def test_changed_returned_bytes_keep_cleanup_and_retirement_held(self):
        monitor, host = self.controller()
        monitor.journal.acquire()
        monitor.state['starterStartReceipt'] = host.helper('start')
        monitor.journal.save()
        (self.directory / ('start-' + 'c' * 32 + '.stdout.txt')).write_bytes(b'{}')
        self.assertEqual(monitor.finish(), 'cleanup')
        self.assertFalse(host.retirement_observation()['retired'])
        self.assertNotIn('finish', host.calls)
        self.assertIsNone(monitor.state['starterSessionId'])

    def test_historical_child_requires_current_cleanup_owner_and_authentic_prelaunch(self):
        current_hash = m.sha256(Path(m.__file__).read_bytes())
        historical_hash = '7e2e4aa7ddbe1ce1473fa69b8714c94d6b6e303182491fecf9d0b93c4946598b'
        self.outer.update(runnerSha256=historical_hash, operatorLockOwner='a' * 32,
                          windowProcessId=41)
        lock = {'owner': 'f' * 32, 'pid': os.getppid()}
        self.outer['recoveryOwner'] = {'scope': 'cleanup-only', 'runId': self.outer['runId'],
            'runnerSha256': current_hash, **lock}
        model = SimpleNamespace(custody_snapshot=mock.Mock(return_value={}),
            validate_predecessor=mock.Mock(), repeated_attempt_snapshot=mock.Mock(return_value=()),
            validate_repeated_chain=mock.Mock(return_value=(ATTEMPT, {})),
            read_prelaunch_ownership=custody.read_prelaunch_ownership,
            cleanup_invocation_projection=custody.cleanup_invocation_projection)
        self.path.write_bytes(m.json_bytes(self.starter))
        (m.RUN_DIRECTORY / 'operator.lock').write_bytes(m.json_bytes(lock))
        output_path = self.directory / self.outer['childCalls'][0]['stdout']
        output_path.write_bytes(self.start_raw)
        def observe(action):
            identities = {'parent': {'pid': os.getppid(), 'createdFileTime': '134400000000000000'},
                          'child': {'pid': os.getpid(), 'createdFileTime': '134400000000000001'}}
            call_id = '9' * 32
            call = {'id': call_id, 'role': action, 'state': 'RUNNING', 'pid': os.getpid(),
                'createdFileTime': identities['child']['createdFileTime'],
                'parentPid': os.getppid(), 'parentCreatedFileTime': identities['parent']['createdFileTime'],
                'invocationSchema': 'stephanos.starfield-prelaunch-cleanup-call.v1',
                'argvSha256': 'a' * 64, 'sourceSha256': current_hash,
                'stdout': action + '-' + call_id + '.stdout.txt', 'stderr': action + '-' + call_id + '.stderr.txt'}
            projected = {**self.outer, 'childCalls': self.outer['childCalls'] + [call], 'activeChild': call.copy()}
            (self.directory / 'session.json').write_bytes(m.json_bytes(projected))
            return paired.child_owner(m, helper, model, m.reviewed_runner_hashes(), action, ATTEMPT,
                                      call_id, identities, 'a' * 64)
        for action in ('status', 'finish'):
            self.assertEqual(observe(action)[0]['runnerSha256'], historical_hash)
        for action in ('start', 'load', 'stock', 'scene', 'modules'):
            with self.subTest(action=action), self.assertRaises(m.Blocked):
                observe(action)
        with mock.patch.dict(self.outer['recoveryOwner'], runnerSha256='0' * 64):
            with self.assertRaises(m.Blocked):
                observe('finish')
        with mock.patch.dict(self.outer, runnerSha256='0' * 64):
            with self.assertRaises(m.Blocked):
                observe('finish')
        output_path.write_bytes(b'{}')
        with self.assertRaises(custody.CustodyError):
            observe('finish')


if __name__ == '__main__':
    unittest.main()
