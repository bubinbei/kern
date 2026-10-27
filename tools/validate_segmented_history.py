"""A01: owned synthetic profiles, tiny segments, backlog, crash and exact restore.

Python checks JSONL/CSV CRCs and all input/result values independently of redb.
Never opens COM or the working profile.
"""
from pathlib import Path
from datetime import datetime, timezone, timedelta
import csv
import hashlib
import io
import json
import shutil
import subprocess
import threading
import time
import zlib
from validate_core import rpc, mutate

ROOT = Path(__file__).resolve().parents[1]
BIN = ROOT / 'target/release'


def main():
    qa = ROOT / 'target/qa' / ('segmented-history-' + datetime.now().strftime('%Y%m%d-%H%M%S'))
    profile = qa / 'profile'
    profile.mkdir(parents=True)
    children, logs, checks, inputs, acknowledged = [], [], [], {}, {}
    thread = None
    stop_feed = threading.Event()

    def spawn(name, *args):
        log = (qa / (name + '-' + str(len(children)) + '.log')).open('wb')
        logs.append(log)
        child = subprocess.Popen([str(BIN / (name + '.exe')), *map(str, args)], cwd=ROOT,
                                 stdin=subprocess.PIPE, stdout=log, stderr=log, creationflags=0x08000000)
        children.append(child)
        return child

    def wait(check, seconds=45):
        until = time.monotonic() + seconds
        while time.monotonic() < until:
            try:
                value = check()
                if value:
                    return value
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(.025)
        raise AssertionError('Segmented fixture did not progress')

    def stop(child):
        if child.poll() is None:
            child.stdin.write(b'stop\n')
            child.stdin.flush()
            child.wait(timeout=15)
        assert child.returncode == 0

    def cli(*args, ok=True):
        result = subprocess.run([str(BIN / 'kern-core.exe'), *map(str, args)], cwd=ROOT,
                                capture_output=True, encoding='utf8', timeout=90)
        assert (result.returncode == 0) == ok, result.stdout + result.stderr
        return result

    def core():
        child = spawn('kern-core', 'serve', '--storage', 'redb', '--profile', profile,
                      '--segment-bytes', 65536)
        wait(lambda: rpc(profile, 'status')['result'] == 'status')
        return child

    def catalog(p=profile):
        return json.loads((p / 'history-manifest.json').read_text())['body']

    def ingest(session, sequence):
        batch = dict(source='test', session=session, sequence=sequence,
                     measured_unix_ms=int(time.time() * 1000),
                     samples=[dict(channel=0, quality='good', value=dict(type='unsigned', value=sequence * 5))])
        inputs[(session, sequence)] = batch
        result = mutate(profile, 'ingest', batch=batch)
        assert result['result'] == 'durable', result
        acknowledged[result['event_sequence']] = batch

    def history():
        events, after = [], 0
        while True:
            reply = rpc(profile, 'history', after=after)
            assert reply['result'] == 'history', reply
            events += reply['events']
            assert reply['next'] > after or reply['next'] == reply['through']
            after = reply['next']
            if after == reply['through']:
                return events

    def independent_events(events):
        assert [e['sequence'] for e in events] == list(range(1, len(events) + 1))
        by_id = {e['sequence']: e['data'] for e in events}
        for seq, batch in acknowledged.items():
            assert by_id[seq]['event'] == 'batch_stored' and by_id[seq]['batch'] == batch
        raw_count = 0
        for event in events:
            data = event['data']
            if data['event'] == 'batch_stored':
                batch = data['batch']; raw_count += 1
                assert batch == inputs[(batch['session'], batch['sequence'])]
            if data['event'] == 'parameters_stored':
                batch = data['batch']; raw = by_id[batch['raw_event']]['batch']
                assert batch['values'][0]['quality'] == 'good'
                assert abs(batch['values'][0]['value'] - raw['samples'][0]['value']['value'] / 10) < 1e-10
        assert raw_count >= len(acknowledged)

    def backup_events():
        events, pending, payload = [], None, b''
        for line in (profile / 'backup/events.jsonl').read_bytes().splitlines(keepends=True):
            if not line.endswith(b'\n'):
                break
            value = json.loads(line)
            if '_commit' in value:
                assert pending and value['_commit'] == pending['sequence'] == len(events) + 1
                assert zlib.crc32(payload) == value['crc32']
                events.append(pending); pending = None
            else:
                assert pending is None
                pending, payload = value, line
        return events

    def caught():
        status = rpc(profile, 'status')['status']
        saved = json.loads((profile / 'backup-status.json').read_text())
        return status['processor_position'] == status['last_raw_event'] and saved['position'] == status['event_sequence'] and not saved['error']

    try:
        current = core()
        config = json.loads((ROOT / 'plugins/calibration.example.json').read_text())
        config['parameters'] = config['parameters'][:1]
        config['parameters'][0].update(source='test', points=[dict(raw=0, value=0), dict(raw=10000, value=1000)])
        assert mutate(profile, 'save_calibration', expected_revision=0, map=config)['result'] == 'durable'
        processor = spawn('kern-processor', '--profile', profile)
        wait(lambda: rpc(profile, 'calibration')['active_revision'] == 1)
        stop(processor)
        source = mutate(profile, 'open_source', id='test', resource='SYNTHETIC',
                        expected_catalog_revision=0, channels=[dict(id=0, name='Raw', value_type='unsigned')])
        for i in range(1, 81):
            ingest(source['session'], i)
        assert len(catalog()['segments']) >= 8
        assert rpc(profile, 'status')['status']['processor_position'] < rpc(profile, 'status')['status']['last_raw_event']
        checks.append('Tiny persisted limit rotates repeatedly with interpreter and writers behind; acknowledged input continues')

        (profile / 'backup-settings.json').write_text(json.dumps(dict(revision=0, profile_id='a' * 32,
            directory='', compression='none', layout='legacy', utc_offset_minutes=240)))
        processor = spawn('kern-processor', '--profile', profile)
        backup = spawn('kern-recorder', '--profile', profile, '--mode', 'backup')
        csv_child = spawn('kern-recorder', '--profile', profile, '--mode', 'csv')
        wait(caught)
        before = catalog()
        sealed = {s['number']: hashlib.sha256((profile / ('measurements.redb' if s['number'] == 1 else
                    f"history/segment-{s['number']:08}.redb")).read_bytes()).hexdigest()
                  for s in before['segments'][:-1]}
        for i in range(81, 121):
            ingest(source['session'], i)
        wait(caught)
        expected = history(); independent_events(expected)
        stop(backup)  # The writer deliberately holds an exclusive archive lock on Windows.
        assert backup_events() == expected
        times = [e['data']['batch']['received_unix_ms'] for e in expected if e['data']['event'] == 'parameters_stored']
        plot = rpc(profile, 'plot', from_ms=min(times) - 1, to_ms=max(times) + 1, pixels=1024,
                   parameters=[config['parameters'][0]['id']])
        assert plot['result'] == 'plot' and plot['series'][0]['points'], plot
        stop(processor); stop(backup); stop(csv_child)
        checks.append('Interpreter, backup and CSV catch up across segment boundaries; Python CRC/input/formula oracle agrees with every saved event')

        baseline_segments = len(catalog()['segments'])
        def feed():
            for sequence in range(121, 501):
                if stop_feed.is_set():
                    break
                try:
                    ingest(source['session'], sequence)
                except (OSError, ValueError, KeyError):
                    break  # The process is deliberately killed while an acknowledgment may be uncertain.
        thread = threading.Thread(target=feed); thread.start()
        wait(lambda: len(catalog()['segments']) >= baseline_segments + 2)
        current.kill(); current.wait(timeout=10); stop_feed.set(); thread.join(timeout=10)
        assert not thread.is_alive()
        current = core()
        source = mutate(profile, 'open_source', id='test', resource='SYNTHETIC',
                        expected_catalog_revision=1, channels=[dict(id=0, name='Raw', value_type='unsigned')])
        for i in range(1, 11):
            ingest(source['session'], i)
        processor = spawn('kern-processor', '--profile', profile)
        backup = spawn('kern-recorder', '--profile', profile, '--mode', 'backup')
        csv_child = spawn('kern-recorder', '--profile', profile, '--mode', 'csv')
        wait(caught)
        expected = history(); independent_events(expected)
        stop(backup)
        records = backup_events(); assert records == expected
        for number, digest in sealed.items():
            file = profile / ('measurements.redb' if number == 1 else f'history/segment-{number:08}.redb')
            assert hashlib.sha256(file.read_bytes()).hexdigest() == digest
        stop(processor); wait(caught); stop(backup); stop(csv_child)
        records = backup_events(); independent_events(records)
        checks.append('Forced core termination during rotating ingestion preserves every acknowledged input; restart accepts a new source session; sealed files remain byte-identical')

        payload, rows, csv_cursor = b'', [], 0
        for line in (profile / 'exports/parameters.csv').read_bytes().splitlines(keepends=True)[1:]:
            if line.startswith(b'#commit,'):
                _, seq, crc = line.strip().split(b','); assert int(seq) > csv_cursor and zlib.crc32(payload) == int(crc)
                rows += list(csv.reader(io.StringIO(payload.decode()))); csv_cursor = int(seq); payload = b''
            else:
                payload += line
        assert len({(row[0], row[7]) for row in rows}) == len(rows)
        assert len(rows) == sum(e['data']['event'] == 'parameters_stored' for e in records)
        mutate(profile, 'stop'); current.wait(timeout=15); assert current.returncode == 0
        dumped = [json.loads(line) for line in cli('dump', '--profile', profile).stdout.splitlines()]
        assert dumped[:len(records)] == records
        cli('check', '--profile', profile)
        restored = qa / 'restored'
        cli('restore', '--input', profile / 'backup/events.jsonl', '--profile', restored, '--segment-bytes', 65536)
        assert len(catalog(restored)['segments']) > 1
        actual = [json.loads(line) for line in cli('dump', '--profile', restored).stdout.splitlines()]
        assert actual == records
        cli('check', '--profile', restored)
        checks.append('CSV commit CRCs have no duplicate rows; offline full check/dump and restore beyond one segment exactly match the independent JSONL reader')

        broken = qa / 'missing-segment'; shutil.copytree(restored, broken)
        (broken / 'history/segment-00000002.redb').unlink()
        cli('check', '--profile', broken, ok=False)
        damaged = qa / 'bad-manifest'; shutil.copytree(restored, damaged)
        manifest = damaged / 'history-manifest.json'; original = manifest.read_bytes(); manifest.write_bytes(original[:-1] + b'X')
        cli('check', '--profile', damaged, ok=False); assert manifest.read_bytes() == original[:-1] + b'X'
        checks.append('Missing referenced segment and corrupted manifest fail closed without replacing the source')

        sources = sorted([*list((ROOT / 'crates/engine/src').rglob('*.rs')),
                          *list((ROOT / 'crates/core/src').glob('*.rs')),
                          ROOT / 'crates/shell/src/health.rs', ROOT / 'crates/shell/Cargo.toml'])
        digest = hashlib.sha256()
        for file in sources:
            digest.update(file.relative_to(ROOT).as_posix().encode() + b'\0')
            digest.update(file.read_bytes().replace(b'\r\n', b'\n'))
        report = dict(schema=1, passed=True, stage='A01', date=datetime.now(timezone(timedelta(hours=4))).isoformat(timespec='seconds'),
                      checks=checks, segments=len(catalog()['segments']), restored_segments=len(catalog(restored)['segments']),
                      acknowledged_batches=len(acknowledged), backup_events=len(records), csv_rows=len(rows),
                      source_sha256=digest.hexdigest(), source_scope=[f.relative_to(ROOT).as_posix() for f in sources],
                      source_hash_method='Sorted listed paths, path UTF-8 + NUL + file bytes normalized CRLF to LF',
                      binary_sha256={name: hashlib.sha256((BIN / (name + '.exe')).read_bytes()).hexdigest()
                                     for name in ['kern-core', 'kern-processor', 'kern-recorder', 'kern-shell']},
                      not_checked=['Production profile/dist/COM', 'Physical power loss', 'Weak hardware/endurance', 'Automatic retention/deletion'])
        (qa / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        print(json.dumps(dict(passed=True, report=str(qa / 'report.json'))))
    finally:
        stop_feed.set()
        if thread:
            thread.join(timeout=10)
        for child in reversed(children):
            if child.poll() is None:
                child.kill(); child.wait(timeout=5)
        for log in logs:
            log.close()


if __name__ == '__main__':
    main()
