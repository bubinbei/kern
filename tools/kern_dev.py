"""Live UI and process-plugin development against a bundle's isolated profile (Windows)."""
import argparse
from contextlib import contextmanager
from dataclasses import dataclass
import filecmp
import json
import msvcrt
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit, parse_qs
from urllib.request import Request, urlopen

from core_rpc import mutate, rpc

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def exclusive(path):
    with path.open('a+b') as handle:
        handle.seek(0)
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise RuntimeError(f'Another development action holds {path.name}') from exc
        try:
            yield
        finally:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def dev_host(profile):
    ui = json.loads((profile / 'ui-endpoint.json').read_text(encoding='utf8'))
    url = urlsplit(ui['url'])
    if url.scheme != 'http' or url.hostname != '127.0.0.1':
        raise ValueError('Expected a local UI host')
    key = parse_qs(url.fragment)['access'][0]
    request = Request(f'http://{url.netloc}/api/dev-version', headers={'X-Kern-Key': key})
    with urlopen(request, timeout=3) as response:
        if len(response.read(64)) != 16:
            raise RuntimeError('Isolated profile must be started in development mode')


def inventory(profile):
    deadline = time.monotonic() + 8
    while True:
        reply = mutate(profile, 'plugins')
        if reply['result'] == 'plugins':
            return {p['id']: p for p in reply['plugins'] if p['kind'] == 'native' and not p['required']}
        if reply.get('code') != 'timeout' or time.monotonic() >= deadline:
            raise RuntimeError(reply.get('message', 'Core plugin inventory unavailable'))


def control(profile, plugin, action):
    reply = mutate(profile, 'plugin_control', id=plugin, action=action)
    if reply['result'] == 'accepted':
        return
    if reply.get('code') == 'timeout' and action in {'start', 'stop'}:
        # A queued command can still finish after its reply deadline. Check
        # supervisor state rather than sending another start/stop.
        deadline = time.monotonic() + 8
        while True:
            state = inventory(profile).get(plugin)
            if state is not None and (state['pid'] is not None) == (action == 'start'):
                return
            if state is None or time.monotonic() >= deadline:
                break
            time.sleep(.15)
    raise RuntimeError(reply.get('message', action + ' failed'))


def python_sources(folder):
    for base, dirs, files in os.walk(folder):
        base = Path(base)
        dirs[:] = [name for name in dirs if name not in {'__pycache__', 'site-packages', '.git'}
                   and not (base / name / 'pyvenv.cfg').exists()
                   and (base / name).resolve().is_relative_to(folder)]
        for name in sorted(files):
            path = base / name
            if path.suffix == '.py' and path.resolve().is_relative_to(folder):
                yield path


@dataclass(frozen=True)
class Package:
    id: str
    exe: Path
    folder: Path
    build: Path

    def snapshot(self):
        paths = list(python_sources(self.folder))
        if self.build.is_file():
            paths.append(self.build)
        result = {}
        for path in paths:
            info = path.stat()
            result[path] = (info.st_size, info.st_mtime_ns)
        return result


def packages(bundle, profile):
    known = inventory(profile)
    found = {}
    for manifest in (bundle / 'plugins').glob('*/plugin.json'):
        data = json.loads(manifest.read_text(encoding='utf-8-sig'))
        if data.get('id') not in known:
            continue
        folder = manifest.parent.resolve()
        exe = (folder / data['executable']).resolve()
        if not folder.is_relative_to(bundle / 'plugins') or not exe.is_relative_to(folder):
            raise ValueError('A plugin path leaves the bundle')
        if data['id'] in found:
            raise ValueError('Duplicate plugin ID in development bundle')
        found[data['id']] = Package(data['id'], exe, folder, ROOT / 'target/release' / exe.name)
    return found


def reload_plugin(profile, pkg, binary=None):
    with exclusive(profile / ('dev-reload-' + pkg.id + '.lock')), tempfile.TemporaryDirectory(dir=pkg.folder) as temp:
        # Compile before stopping the current instance. CPython can reuse old bytecode
        # for two same-size edits made in the same second.
        scripts = list(python_sources(pkg.folder))
        for script in scripts:
            compile(script.read_bytes(), str(script), 'exec')
        staged = None
        backup = Path(temp) / 'previous.exe'
        if binary is not None and not filecmp.cmp(binary, pkg.exe, shallow=False):
            staged = Path(temp) / 'candidate.exe'
            shutil.copyfile(binary, staged)
            shutil.copyfile(pkg.exe, backup)
        current = inventory(profile)[pkg.id]
        running = current['pid'] is not None
        if running:
            control(profile, pkg.id, 'stop')
            deadline = time.monotonic() + 8
            while inventory(profile)[pkg.id]['pid'] is not None:
                if time.monotonic() >= deadline:
                    raise TimeoutError(pkg.id + ' did not stop')
                time.sleep(.1)
        replaced = False
        try:
            for script in scripts:
                for cache in (script.parent / '__pycache__').glob(script.stem + '.*.pyc'):
                    cache.unlink(missing_ok=True)
            if staged:
                os.replace(staged, pkg.exe)
                replaced = True
            if running:
                control(profile, pkg.id, 'start')
        except Exception:
            if replaced:
                os.replace(backup, pkg.exe)
            if running and inventory(profile)[pkg.id]['pid'] is None:
                control(profile, pkg.id, 'start')
            raise
        print(f'{pkg.id}: ' + ('restarted' if running else 'kept stopped'), flush=True)


def watch(bundle, profile):
    catalog = packages(bundle, profile)
    baseline = {name: pkg.snapshot() for name, pkg in catalog.items()}
    pending = {}
    session = (profile / 'endpoint.json').read_bytes()
    print('Watching UI files, package Python scripts and release plugin builds. Ctrl+C ends monitoring.', flush=True)
    while True:
        try:
            if (profile / 'endpoint.json').read_bytes() != session:
                break
        except FileNotFoundError:
            break
        for name, pkg in catalog.items():
            try:
                current = pkg.snapshot()
            except FileNotFoundError:  # Atomic saves/builds may replace a file between stat calls.
                continue
            if current == baseline[name]:
                pending.pop(name, None)
                continue
            if pending.get(name) != current:
                pending[name] = current
                continue
            binary = pkg.build if pkg.build in current and current[pkg.build] != baseline[name].get(pkg.build) else None
            try:
                edited = {p for p in current.keys() | baseline[name].keys()
                          if current.get(p) != baseline[name].get(p)}
                if edited != {pkg.build} or (binary and not filecmp.cmp(binary, pkg.exe, shallow=False)):
                    reload_plugin(profile, pkg, binary)
            except (OSError, RuntimeError, ValueError, SyntaxError, KeyError) as exc:
                print(f'{name}: {exc}. Fix and save again, or use restart.', file=sys.stderr, flush=True)
            baseline[name] = current
            pending.pop(name, None)
        time.sleep(.6)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['run', 'restart'])
    parser.add_argument('plugin', nargs='?')
    parser.add_argument('--bundle', required=True, type=Path)
    parser.add_argument('--binary', type=Path)
    parser.add_argument('--no-window', action='store_true')
    args = parser.parse_args()
    bundle = args.bundle.resolve()
    profile = bundle / 'data/isolated'
    if not (bundle / 'kern-launch.exe').is_file():
        parser.error('Missing bundled kern-launch.exe')
    if args.action == 'restart':
        dev_host(profile)
        catalog = packages(bundle, profile)
        if args.plugin not in catalog:
            parser.error('Choose a process plugin: ' + ', '.join(catalog))
        reload_plugin(profile, catalog[args.plugin], args.binary)
        return
    if args.plugin or args.binary:
        parser.error('Only restart accepts a plugin ID and binary')
    profile.mkdir(parents=True, exist_ok=True)
    with exclusive(profile / 'dev-monitor.lock'):
        # An already running release host cannot inherit the development environment.
        try:
            live = rpc(profile, 'status').get('result') == 'status'
        except (OSError, ValueError):
            live = False
        if live:
            dev_host(profile)
        subprocess.run([bundle / 'kern-launch.exe', '--profile', profile, '--open',
                        '0' if args.no_window else '1'], cwd=bundle, check=True,
                       env={**os.environ, 'KERN_DEV_ROOT': str(ROOT)})
        dev_host(profile)
        watch(bundle, profile)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, ValueError, KeyError) as exc:
        sys.exit(f'KERN dev: {exc}')
