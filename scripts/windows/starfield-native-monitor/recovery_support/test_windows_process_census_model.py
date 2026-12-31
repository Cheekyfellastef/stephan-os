"""Injected census models: no Windows API or process creation."""
import importlib.util
from pathlib import Path
import sys
import unittest

path = Path(__file__).with_name("windows_process_census.py")
spec = importlib.util.spec_from_file_location("_census_models", path)
census = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = census
spec.loader.exec_module(census)
Row, Error = census.ProcessRow, census.CensusError


class Api:
    def __init__(self, rows, *, read_error=False, close_error=False):
        self.rows, self.read_error, self.close_error = iter(rows), read_error, close_error
        self.closed = 0
        self.calls = []

    def open(self): return 42
    def next(self, handle, first):
        self.calls.append((handle, first))
        if self.read_error: raise Error("read failed")
        return next(self.rows, None)
    def close(self, handle):
        self.closed += 1
        if self.close_error: raise Error("close failed")


class CensusModels(unittest.TestCase):
    def setUp(self): self.before = len(census.WindowsProcessCensus._held_close_failures)
    def tearDown(self): del census.WindowsProcessCensus._held_close_failures[self.before:]

    def test_complete_sorted_snapshot(self):
        api = Api([Row(12, 4, "python.exe"), Row(4, 0, "System")])
        value = census.WindowsProcessCensus(api=api).observe()
        self.assertEqual(tuple(r.pid for r in value), (4, 12))
        self.assertEqual(api.calls, [(42, True), (42, False), (42, False)])
        self.assertEqual(api.closed, 1)

    def test_enumeration_error_is_not_absence(self):
        api = Api([], read_error=True)
        with self.assertRaisesRegex(Error, "read failed"):
            census.WindowsProcessCensus(api=api).observe()
        self.assertEqual(api.closed, 1)

    def test_empty_census_refused(self):
        with self.assertRaisesRegex(Error, "EMPTY"):
            census.WindowsProcessCensus(api=Api([])).observe()

    def test_duplicate_refused(self):
        with self.assertRaisesRegex(Error, "DUPLICATE"):
            census.WindowsProcessCensus(api=Api([Row(4, 0, "a"), Row(4, 0, "b")])).observe()

    def test_invalid_rows_refused(self):
        for row in (Row(True, 0, "a"), Row(-1, 0, "a"), Row(4, -1, "a"),
                    Row(4, 0, ""), Row(4, 0, "a\0b"), Row(4, 0, "a/b"),
                    Row(4, 0, "a" * 260), {"pid": 4}):
            with self.subTest(row=row), self.assertRaises(Error):
                census.WindowsProcessCensus(api=Api([row])).observe()

    def test_bound_checked_before_extra_row(self):
        obj = census.WindowsProcessCensus(api=Api([Row(4, 0, "a"), Row(5, 0, "b")]))
        obj.MAX_ROWS = 1
        with self.assertRaisesRegex(Error, "OVERSIZED"): obj.observe()

    def test_close_failure_retains_and_blocks_reuse(self):
        obj = census.WindowsProcessCensus(api=Api([Row(4, 0, "a")], close_error=True))
        with self.assertRaises(BaseExceptionGroup): obj.observe()
        self.assertEqual(obj.held, 42)
        self.assertIs(census.WindowsProcessCensus._held_close_failures[-1][0], obj)
        with self.assertRaisesRegex(Error, "HELD"): obj.observe()

    def test_primary_and_close_failures_preserved(self):
        obj = census.WindowsProcessCensus(api=Api([], read_error=True, close_error=True))
        with self.assertRaises(BaseExceptionGroup) as caught: obj.observe()
        self.assertEqual([str(e) for e in caught.exception.exceptions], ["read failed", "close failed"])

    def test_descendant_closure_with_nested_roots(self):
        rows = (Row(10, 4, "splash"), Row(11, 10, "python"), Row(12, 11, "helper"),
                Row(13, 12, "unknown"), Row(99, 4, "unrelated"))
        self.assertEqual(tuple(r.pid for r in census.descendants(rows, (10, 11))), (12, 13))

    def test_root_missing_and_reused_cycle_refused(self):
        with self.assertRaisesRegex(Error, "ROOT_MISSING"):
            census.descendants((Row(10, 4, "a"),), (11,))
        with self.assertRaisesRegex(Error, "CYCLE"):
            census.descendants((Row(10, 11, "a"), Row(11, 10, "b")), (10,))

    def test_root_shapes_refused(self):
        rows = (Row(10, 4, "a"),)
        for roots in ((), (0,), (True,), (10, 10), [10]):
            with self.subTest(roots=roots), self.assertRaises(Error): census.descendants(rows, roots)


if __name__ == "__main__": unittest.main()
