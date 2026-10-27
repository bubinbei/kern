"""U6: real required host/optional renderer on owned synthetic QA profiles. No COM."""
from datetime import datetime, timezone
import ctypes
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import threading
import time

from validate_core import rpc, mutate

ROOT = Path(__file__).resolve().parents[1]
REL = ROOT / 'target/release'
QA = ROOT / 'target/qa' / ('ui-host-' + datetime.now().strftime('%Y%m%d-%H%M%S'))


def wait(check, seconds=25):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        try:
            value = check()
            if value:
                return value
        except (OSError, ValueError, KeyError, StopIteration, ConnectionError):
            pass
        time.sleep(.08)
    raise AssertionError('U6 fixture did not progress')


def main():
    QA.mkdir(parents=True)
    children, logs, profiles, checks, errors = [], [], [], [], []
    stopping = threading.Event()
    feeder = None

    def spawn(exe, *args):
        log = (QA / (str(len(logs)) + '-process.log')).open('wb')
        logs.append(log)
        child = subprocess.Popen([str(exe), *map(str, args)], cwd=QA,
                                 stdin=subprocess.PIPE, stdout=log, stderr=log,
                                 creationflags=0x08000000)
        children.append(child)
        return child

    def plugin(profile, id):
        return next(p for p in rpc(profile, 'plugins')['plugins'] if p['id'] == id)

    def control(profile, id, action):
        return mutate(profile, 'plugin_control', id=id, action=action)

    def host(profile, previous=0):
        p = plugin(profile, 'kern.ui-host')
        if p['state'] != 'running' or not p['pid'] or p['pid'] == previous:
            return False
        endpoint = json.loads((profile / 'ui-endpoint.json').read_text(encoding='utf8'))
        return p['pid'] if endpoint['pid'] == p['pid'] else False

    def kill_host(profile):
        # Only the PID currently owned by this QA core. Never enumerate/kill by name.
        assert QA in profile.resolve().parents
        pid = plugin(profile, 'kern.ui-host')['pid']
        assert pid and pid not in [c.pid for c in children]
        subprocess.run(['taskkill', '/F', '/PID', str(pid)], check=True, capture_output=True)
        return pid

    def start(profile, exe, packages=None):
        profiles.append(profile)
        args = ['run' if packages else 'serve', '--storage', 'redb', '--profile', profile]
        if packages:
            args += ['--plugins', packages]
        child = spawn(exe, *args)
        wait(lambda: rpc(profile, 'status')['result'] == 'status')
        return child

    def once(profile, id):
        opened = mutate(profile, 'open_source', id=id, resource='SYNTHETIC:U6:' + id,
                         channels=[dict(id=0, name='Raw', value_type='unsigned')],
                         expected_catalog_revision=rpc(profile, 'status')['status']['catalog_revision'])
        assert opened['result'] == 'opened', opened
        reply = mutate(profile, 'ingest', batch=dict(source=id, session=opened['session'], sequence=1,
            measured_unix_ms=int(time.time()*1000), samples=[dict(channel=0, quality='good',
            value=dict(type='unsigned', value=42))]))
        assert reply['result'] == 'durable', reply

    def browser(profile, phase):
        result = subprocess.run(['node', 'tools/validate_ui_host_browser.cjs', str(profile), str(QA), phase],
                                cwd=ROOT, capture_output=True, timeout=200)
        (QA / ('browser-' + phase + '.log')).write_bytes(result.stdout + result.stderr)
        assert result.returncode == 0, (result.stdout + result.stderr).decode('utf8', errors='replace')
        return json.loads(result.stdout)

    try:
        bundle = QA / 'bundle'
        subprocess.run(['python', 'tools/package_prototype.py', '--output', str(bundle)],
                       cwd=ROOT, check=True, capture_output=True, timeout=90)
        manifest = json.loads((bundle / 'plugins/charts/plugin.json').read_text())
        assert manifest['schema'] == 2 and manifest['component']['kind'] == 'builtin_ui'
        assert not (bundle / 'plugins/charts/kern-charts.exe').exists()
        profile = QA / 'profile'
        core = start(profile, bundle / 'kern-core.exe', bundle / 'plugins')
        first_host = wait(lambda: host(profile))
        wait(lambda: plugin(profile, 'processor')['pid'])
        assert plugin(profile, 'im2480')['pid'] is None
        assert plugin(profile, 'charts')['pid'] is None
        assert plugin(profile, 'charts')['kind'] == 'builtin_ui'
        assert plugin(profile, 'kern.shell')['required']
        assert control(profile, 'kern.ui-host', 'stop')['code'] == 'required'
        assert mutate(profile, 'ui_host_pulse', session='previous-session', tick=999)['code'] == 'session'
        config = json.loads((ROOT / 'plugins/calibration.example.json').read_text(encoding='utf8'))
        for parameter in config['parameters']:
            parameter['source'] = 'test'
        assert mutate(profile, 'save_calibration', expected_revision=0, map=config)['result'] == 'durable'
        wait(lambda: rpc(profile, 'calibration')['active_revision'] == 1)
        kinds = ['unsigned'] * 3 + ['signed', 'float', 'float']
        opened = mutate(profile, 'open_source', id='test', resource='SYNTHETIC:U6',
                        channels=[dict(id=i, name='Raw ' + str(i), value_type=kind) for i, kind in enumerate(kinds)],
                        expected_catalog_revision=rpc(profile, 'status')['status']['catalog_revision'])
        assert opened['result'] == 'opened'

        def feed():
            try:
                sequence = 0
                while not stopping.is_set():
                    sequence += 1
                    reply = mutate(profile, 'ingest', batch=dict(source='test', session=opened['session'],
                        sequence=sequence, measured_unix_ms=int(time.time()*1000), samples=[
                        dict(channel=i, quality='good', value=dict(type=kinds[i], value=value))
                        for i, value in enumerate([32000, 30000, 25000, 20000, 1.5, 3.1])]))
                    assert reply['result'] == 'durable', reply
                    stopping.wait(.1)
            except Exception as error:
                errors.append(str(error))

        feeder = threading.Thread(target=feed)
        feeder.start()
        wait(lambda: len(rpc(profile, 'snapshot')['parameters']) == 6)
        pids = {id: plugin(profile, id)['pid'] for id in ['processor', 'csv', 'backup', 'kern.shell']}
        assert all(pids.values())
        before = rpc(profile, 'status')['status']['raw_batches']
        browser_report = browser(profile, 'main')
        assert host(profile) == first_host
        assert all(plugin(profile, id)['pid'] == pid for id, pid in pids.items())
        checks.append('Packaged required host serves all screens; charts schema2 has no executable/PID; disable/removal/fault leave source, core, processor and writers running')

        # An old schema1 chart package is interpreted as a renderer, never executed.
        chart_manifest = bundle / 'plugins/charts/plugin.json'
        shutil.copyfile(REL / 'kern-charts.exe', chart_manifest.parent / 'kern-charts.exe')
        chart_manifest.write_text(json.dumps(dict(schema=1, id='charts', name='Legacy Charts', version='1',
                                  protocol=1, executable='kern-charts.exe', args=[])), encoding='utf8')
        control(profile, '', 'rescan')
        wait(lambda: plugin(profile, 'charts')['version'] == '1')
        assert control(profile, 'charts', 'start')['result'] == 'accepted'
        assert plugin(profile, 'charts')['pid'] is None and host(profile) == first_host
        control(profile, 'charts', 'stop')
        # A changed package must be rescanned before Start, including builtin UI.
        chart_manifest.write_text(json.dumps(manifest), encoding='utf8')
        assert control(profile, 'charts', 'start')['code'] == 'package'
        control(profile, '', 'rescan')
        wait(lambda: plugin(profile, 'charts')['version'] == manifest['version'])
        checks.append('Legacy schema1 charts validates as builtin renderer; no duplicate host starts; modified manifests require rescan before enable')

        killed = kill_host(profile)
        restarted = wait(lambda: host(profile, killed))
        assert restarted != first_host and plugin(profile, 'charts')['state'] == 'stopped'
        # Test-only Windows process suspension exercises a real stopped host loop.
        kernel = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel.OpenProcess.argtypes = [ctypes.c_uint32, ctypes.c_int, ctypes.c_uint32]
        kernel.OpenProcess.restype = ctypes.c_void_p
        kernel.CloseHandle.argtypes = [ctypes.c_void_p]
        nt = ctypes.WinDLL('ntdll')
        nt.NtSuspendProcess.argtypes = [ctypes.c_void_p]
        owned_handle = kernel.OpenProcess(0x0800, False, restarted)
        assert owned_handle
        try:
            assert nt.NtSuspendProcess(owned_handle) == 0
        finally:
            kernel.CloseHandle(owned_handle)
        stalled_raw = rpc(profile, 'status')['status']['raw_batches']
        recovered = wait(lambda: host(profile, restarted), 22)
        assert recovered != restarted
        assert rpc(profile, 'status')['status']['raw_batches'] > stalled_raw
        checks.append('Owned host crash and actual process suspension restart only the required host; raw keeps committing while its progress lease expires')

        for _ in range(4):
            killed = kill_host(profile)
            state = wait(lambda: (p if (p['pid'] and p['pid'] != killed) or p['state'] == 'failed' else False)
                         if (p := plugin(profile, 'kern.ui-host')) else False)
            if state['state'] == 'failed':
                break
            wait(lambda: host(profile))
        assert plugin(profile, 'kern.ui-host')['state'] == 'failed'
        time.sleep(1.2)
        assert plugin(profile, 'kern.ui-host')['pid'] is None
        assert all(plugin(profile, id)['pid'] == pid for id, pid in pids.items())
        assert core.poll() is None
        assert control(profile, 'kern.ui-host', 'start')['result'] == 'accepted'
        wait(lambda: host(profile))
        recovery_browser = browser(profile, 'recovered')
        assert rpc(profile, 'status')['status']['raw_batches'] > before and not errors, errors
        assert (profile / 'exports/parameters.csv').stat().st_size > 0
        assert list(profile.rglob('*.kbk'))
        checks.append('Crash-loop budget latches safe mode; explicit retry recovers with charts still off and workspace/flags/settings intact; CSV and backup files grow')

        headless = QA / 'headless'
        start(headless, bundle / 'kern-core.exe')
        once(headless, 'headless')
        assert not (headless / 'ui-endpoint.json').exists()
        assert rpc(headless, 'plugins')['result'] == 'error'
        missing_dir = QA / 'missing-host'
        missing_dir.mkdir()
        for name in ['kern-core.exe', 'kern-shell.exe']:
            shutil.copyfile(bundle / name, missing_dir / name)
        empty = missing_dir / 'plugins'
        empty.mkdir()
        missing = QA / 'missing-profile'
        start(missing, missing_dir / 'kern-core.exe', empty)
        wait(lambda: plugin(missing, 'kern.ui-host')['state'] == 'failed')
        once(missing, 'missing-host')
        assert plugin(missing, 'kern.shell')['pid']
        checks.append('Headless serve commits raw with no UI; missing required-host executable fails within a bounded budget while native shell/core/raw remain available')

        scopes = ['crates/core', 'crates/protocol', 'crates/plugins', 'crates/shell', 'crates/launch', 'crates/ui-host', 'crates/charts']
        files = [p for folder in scopes for p in (ROOT / folder).rglob('*') if p.suffix in ('.rs', '.js', '.css', '.html', '.toml')]
        files += [ROOT / p for p in ['Cargo.lock', 'plugins/charts/plugin.json', 'tools/package_prototype.py', 'tools/validate_ui_host.py', 'tools/validate_ui_host_browser.cjs']]
        digest = hashlib.sha256()
        for p in sorted(files):
            digest.update(p.relative_to(ROOT).as_posix().encode() + b'\0')
            digest.update(p.read_bytes().replace(b'\r\n', b'\n'))
        report = dict(schema=1, passed=True, stage='U6', date=datetime.now(timezone.utc).isoformat(timespec='seconds'),
            checks=checks, browser=browser_report, recovery_browser=recovery_browser, continuous_raw_batches=rpc(profile, 'status')['status']['raw_batches']-before,
            hardware_ports_used=False, source_sha256=digest.hexdigest(), source_scope=[p.relative_to(ROOT).as_posix() for p in sorted(files)],
            binaries={n: hashlib.sha256((REL / (n+'.exe')).read_bytes()).hexdigest() for n in ['kern-core', 'kern-shell', 'kern-ui-host', 'kern-launch', 'kern-charts', 'kern-processor', 'kern-recorder']},
            not_checked=['Working profile/dist deployment', 'Actual COM/hardware', 'Power-loss durability', 'Weak hardware/endurance/macOS', 'Arbitrary external JS sandbox; builtin declarations stay loaded once'])
        (QA / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
        print(json.dumps(dict(passed=True, report=str(QA / 'report.json'))))
    finally:
        stopping.set()
        if feeder:
            feeder.join(timeout=12)
        for profile in reversed(profiles):
            assert QA in profile.resolve().parents
            try:
                mutate(profile, 'stop')
            except (OSError, ValueError, ConnectionError):
                pass
        for child in reversed(children):
            if child.poll() is None:
                try:
                    child.wait(timeout=12)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait(timeout=5)
        for log in logs:
            log.close()


if __name__ == '__main__':
    main()
