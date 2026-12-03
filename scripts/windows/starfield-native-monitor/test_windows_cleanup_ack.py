"""Disposable native process handshake; no game, launcher or original files.

The only simulated effect is a new file inside the test's temporary directory.
Actual Windows parent/child process handles and births supply admission evidence.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

import test_run_native_eye_output_monitor as fixtures
m = fixtures.m

CHILD = r'''
import importlib.util,json,pathlib,sys,time
package,root=map(pathlib.Path,sys.argv[1:])
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,package/file)
    module=importlib.util.module_from_spec(spec)
    sys.modules[name]=module
    spec.loader.exec_module(module)
    return module
core=load('native_ack_core','run_native_eye_output_monitor.py')
custody=load('native_ack_custody','monitor_session_custody.py')
try:
    with core.cleanup_process_identities() as observe:
        first=observe()
        deadline=time.monotonic()+3
        while True:
            identities=observe()
            if identities!=first: raise RuntimeError('Process identity changed')
            state=core.strict_json((root/'journal.json').read_bytes())
            try:
                custody.cleanup_invocation_projection(core,state,'9'*32,'status',identities,'a'*64,'b'*64)
            except custody.CleanupInvocationPending:
                if not (root/'waiting.json').exists():
                    (root/'waiting.json').write_text(json.dumps(identities),encoding='utf-8')
                if time.monotonic()>=deadline: raise RuntimeError('Acknowledgement absent')
                time.sleep(.01)
                continue
            with (root/'effect.txt').open('x') as out: out.write('synthetic fixture effect only')
            print(json.dumps({'admitted':True,'identities':identities}))
            break
except Exception as error:
    print(json.dumps({'admitted':False,'reason':str(error)}))
    raise SystemExit(2)
'''


@unittest.skipUnless(os.name == 'nt', 'Native Windows process query fixture')
class NativeCleanupAcknowledgement(unittest.TestCase):
    def run_case(self, mode):
        with tempfile.TemporaryDirectory(prefix='starfield-cleanup-ack-fixture-') as temporary:
            root = Path(temporary)
            parent = m.native_process_birth()
            row = {'id': '9' * 32, 'role': 'status', 'state': 'INTENT',
                'invocationSchema': 'stephanos.starfield-prelaunch-cleanup-call.v1',
                'parentPid': parent['pid'], 'parentCreatedFileTime': parent['createdFileTime'],
                'argvSha256': 'a' * 64, 'sourceSha256': 'b' * 64,
                'stdout': 'status-' + '9' * 32 + '.stdout.txt', 'stderr': 'status-' + '9' * 32 + '.stderr.txt'}
            state = {'childCalls': [row], 'activeChild': None}
            (root / 'journal.json').write_bytes(m.json_bytes(state))
            child = subprocess.Popen([sys.executable, '-I', '-S', '-B', '-c', CHILD,
                str(Path(__file__).parent), str(root)], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                stdin=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW, close_fds=True)
            try:
                deadline = time.monotonic() + 5
                while not (root / 'waiting.json').exists():
                    if child.poll() is not None or time.monotonic() >= deadline:
                        self.fail('Disposable child did not reach unacknowledged wait')
                    time.sleep(.01)
                self.assertFalse((root / 'effect.txt').exists())
                # Read the independently retained CreateProcess handle, rather
                # than trusting the child's own JSON as process authority.
                exact_child = m.native_process_birth(int(child._handle))
                observed = json.loads((root / 'waiting.json').read_bytes())
                self.assertEqual(observed, {'parent': parent, 'child': exact_child})
                if mode != 'missing-ack':
                    row.update(state='RUNNING', pid=exact_child['pid'], createdFileTime=exact_child['createdFileTime'])
                    if mode == 'wrong-birth':
                        row['createdFileTime'] = str(int(row['createdFileTime']) + 1)
                    state['activeChild'] = row.copy()
                    (root / 'next.json').write_bytes(m.json_bytes(state))
                    os.replace(root / 'next.json', root / 'journal.json')
                output, errors = child.communicate(timeout=6)
                self.assertEqual(errors, b'')
                self.assertEqual(child.returncode, 0 if mode == 'acknowledged' else 2)
                report = json.loads(output)
                self.assertIs(report['admitted'], mode == 'acknowledged')
                self.assertEqual((root / 'effect.txt').exists(), mode == 'acknowledged')
            finally:
                if child.poll() is None:
                    child.terminate()  # Only this fresh retained test process.
                    child.communicate(timeout=5)
                self.assertIsNotNone(child.poll())

    def test_actual_child_waits_until_parent_records_its_birth(self):
        self.run_case('acknowledged')

    def test_missing_parent_acknowledgement_has_zero_effects(self):
        self.run_case('missing-ack')

    def test_wrong_birth_has_zero_effects(self):
        self.run_case('wrong-birth')


if __name__ == '__main__':
    unittest.main()
