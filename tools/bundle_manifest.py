"""Read-only bundle verification and Windows preflight; never inspect profile contents."""
from pathlib import Path, PurePosixPath
import argparse
import ctypes
import hashlib
import json
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BINARIES = {'kern-core': 'kern-core.exe', 'kern-shell': 'kern-shell.exe',
            'kern-ui-host': 'kern-ui-host.exe', 'kern-launch': 'kern-launch.exe',
            'im2480': 'plugins/im2480/im2480.exe', 'kern-processor': 'plugins/processor/kern-processor.exe',
            'kern-recorder': 'plugins/csv/kern-recorder.exe'}


def sha(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def source_identity():
    uplot = ROOT / 'third_party/uplot-1.6.32'
    paths = [ROOT / 'Cargo.toml', ROOT / 'Cargo.lock', ROOT / 'rust-toolchain.toml',
             uplot / 'uPlot.iife.min.js', uplot / 'uPlot.min.css']
    for folder in ['crates', 'tools', 'tests', 'plugins']:
        paths += [p for p in (ROOT / folder).rglob('*') if p.is_file()
                  and p.suffix in ('.rs', '.toml', '.js', '.cjs', '.css', '.html', '.py', '.json')
                  and p.name != 'config.json' and '__pycache__' not in p.parts]
    digest = hashlib.sha256()
    for p in sorted(paths):
        digest.update(p.relative_to(ROOT).as_posix().encode() + b'\0')
        digest.update(p.read_bytes().replace(b'\r\n', b'\n'))
    return dict(sha256=digest.hexdigest(), scope=[p.relative_to(ROOT).as_posix() for p in sorted(paths)])


def preflight(bundle):
    """Refuse in-use executables before *any* destination/source-notice writes.

    A fresh, versioned directory is the delivery path; this is a guard, not an
    atomic updater or permission to migrate an active profile.
    """
    if os.name != 'nt':
        raise RuntimeError('Prototype packaging preflight is accepted only on Windows')
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    kernel.CreateFileW.argtypes = [ctypes.c_wchar_p, ctypes.c_uint32, ctypes.c_uint32,
                                  ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_void_p]
    kernel.CreateFileW.restype = ctypes.c_void_p
    kernel.CloseHandle.argtypes = [ctypes.c_void_p]
    paths = list(BINARIES.values()) + ['plugins/backup/kern-recorder.exe', 'plugins/charts/kern-charts.exe']
    for rel in paths:
        target = Path(bundle) / rel
        if not target.exists():
            continue
        handle = kernel.CreateFileW(str(target), 0xC0000000, 0, None, 3, 0, None)
        if handle == ctypes.c_void_p(-1).value:
            raise RuntimeError('Bundle executable is in use or not writable; use a fresh output directory: ' + rel)
        kernel.CloseHandle(handle)


def manifest(bundle, resources):
    return dict(schema=2, version='0.1.0', stage='U7',
                revision=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
                worktree_dirty=bool(subprocess.check_output(['git', 'status', '--porcelain'], cwd=ROOT)),
                source=source_identity(),
                files={rel: dict(bytes=(bundle / rel).stat().st_size, sha256=sha(bundle / rel))
                       for rel in sorted(resources)})


def verify(bundle, check_source=False, check_release=False):
    bundle = Path(bundle).resolve()
    path = bundle / 'manifest.json'
    if path.stat().st_size > 2 * 1024 * 1024:
        raise ValueError('Bundle manifest exceeds 2 MiB')
    value = json.loads(path.read_text(encoding='utf8'))
    if value.get('schema') != 2 or value.get('stage') != 'U7' or not isinstance(value.get('files'), dict) or not 1 <= len(value['files']) <= 4096:
        raise ValueError('Unsupported bundle manifest')
    identities = set()
    for name, info in value['files'].items():
        rel = PurePosixPath(name)
        if not name or str(rel) != name or '\\' in name or ':' in name or rel.is_absolute() or '..' in rel.parts or name.lower() in identities:
            raise ValueError('Unsafe/duplicate bundle resource')
        identities.add(name.lower())
        target = bundle / name
        if any(p.is_symlink() or (hasattr(p, 'is_junction') and p.is_junction()) for p in [target, *target.parents] if p != bundle and bundle in p.parents):
            raise ValueError('Linked bundle resource')
        if not target.is_file() or target.stat().st_size != info['bytes'] or sha(target) != info['sha256']:
            raise ValueError('Bundle resource mismatch: ' + name)
    if not set(BINARIES.values()).union({'plugins/backup/kern-recorder.exe', 'plugins/charts/plugin.json'}).issubset(value['files']):
        raise ValueError('Required bundle component missing')
    if check_source and value['source'] != source_identity():
        raise ValueError('Bundle packaging source differs from current tree')
    if check_release:
        for name, rel in BINARIES.items():
            if sha(ROOT / 'target/release' / (name + '.exe')) != value['files'][rel]['sha256']:
                raise ValueError('Bundle executable differs from tested release: ' + name)
        if sha(bundle/'plugins/backup/kern-recorder.exe') != sha(bundle/'plugins/csv/kern-recorder.exe'):
            raise ValueError('Writer executables differ')
    return dict(passed=True, files=len(value['files']), source_sha256=value['source']['sha256'],
                binaries={n: value['files'][r]['sha256'] for n, r in BINARIES.items()})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('bundle', type=Path)
    parser.add_argument('--source', action='store_true')
    parser.add_argument('--release', action='store_true')
    args = parser.parse_args()
    print(json.dumps(verify(args.bundle, args.source, args.release)))
