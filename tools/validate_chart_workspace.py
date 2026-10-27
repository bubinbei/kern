"""U2 persistence acceptance across owned host and full pipeline restarts. No COM."""
from datetime import datetime, timezone, timedelta
import hashlib
import json
from pathlib import Path
import socket
import subprocess
import threading
import time

from validate_core import rpc, mutate

ROOT = Path(__file__).resolve().parents[1]


def main():
    qa = ROOT / 'target/qa' / ('chart-workspace-' + datetime.now().strftime('%Y%m%d-%H%M%S'))
    profile = qa / 'profile'
    profile.mkdir(parents=True)
    legacy = dict(version=1, revision=4, charts=dict(tile_left=17, tile_right=83, tile_overall=51))
    (profile / 'presentation-settings.json').write_text(json.dumps(legacy), encoding='utf8')
    children, logs, errors, reports = [], [], [], []
    stop_feed = threading.Event()
    feeder = None
    core_child = chart_child = None

    def spawn(name, *args):
        log = (qa / (name + '-' + str(len(children)) + '.log')).open('wb')
        logs.append(log)
        child = subprocess.Popen([str(ROOT / 'target/release' / (name + '.exe')), *map(str, args)],
                                 cwd=ROOT, stdin=subprocess.PIPE, stdout=log, stderr=log,
                                 creationflags=0x08000000)
        children.append(child)
        return child

    def wait(check):
        until = time.monotonic() + 15
        while time.monotonic() < until:
            try:
                value = check()
                if value:
                    return value
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(.04)
        raise AssertionError('Owned workspace fixture did not progress')

    def stop(child):
        if child.poll() is None:
            if child == core_child:
                rpc(profile, 'stop')
            else:
                child.stdin.write(b'stop\n')
                child.stdin.flush()
            child.wait(timeout=10)
        assert child.returncode == 0

    def start_pipeline():
        nonlocal core_child, feeder, chart_child
        stop_feed.clear()
        core_child = spawn('kern-core', 'serve', '--storage', 'redb', '--profile', profile)
        wait(lambda: rpc(profile, 'status')['result'] == 'status')
        if rpc(profile, 'calibration')['revision'] == 0:
            config = json.loads((ROOT / 'plugins/calibration.example.json').read_text(encoding='utf8'))
            for parameter in config['parameters']:
                parameter['source'] = 'test'
            assert mutate(profile, 'save_calibration', expected_revision=0, map=config)['result'] == 'durable'
        spawn('kern-processor', '--profile', profile)
        wait(lambda: rpc(profile, 'calibration')['active_revision'] == rpc(profile, 'calibration')['revision'])
        kinds = ['unsigned'] * 3 + ['signed', 'float', 'float']
        source = mutate(profile, 'open_source', id='test', resource='SYNTHETIC',
                        channels=[dict(id=i, name='Raw ' + str(i), value_type=kind) for i, kind in enumerate(kinds)],
                        expected_catalog_revision=rpc(profile, 'status')['status']['catalog_revision'])

        def feed():
            try:
                sequence = 0
                while not stop_feed.is_set():
                    sequence += 1
                    batch = dict(source='test', session=source['session'], sequence=sequence,
                                 measured_unix_ms=int(time.time() * 1000), samples=[
                                     dict(channel=i, quality='good', value=dict(type=kinds[i], value=value))
                                     for i, value in enumerate([32000, 30000, 25000, 20000, 1.5, 3.1])])
                    assert mutate(profile, 'ingest', batch=batch)['result'] == 'durable'
                    stop_feed.wait(.1)
            except Exception as error:
                errors.append(str(error))

        feeder = threading.Thread(target=feed)
        feeder.start()
        spawn('kern-recorder', '--profile', profile, '--mode', 'backup')
        chart_child = spawn('kern-charts', '--profile', profile)
        wait(lambda: (profile / 'charts-endpoint.json').exists())

    def stop_pipeline():
        stop_feed.set()
        if feeder:
            feeder.join(timeout=12)
        for child in reversed(children):
            if child.poll() is None:
                stop(child)

    def browser(phase):
        result = subprocess.run(['node', 'tools/validate_chart_workspace_browser.cjs', str(profile), str(qa), phase],
                                cwd=ROOT, capture_output=True, timeout=150)
        (qa / ('browser-' + phase + '.log')).write_bytes(result.stdout + result.stderr)
        assert result.returncode == 0, (result.stdout + result.stderr).decode('utf8', errors='replace')
        reports.append(json.loads(result.stdout))

    try:
        start_pipeline()
        browser('prepare')
        previous = json.loads((profile / 'charts-endpoint.json').read_text())['url']
        before = rpc(profile, 'status')['status']
        stop(chart_child)
        port = int(previous.split('/')[2].split(':')[1])
        with socket.socket() as reserved:
            reserved.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            reserved.bind(('127.0.0.1', port))
            chart_child = spawn('kern-charts', '--profile', profile)
            wait(lambda: (profile / 'charts-endpoint.json').exists())
        current = json.loads((profile / 'charts-endpoint.json').read_text())['url']
        assert previous.split('/')[2] != current.split('/')[2]
        browser('host-restart')
        after = rpc(profile, 'status')['status']
        assert after['boot'] == before['boot'] and after['raw_batches'] > before['raw_batches']
        stop_pipeline()
        start_pipeline()
        browser('core-restart')
        final = rpc(profile, 'status')['status']
        assert final['boot'] > before['boot'] and not errors, errors
        paths = sorted([*list((ROOT / 'crates/charts/src').glob('*.rs')),
                 *list((ROOT / 'crates/ui-host/src').glob('*.rs')), *list((ROOT / 'crates/ui-host/web').glob('*.js')),
                        *list((ROOT / 'crates/charts/web').glob('*.js')),
                        ROOT / 'crates/ui-host/web/index.html', ROOT / 'crates/charts/web/chart.css', ROOT / 'crates/ui-host/web/app.css'])
        digest = hashlib.sha256()
        for path in paths:
            digest.update(path.relative_to(ROOT).as_posix().encode() + b'\0')
            digest.update(path.read_bytes().replace(b'\r\n', b'\n'))
        report = dict(schema=1, passed=True, stage='U2',
                      date=datetime.now(timezone(timedelta(hours=4))).isoformat(timespec='seconds'),
                      phases=reports, host_restart_raw_batches=after['raw_batches'] - before['raw_batches'],
                      binary_sha256=hashlib.sha256((ROOT / 'target/release/kern-charts.exe').read_bytes()).hexdigest(),
                      source_sha256=digest.hexdigest(), source_scope=[p.relative_to(ROOT).as_posix() for p in paths],
                      source_hash_method='Sorted listed paths, UTF-8 path + NUL + file bytes normalized CRLF to LF',
                      not_checked=['Production profile/COM/dist', 'Power loss', 'Weak hardware/GPU/endurance', 'U3-U7/A01'])
        (qa / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        print(json.dumps(dict(passed=True, report=str(qa / 'report.json'))))
    finally:
        stop_feed.set()
        if feeder:
            feeder.join(timeout=12)
        for child in reversed(children):
            if child.poll() is None:
                try:
                    stop(child)
                except (OSError, subprocess.TimeoutExpired):
                    child.kill()
                    child.wait(timeout=5)
        for log in logs:
            log.close()


if __name__ == '__main__':
    main()
