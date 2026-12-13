"""Runs locally or via python3 - on a trusted SSH host."""
import json
import os
import platform
import sys
import time
from pathlib import Path

import psutil as p


def rates(current, previous, seconds):
    return [max(0, a-b) / seconds for a, b in zip(current, previous)]


def hardware():
    cpu = next((s.split(':', 1)[1].strip() for s in Path('/proc/cpuinfo').read_text().splitlines()
                if s.startswith('model name')), platform.machine())
    return dict(host=platform.node(), model=cpu, kernel=platform.release(),
                os=platform.freedesktop_os_release().get('PRETTY_NAME', 'Linux') if Path("/etc/os-release").exists() else "Linux")


def storage():
    result = []
    seen = set()
    for part in [('/', 'root', '')] + [(i.mountpoint, i.device, i.fstype)
                                      for i in p.disk_partitions()]:
        path, dev, fs = part
        try:
            if not os.path.isdir(path):
                continue
            info = p.disk_usage(path)
            if path == '/' and path in seen:
                result.pop(0)
            result.append([path, dev, fs, info.used, info.total, info.percent, info.free])
            seen.add(path)
        except OSError:
            continue
    return sorted(result, key=lambda row: (row[0] != '/', row[0]))


def sensors():
    try:
        return [[chip, t.label or chip, t.current] for chip, group in p.sensors_temperatures().items()
                for t in group if t.current is not None and -50 < t.current < 200]
    except (AttributeError, OSError):
        return []


def processes():
    rows = []
    for proc in p.process_iter(['pid', 'name', 'username', 'memory_info', 'create_time']):
        try:
            v = proc.info
            rows.append([proc.pid, v['name'] or '?', v['username'] or '?',
                         proc.cpu_percent(), getattr(v['memory_info'], 'rss', 0), v['create_time']])
        except p.Error:
            continue
    return rows


class Monitor:
    def __init__(self):
        self.info = hardware()
        self.last = None
        self.slow = {}
        self.refresh = 0
        p.cpu_percent(percpu=True)

    def sample(self):
        now = time.monotonic()
        if now >= self.refresh:
            self.slow = dict(drives=storage(), temps=sensors())
            self.refresh = now + 5
        net = [v for k, v in p.net_io_counters(pernic=True).items() if k != 'lo']
        disks = [v for k, v in p.disk_io_counters(perdisk=True).items()
                 if not k.startswith(('loop', 'ram', 'dm-', 'md', 'zram'))
                 and not Path('/sys/class/block', k, 'partition').exists()]
        counters = [sum(x.bytes_recv for x in net), sum(x.bytes_sent for x in net),
                    sum(x.read_bytes for x in disks), sum(x.write_bytes for x in disks)]
        speed = rates(counters, self.last[1], now-self.last[0]) if self.last else [0]*4
        self.last = now, counters
        ram, swap = p.virtual_memory(), p.swap_memory()
        cores = p.cpu_percent(percpu=True) or [0]
        return dict(**self.info, **self.slow, cores=cores, cpu=sum(cores)/len(cores),
                    ram=[ram.total-ram.available, ram.total, ram.percent], cache=ram.cached,
                    swap=[swap.used, swap.total, swap.percent], speed=speed, totals=counters,
                    uptime=int(time.time()-p.boot_time()), procs=processes())


if __name__ == '__main__':
    monitor = Monitor()
    try:
        while True:
            print(json.dumps(monitor.sample(), allow_nan=False), flush=True)
            time.sleep(1)
    except BrokenPipeError:
        sys.exit(0)
