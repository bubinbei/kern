"""U0 browser health acceptance on an owned synthetic profile; never accesses COM."""
from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path
import subprocess
import threading
import time

from validate_core import rpc, mutate

ROOT = Path(__file__).resolve().parents[1]


def main(browser_script='tools/validate_ui_health_browser.cjs', stage='U0', start_backup=False):
    prefix = {'U0': 'ui-health-', 'U1': 'settings-forms-', 'U3': 'ui-registry-', 'U4':'file-inventory-'}[stage]
    qa = ROOT / 'target/qa' / (prefix + datetime.now().strftime('%Y%m%d-%H%M%S'))
    profile = qa / 'profile'
    profile.mkdir(parents=True)
    children, logs, errors = [], [], []
    stopping = threading.Event()
    feeder = None

    def spawn(name, *args):
        log = (qa / (name + '.log')).open('wb')
        logs.append(log)
        child = subprocess.Popen([str(ROOT / 'target/release' / (name + '.exe')), *map(str, args)],
                                 cwd=ROOT, stdin=subprocess.PIPE, stdout=log, stderr=log,
                                 creationflags=0x08000000)
        children.append(child)
        return child

    def wait(check):
        end = time.monotonic() + 15
        while time.monotonic() < end:
            try:
                if check():
                    return
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(.05)
        raise AssertionError('Synthetic fixture did not progress')

    try:
        spawn('kern-core', 'serve', '--storage', 'redb', '--profile', profile)
        wait(lambda: rpc(profile, 'status')['result'] == 'status')
        config = json.loads((ROOT / 'plugins/calibration.example.json').read_text(encoding='utf8'))
        for parameter in config['parameters']:
            parameter['source'] = 'test'
        assert mutate(profile, 'save_calibration', expected_revision=0, map=config)['result'] == 'durable'
        spawn('kern-processor', '--profile', profile)
        wait(lambda: rpc(profile, 'calibration')['active_revision'] == 1)
        kinds = ['unsigned'] * 3 + ['signed', 'float', 'float']
        source = mutate(profile, 'open_source', id='test', resource='SYNTHETIC',
                        channels=[dict(id=i, name='Raw ' + str(i), value_type=kind)
                                  for i, kind in enumerate(kinds)],
                        expected_catalog_revision=rpc(profile, 'status')['status']['catalog_revision'])

        def feed():
            try:
                sequence = 0
                while not stopping.is_set():
                    sequence += 1
                    batch = dict(source='test', session=source['session'], sequence=sequence,
                                 measured_unix_ms=int(time.time() * 1000),
                                 samples=[dict(channel=i, quality='good',
                                               value=dict(type=kinds[i], value=value))
                                          for i, value in enumerate([32000, 30000, 25000, 20000, 1.5, 3.1])])
                    assert mutate(profile, 'ingest', batch=batch)['result'] == 'durable'
                    stopping.wait(.1)
            except Exception as error:
                errors.append(str(error))

        feeder = threading.Thread(target=feed)
        feeder.start()
        wait(lambda: len(rpc(profile, 'snapshot')['parameters']) == 6)
        if start_backup:
            spawn('kern-recorder', '--profile', profile, '--mode', 'backup')
        if stage=='U4':
            spawn('kern-recorder', '--profile', profile, '--mode', 'csv')
        spawn('kern-charts', '--profile', profile)
        wait(lambda: (profile / 'charts-endpoint.json').exists())
        before = rpc(profile, 'status')['status']['raw_batches']
        result = subprocess.run(['node', browser_script, str(profile), str(qa)],
                                cwd=ROOT, capture_output=True, timeout=200)
        (qa / 'browser-console.log').write_bytes(result.stdout + result.stderr)
        assert result.returncode == 0, (result.stdout + result.stderr).decode('utf8', errors='replace')
        browser = json.loads(result.stdout)
        after = rpc(profile, 'status')['status']['raw_batches']
        assert after > before and not errors, errors
        files = [*list((ROOT / 'crates/charts/web').glob('*.js')),
                 *list((ROOT / 'crates/charts/src').glob('*.rs')),
                 *list((ROOT / 'crates/ui-host/src').glob('*.rs')), *list((ROOT / 'crates/ui-host/web').glob('*.js')),
                 ROOT / 'crates/charts/web/chart.css', ROOT / 'crates/ui-host/web/app.css', ROOT / 'crates/ui-host/web/index.html']
        if stage=='U4':
            files += [ROOT / 'crates/shell/src/native.rs',ROOT / 'crates/shell/src/storage_helper.rs',ROOT / 'crates/recorder/src/main.rs',ROOT / 'crates/engine/src/storage.rs',ROOT / 'crates/engine/src/storage/segments.rs']
        digest = hashlib.sha256()
        for file in sorted(files):
            digest.update(file.relative_to(ROOT).as_posix().encode() + b'\0')
            digest.update(file.read_bytes().replace(b'\r\n', b'\n'))
        report = dict(schema=1, passed=True,
                      date=datetime.now(timezone(timedelta(hours=4))).isoformat(timespec='seconds'),
                      stage=stage, browser=browser, continuous_raw_batches=after - before,
                      source_sha256=digest.hexdigest(),
                      source_scope=[file.relative_to(ROOT).as_posix() for file in sorted(files)],
                      source_hash_method='Sorted listed paths, path UTF-8 + NUL + file bytes normalized CRLF to LF',
                      binary_sha256=hashlib.sha256((ROOT / 'target/release/kern-charts.exe').read_bytes()).hexdigest(),
                      fault_method='Browser API fault injection plus real isolated settings writes; synthetic intake continues',
                      not_checked=['Production profile modification or restart', 'Real disk failure/power loss',
                                   'Remaining UI stages after ' + stage, 'Weak hardware/GPU/endurance'])
        if stage=='U4':
            report['binaries']={name:hashlib.sha256((ROOT / ('target/release/'+name+'.exe')).read_bytes()).hexdigest()
                                for name in ['kern-core','kern-shell','kern-charts','kern-recorder','kern-processor']}
        (qa / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        print(json.dumps(dict(passed=True, report=str(qa / 'report.json'))))
    finally:
        stopping.set()
        if feeder:
            feeder.join(timeout=12)
        for child in reversed(children):
            if child.poll() is None:
                try:
                    if child == children[0]:
                        rpc(profile, 'stop')
                    else:
                        child.stdin.write(b'stop\n')
                        child.stdin.flush()
                    child.wait(timeout=10)
                except (OSError, subprocess.TimeoutExpired):
                    child.kill()
                    child.wait(timeout=5)
        for log in logs:
            log.close()


if __name__ == '__main__':
    main()
