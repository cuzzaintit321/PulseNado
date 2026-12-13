import json
import os
import subprocess
import unittest

import psutil

from collector import Monitor, rates
from pulse import end_process, remote_command


class MonitorTests(unittest.TestCase):
    def test_rates_and_counter_reset(self):
        self.assertEqual(rates([100, 30], [20, 500], 2), [40, 0])

    def test_live_data(self):
        monitor = Monitor()
        self.assertEqual(monitor.sample()['speed'], [0]*4)
        sample = monitor.sample()
        json.dumps(sample, allow_nan=False)
        self.assertGreater(sample['ram'][1], 0)
        self.assertTrue(sample['cores'])
        self.assertTrue(all(0 <= x <= 100 for x in sample['cores']))
        self.assertIn(os.getpid(), [r[0] for r in sample['procs']])
        self.assertIn('/', [d[0] for d in sample['drives']])

    def test_hosts(self):
        self.assertEqual(remote_command('ray@yeet')[-2:], ['ray@yeet', 'python3 -'])
        for host in ['-V', 'x y', '', 'host;date', 'x\ny']:
            with self.assertRaises(ValueError):
                remote_command(host)

    def test_protected(self):
        for pid in [0, 1, -1, os.getpid()]:
            with self.assertRaises(ValueError):
                end_process(pid, 1, False)

    def test_child(self):
        for force in (True, False):
            with subprocess.Popen(['sleep', '5']) as proc:
                start = psutil.Process(proc.pid).create_time()
                with self.assertRaises(ValueError):
                    end_process(proc.pid, start-1, force)
                self.assertIsNone(proc.poll())
                end_process(proc.pid, start, force)
                self.assertEqual(proc.wait(timeout=2), -9 if force else -15)
