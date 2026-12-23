"""Cross-attempt exclusion, predecessor continuity and typed custody evidence."""
import os
import copy
from pathlib import Path
import tempfile
import unittest

import test_splash_monitor_bridge as fixtures


class SuccessorCustodyTests(unittest.TestCase):
    def setUp(self):
        self.fixture = fixtures.CustodyTests()
        self.fixture.setUp()
        self.addCleanup(self.fixture.doCleanups)
        self.core, self.helper = self.fixture.core, self.fixture.helper
        self.model = fixtures.b.custody_model()
        self.hashes = fixtures.b.REVIEWED_RUNNER_HASHES
        self.owner = self.core.json_bytes({'owner': 'e' * 32, 'pid': os.getpid()})

    def host_factory(self):
        fixture = self.fixture

        class Host:
            def games(self):
                return fixture.host_factory().games()

            def proxy_state(self):
                return 'restored'

        return Host()

    def reserve(self):
        self.fixture.completed_records()
        self.fixture.paths['outerLock'].write_bytes(self.owner)

    def admit(self):
        return self.model.admit_successor(self.core, self.helper, self.owner,
            runner_hashes=self.hashes, host_factory=self.host_factory)

    def test_no_custody_is_not_a_successor_predecessor(self):
        self.assertTrue(self.fixture.observe()['allowed'])
        self.fixture.write('outerLock', self.core.strict_json(self.owner))
        with self.assertRaisesRegex(self.model.CustodyError, 'PREDECESSOR_REQUIRED'):
            self.admit()

    def test_successor_requires_exact_current_common_owner(self):
        self.reserve()
        for change in ({'owner': 'f' * 32}, {'pid': os.getpid() + 1}, {'pid': True}):
            with self.subTest(change=change):
                invalid = {**self.core.strict_json(self.owner), **change}
                with self.assertRaisesRegex(self.model.CustodyError, 'COMMON_LOCK_NOT_OWNED'):
                    self.model.admit_successor(self.core, self.helper, self.core.json_bytes(invalid),
                        runner_hashes=self.hashes, host_factory=self.host_factory)

    def test_unknown_normal_exit_is_preserved_while_current_exclusion_is_proven(self):
        self.reserve()
        path = self.fixture.paths['starter']
        starter = self.core.strict_json(path.read_bytes())
        starter['normalExitProven'] = False
        path.write_bytes(self.core.json_bytes(starter))
        before = {str(p): p.read_bytes() for p in Path(self.fixture.temporary.name).rglob('*') if p.is_file()}
        proof = self.admit()
        self.assertIs(proof['historicalNormalExitUpgraded'], False)
        self.assertEqual(proof['identity'], self.model.predecessor_identity(
            self.model.custody_snapshot(self.core, self.helper)))
        self.assertEqual(before, {str(p): p.read_bytes() for p in Path(self.fixture.temporary.name).rglob('*') if p.is_file()})

    def test_each_existing_successor_or_shared_starter_hold_denies_admission(self):
        self.reserve()
        for key in ('starterLock', 'heldProxy', 'pairedStarter', 'pairedOuter', 'pairedStockMarker', 'pairedLoadMarker'):
            with self.subTest(key=key):
                self.fixture.write(key, {})
                with self.assertRaises(self.model.CustodyError):
                    self.admit()
                self.fixture.paths[key].unlink()
                directory = self.fixture.paths['pairedDirectory']
                if directory.exists():
                    directory.rmdir()
        self.fixture.paths['pairedDirectory'].mkdir()
        with self.assertRaisesRegex(self.model.CustodyError, 'ALREADY_PRESENT'):
            self.admit()

    def test_active_game_and_snapshot_race_deny_successor(self):
        self.reserve()
        self.fixture.games = [dict(fixtures.fixtures.PROCESS)]
        with self.assertRaisesRegex(self.model.CustodyError, 'CURRENT_EXCLUSION'):
            self.admit()
        self.fixture.games = []
        self.fixture.on_games = lambda: self.fixture.paths['outer'].write_bytes(b'{}')
        with self.assertRaisesRegex(self.model.CustodyError, 'CHANGED_DURING'):
            self.admit()

    def test_uncertain_predecessor_is_not_released_by_a_new_namespace(self):
        self.reserve()
        outer = self.core.strict_json(self.fixture.paths['outer'].read_bytes())
        outer['activeChild'] = {'role': 'load', 'state': 'UNRESOLVED'}
        self.fixture.write('outer', outer)
        with self.assertRaisesRegex(self.model.CustodyError, 'CLEANUP_UNPROVEN'):
            self.admit()

    def test_provider_custody_holds_orphaned_successor_directory_and_records(self):
        self.fixture.completed_records()
        for key in ('pairedStarter', 'pairedStockMarker', 'pairedLoadMarker'):
            with self.subTest(key=key):
                self.fixture.write(key, {})
                with self.assertRaises(fixtures.b.ProtocolError):
                    self.fixture.observe()
                self.fixture.paths[key].unlink()
        self.fixture.paths['pairedDirectory'].mkdir(exist_ok=True)
        with self.assertRaisesRegex(fixtures.b.ProtocolError, 'ORPHANED'):
            self.fixture.observe()

    def paired_completed(self):
        self.reserve()
        proof = self.admit()
        self.fixture.paths['outerLock'].unlink()
        outer = self.core.strict_json(self.fixture.paths['outer'].read_bytes())
        starter = self.core.strict_json(self.fixture.paths['starter'].read_bytes())
        for record in (outer, starter):
            record.update(sessionProfile=self.model.PAIRED_PROFILE,
                          reviewedDllSha256=self.model.PAIRED_DLL_SHA256)
        outer.update(runId='c' * 32, predecessor=proof, starterSessionId='d' * 32)
        outer['cleanupReceipt']['sessionId'] = 'd' * 32
        starter['sessionId'] = 'd' * 32
        self.fixture.write('pairedOuter', outer)
        self.fixture.write('pairedStarter', starter)
        return outer, starter

    def test_both_terminal_attempts_release_only_with_exact_predecessor_binding(self):
        outer, _starter = self.paired_completed()
        self.assertTrue(self.fixture.observe()['allowed'])
        outer['predecessor']['identity']['outerSha256'] = '0' * 64
        self.fixture.write('pairedOuter', outer)
        with self.assertRaisesRegex(fixtures.b.ProtocolError, 'PREDECESSOR_IDENTITY_CHANGED'):
            self.fixture.observe()

    def test_paired_profile_cannot_borrow_legacy_dll_or_missing_profile(self):
        outer, _starter = self.paired_completed()
        for change in ({'reviewedDllSha256': self.core.DLL_SHA256}, {'sessionProfile': None},
                       {'activeChild': {}}, {'cleanupComplete': 1}):
            with self.subTest(change=change):
                self.fixture.write('pairedOuter', {**outer, **change})
                with self.assertRaises(fixtures.b.ProtocolError):
                    self.fixture.observe()

    def test_legacy_markers_cannot_be_substituted_for_paired_loader(self):
        outer, starter = self.paired_completed()
        outer['captureAttemptToken'] = 'a' * 32
        self.fixture.write('pairedOuter', outer)
        marker = {'runId': outer['runId'], 'starterSessionId': starter['sessionId'],
                  'pid': starter['process']['pid'], 'createdFileTime': starter['process']['createdFileTime'],
                  'attemptToken': outer['captureAttemptToken'], 'reviewedDllSha256': self.model.PAIRED_DLL_SHA256,
                  'loaderSha256': self.model.PAIRED_LOADER_SHA256}
        self.fixture.write('pairedLoadMarker', marker)
        self.assertTrue(self.fixture.observe()['allowed'])
        marker['loaderSha256'] = self.core.LOADER_SHA256
        self.fixture.write('pairedLoadMarker', marker)
        with self.assertRaisesRegex(fixtures.b.ProtocolError, 'LOAD_CUSTODY_MISMATCH'):
            self.fixture.observe()

    def test_predecessor_cannot_disappear_after_successor_completion(self):
        self.paired_completed()
        self.fixture.paths['outer'].unlink()
        with self.assertRaises(fixtures.b.ProtocolError):
            self.fixture.observe()

    def test_profile_bool_aliases_fail_closed(self):
        outer, starter, restore = self.fixture.completed_records()
        for alias in (0, 1, None, '', [], {}):
            with self.subTest(alias=alias), self.assertRaises(self.model.CustodyError):
                self.model.validate_released_custody(self.core, self.helper, outer, starter, restore,
                    paired=alias, runner_hashes=self.hashes)


class RepeatedAttemptTests(unittest.TestCase):
    setUp = SuccessorCustodyTests.setUp
    reserve = SuccessorCustodyTests.reserve
    admit = SuccessorCustodyTests.admit
    host_factory = SuccessorCustodyTests.host_factory
    paired_completed = SuccessorCustodyTests.paired_completed

    def append_completed(self, sequence=1):
        first = self.model.custody_snapshot(self.core, self.helper)
        repeated = self.model.repeated_attempt_snapshot(self.core)
        proof = self.model.repeated_predecessor(self.core, self.helper, first, repeated,
                                               runner_hashes=self.hashes)
        attempt = '%04d-%032x' % (sequence, sequence)
        outer = copy.deepcopy(self.core.strict_json(first['pairedOuter']))
        starter = copy.deepcopy(self.core.strict_json(first['pairedStarter']))
        outer.update(attemptId=attempt, runId=attempt.split('-')[1], attemptPredecessor=proof)
        starter.update(attemptId=attempt)
        paths = self.model.repeated_attempt_paths(self.core, attempt)
        paths['directory'].mkdir(parents=True)
        for key, record in (('outer', outer), ('starter', starter)):
            paths[key].write_bytes(self.core.json_bytes(record))
        return paths, outer, starter

    def observe(self, terminal=True):
        return self.model.validate_repeated_chain(self.core, self.helper,
            self.model.custody_snapshot(self.core, self.helper), self.model.repeated_attempt_snapshot(self.core),
            runner_hashes=self.hashes, terminal_tail=terminal)

    def test_complete_chain_is_read_only_and_releases_provider(self):
        self.paired_completed()
        self.append_completed()
        paths, _, _ = self.append_completed(2)
        before = {str(p): p.read_bytes() for p in self.core.RUN_DIRECTORY.rglob('*') if p.is_file()}
        self.assertEqual(self.observe()[0], paths['directory'].name)
        self.assertTrue(self.fixture.observe()['allowed'])
        after = {str(p): p.read_bytes() for p in self.core.RUN_DIRECTORY.rglob('*') if p.is_file()}
        self.assertEqual(before, after)

    def test_admission_requires_current_exclusion_and_exact_common_lock(self):
        self.paired_completed()
        self.append_completed()
        self.fixture.paths['outerLock'].write_bytes(self.owner)
        def admission():
            return self.model.admit_repeated(self.core, self.helper, self.owner,
                runner_hashes=self.hashes, host_factory=self.host_factory)
        self.assertEqual(admission()['sequence'], 2)
        self.fixture.games = [dict(fixtures.fixtures.PROCESS)]
        with self.assertRaisesRegex(self.model.CustodyError, 'CURRENT_EXCLUSION'):
            admission()
        self.fixture.games = []
        self.fixture.paths['outerLock'].unlink()
        with self.assertRaisesRegex(self.model.CustodyError, 'COMMON_LOCK_NOT_OWNED'):
            admission()

    def test_uncertain_tail_is_recoverable_but_never_a_predecessor(self):
        self.paired_completed()
        paths, outer, _ = self.append_completed()
        outer.update(stage='CLEANUP_REQUIRED', cleanupComplete=False, activeChild={'role': 'load'})
        paths['outer'].write_bytes(self.core.json_bytes(outer))
        self.assertEqual(self.observe(False)[0], outer['attemptId'])
        with self.assertRaisesRegex(self.model.CustodyError, 'CLEANUP_UNPROVEN'):
            self.observe()
        with self.assertRaises(fixtures.b.ProtocolError):
            self.fixture.observe()

    def test_changed_predecessor_bytes_or_frozen_receipt_hold_chain(self):
        self.paired_completed()
        paths, outer, _ = self.append_completed()
        original = self.fixture.paths['pairedOuter'].read_bytes()
        record = self.core.strict_json(original)
        record['advisoryNote'] = 'changed after successor reservation'
        self.fixture.paths['pairedOuter'].write_bytes(self.core.json_bytes(record))
        with self.assertRaisesRegex(self.model.CustodyError, 'PREDECESSOR_CHANGED'):
            self.observe()
        self.fixture.paths['pairedOuter'].write_bytes(original)
        outer['attemptPredecessor']['restoreReceipt']['sourceSha256'] = '0' * 64
        paths['outer'].write_bytes(self.core.json_bytes(outer))
        with self.assertRaisesRegex(self.model.CustodyError, 'RESTORE_RECEIPT_UNPROVEN'):
            self.observe()

    def test_orphan_gap_duplicate_ordinal_and_excess_history_fail_closed(self):
        for names in (['0001-' + '1' * 32], ['0002-' + '1' * 32],
                      ['0001-' + '1' * 32, '0001-' + '2' * 32],
                      ['%04d-%032x' % (i, i) for i in range(1, 34)]):
            with self.subTest(names=len(names)), tempfile.TemporaryDirectory() as temporary:
                original = self.core.RUN_DIRECTORY
                self.core.RUN_DIRECTORY = Path(temporary)
                try:
                    for name in names:
                        folder = Path(temporary) / self.model.PAIRED_PROFILE / 'attempts' / name
                        folder.mkdir(parents=True)
                        if len(names) != 1 or names[0].startswith('0002'):
                            (folder / 'session.json').write_bytes(b'{}')
                    with self.assertRaises(self.model.CustodyError):
                        self.model.repeated_attempt_snapshot(self.core)
                finally:
                    self.core.RUN_DIRECTORY = original

    def test_path_selector_is_closed_and_not_launch_authority(self):
        for value in (None, True, '../other', '0000-' + 'a' * 32, '0033-' + 'a' * 32,
                      '0001-' + 'A' * 32, '0001-' + 'a' * 32 + '/..'):
            with self.subTest(value=value), self.assertRaises(self.model.CustodyError):
                self.model.repeated_attempt_paths(self.core, value)
        self.assertFalse(self.core.RUN_DIRECTORY.exists())

    def test_attempt_and_starter_identity_cannot_be_substituted(self):
        self.paired_completed()
        paths, outer, starter = self.append_completed()
        for key, value in (('attemptId', '0002-' + 'f' * 32), ('runId', 'f' * 32),
                           ('sessionProfile', 'other')):
            with self.subTest(key=key):
                paths['outer'].write_bytes(self.core.json_bytes({**outer, key: value}))
                with self.assertRaisesRegex(self.model.CustodyError, 'IDENTITY_MISMATCH'):
                    self.observe(False)
        paths['outer'].write_bytes(self.core.json_bytes(outer))
        starter['attemptId'] = '0002-' + 'f' * 32
        paths['starter'].write_bytes(self.core.json_bytes(starter))
        with self.assertRaisesRegex(self.model.CustodyError, 'STARTER_IDENTITY_MISMATCH'):
            self.observe(False)

    def test_never_started_tail_does_not_invent_a_restoration_or_game_exit(self):
        self.paired_completed()
        paths, outer, _ = self.append_completed()
        outer.update(starterSessionId=None, process=None, captureAttempted=False,
            saveLoadedConfirmed=False, childCalls=[], cleanupReceipt={
                'stage': 'NO_STARTER_SESSION_NO_GAME_PROXY_RESTORED', 'proxyRestored': True,
                'normalExitProven': False, 'gameExitObserved': False})
        paths['starter'].unlink()
        paths['outer'].write_bytes(self.core.json_bytes(outer))
        self.observe()
        second, _, _ = self.append_completed(2)
        self.assertEqual(self.observe()[0], second['directory'].name)
        self.assertFalse(self.core.strict_json(paths['outer'].read_bytes())['cleanupReceipt']['normalExitProven'])


@unittest.skipUnless(os.name == 'nt', 'Windows namespace retention fixture')
class NamespacePinTests(unittest.TestCase):
    def test_directory_rename_is_excluded_while_child_creation_remains_possible(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            parent = root / 'parent'
            package = parent / 'package'
            package.mkdir(parents=True)
            pins = fixtures.m.ReadPins()
            try:
                pins.add_namespaces([package])
                member = package / 'reviewed-input.bin'
                member.write_bytes(b'known reviewed input')
                pins.add([member])
                journal = package / 'session.json'
                temporary_journal = package / 'session.tmp'
                journal.write_bytes(b'old journal')
                temporary_journal.write_bytes(b'new journal')
                os.replace(temporary_journal, journal)
                self.assertEqual(journal.read_bytes(), b'new journal')
                lock = package / 'operator.lock'
                lock.write_bytes(b'owned token')
                lock.unlink()
                self.assertFalse(lock.exists())
                with self.assertRaises(OSError):
                    package.rename(parent / 'substituted-package')
                with self.assertRaises(OSError):
                    parent.rename(root / 'substituted-parent')
                with self.assertRaises(OSError):
                    member.write_bytes(b'changed input')
                self.assertEqual(member.read_bytes(), b'known reviewed input')
            finally:
                pins.close()
            package.rename(parent / 'released-package')

    def test_failed_namespace_open_does_not_invent_a_pin(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / 'regular-file'
            path.write_bytes(b'not a directory')
            pins = fixtures.m.ReadPins()
            try:
                with self.assertRaises(fixtures.m.Blocked):
                    pins.add_namespaces([path])
                self.assertNotIn(str(path), pins.handles)
            finally:
                pins.close()


if __name__ == '__main__':
    unittest.main()
