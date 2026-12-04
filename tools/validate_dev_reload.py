"""End-to-end development reload on a new synthetic Windows profile. Build release first."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

from core_rpc import mutate, rpc
from kern_dev import ROOT, control, inventory


def wait(check):
    deadline = time.monotonic() + 18
    while time.monotonic() < deadline:
        try:
            if value := check():
                return value
        except (OSError, KeyError, ValueError):
            pass
        time.sleep(.15)
    raise TimeoutError('Development fixture did not progress')


def run():
    base = ROOT / 'target/qa'
    base.mkdir(parents=True, exist_ok=True)
    qa = Path(tempfile.mkdtemp(prefix='dev-reload-', dir=base))
    source = qa / 'source'
    release = source / 'target/release'
    bundle = qa / 'bundle'
    profile = bundle / 'data/isolated'
    release.mkdir(parents=True)
    bundle.mkdir()
    for rel in ['crates/ui-host/web', 'crates/charts/web', 'third_party/uplot-1.6.32']:
        shutil.copytree(ROOT / rel, source / rel)
    for name in ['kern-core', 'kern-shell', 'kern-ui-host', 'kern-launch']:
        shutil.copy(ROOT / 'target/release' / (name + '.exe'), bundle)
    for name in ['charts', 'processor', 'synthetic']:
        folder = bundle / 'plugins' / name
        shutil.copytree(ROOT / 'plugins' / name, folder)
        exe = json.loads((folder / 'plugin.json').read_text(encoding='utf8')).get('executable')
        if exe:
            shutil.copy(ROOT / 'target/release' / exe, folder)
    probe = bundle / 'plugins/probe'
    probe.mkdir()
    subprocess.run([sys.executable, '-m', 'venv', '--without-pip', probe / 'venv'], check=True)
    manifest = dict(schema=1, protocol=1, id='probe', name='probe', version='1',
                    executable='venv/Scripts/python.exe', args=['entry.py'])
    (probe / 'plugin.json').write_text(json.dumps(manifest))
    script = probe / 'entry.py'
    code = "from pathlib import Path\nimport sys\nPath('version').write_text('one')\nsys.stdin.readline()\n"
    script.write_text(code)
    native = bundle / 'plugins/native'
    native.mkdir()
    (native / 'plugin.json').write_text(json.dumps({**manifest, 'id': 'native', 'name':'native',
                                                   'executable':'dev-probe.exe','args':[]}))
    candidate = release / 'dev-probe.exe'
    def build(version):
        rust = qa / 'probe.rs'
        rust.write_text('fn main() { std::fs::write("version", "' + version + '").unwrap();'
                        'std::io::stdin().read_line(&mut String::new()).unwrap(); }')
        subprocess.run(['rustc', rust, '-o', candidate], check=True, cwd=qa)
    build('one')
    shutil.copyfile(candidate, native / candidate.name)
    log = qa / 'monitor.log'
    command = "import sys; from pathlib import Path; sys.path.insert(0, 'tools'); import kern_dev; kern_dev.ROOT=Path(sys.argv.pop(1)); kern_dev.main()"
    with log.open('w') as stream:
        monitor = subprocess.Popen([sys.executable, '-c', command, source, 'run', '--bundle', bundle, '--no-window'],
                                   stdout=stream, stderr=stream, cwd=ROOT)
        try:
            wait(lambda: 'Watching UI' in log.read_text(errors='replace'))
            def pid(name):
                return inventory(profile)[name]['pid']
            for name in ('probe', 'native', 'kern.synthetic'):
                control(profile, name, 'start')
            wait(lambda: (probe / 'version').read_text() == 'one')
            wait(lambda: (native / 'version').read_text() == 'one')
            session = (profile / 'endpoint.json').read_bytes()
            services = {name: pid(name) for name in ('processor', 'kern.synthetic')}
            assert all(services.values())
            def raw_batches():
                return rpc(profile, 'status')['status']['raw_batches']
            recorded = wait(raw_batches)
            before = pid('probe')
            script.write_text('def broken(:')
            wait(lambda: 'Fix and save again' in log.read_text(errors='replace'))
            assert pid('probe') == before
            script.write_text(code.replace('one', 'two'))
            wait(lambda: (probe / 'version').read_text() == 'two')
            assert pid('probe') != before
            before = pid('native')
            build('two')
            wait(lambda: (native / 'version').read_text() == 'two')
            assert pid('native') != before
            assert raw_batches() > recorded
            recorded = raw_batches()
            before = pid('native')
            subprocess.run([sys.executable, ROOT / 'tools/kern_dev.py', 'restart', 'native', '--bundle', bundle], check=True)
            assert pid('native') and pid('native') != before
            control(profile, 'probe', 'stop')
            wait(lambda: pid('probe') is None)
            script.write_text(code)
            wait(lambda: 'probe: kept stopped' in log.read_text(errors='replace'))
            assert pid('probe') is None
            subprocess.run(['node', ROOT / 'tools/validate_dev_reload_browser.cjs', profile, source], check=True, timeout=60)
            assert (profile / 'endpoint.json').read_bytes() == session
            assert services == {name: pid(name) for name in services}
            assert raw_batches() > recorded
            print('Python edit, syntax error, Rust rebuild, manual restart, disabled plugin and stable core/source verified.')
        finally:
            if (profile / 'endpoint.json').exists():
                stopped = mutate(profile, 'stop')
                assert stopped['result'] == 'durable', stopped
            try:
                monitor.wait(timeout=15)
            except subprocess.TimeoutExpired:
                monitor.terminate()
                monitor.wait()
        assert monitor.returncode == 0, log


if __name__ == '__main__':
    run()
