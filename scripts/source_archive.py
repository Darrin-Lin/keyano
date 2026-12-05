"""Exact, reproducible source snapshots; private inputs and build caches excluded."""
from pathlib import Path
import gzip
import hashlib
import io
import json
import os
import tarfile

FILES = ('README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', '_headers',
         'index.html', 'credits.html', 'build.py', 'build-desktop.sh', 'package_macos.py',
         'package.json', 'package-lock.json', '.gitignore', '.gitattributes')
DIRS = ('src', 'scripts', 'crates', 'docs', 'tests', 'licenses', 'src-tauri')
SKIP = {'.git', 'target', 'gen', 'node_modules', '__pycache__', '.DS_Store'}

def sources(root):
    result = [root / name for name in FILES]
    for name in DIRS:
        for directory, folders, files in os.walk(root / name, followlinks=False):
            folders[:] = sorted(f for f in folders if f not in SKIP and not (Path(directory) / f).is_symlink())
            result += [Path(directory) / f for f in files if f not in SKIP and not f.endswith(('.pyc', '.swp', '.log'))]
    result = sorted(set(result), key=lambda p: p.relative_to(root).as_posix())
    for p in result:
        if p.is_symlink() or p.name.startswith(('.env', '.dev.vars')):
            raise ValueError(f'Unsafe source input: {p.relative_to(root)}')
        if not p.is_file():
            raise ValueError(f'Missing source input: {p.relative_to(root)}')
    return result

def add(archive, name, data, executable=False):
    info = tarfile.TarInfo('keyano/' + name)
    info.size = len(data)
    info.mode = 0o755 if executable else 0o644
    archive.addfile(info, io.BytesIO(data))

def windows_binary(name):
    path = Path(name)
    return path.parts[0].startswith(('windows_', 'windows-', 'winapi-', 'webview2-')) and path.suffix.lower() in {'.a', '.lib', '.dll', '.exe', '.pdb'}


def write_source(root, output, vendor=None, extras=None):
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = {'license': 'AGPL-3.0-or-later', 'files': {}}
    with output.open('wb') as stream, gzip.GzipFile(filename='', mode='wb', fileobj=stream, mtime=0, compresslevel=6) as compressed, tarfile.open(fileobj=compressed, mode='w') as archive:
        for p in sources(root):
            name, data = p.relative_to(root).as_posix(), p.read_bytes()
            manifest['files'][name] = hashlib.sha256(data).hexdigest()
            add(archive, name, data, bool(p.stat().st_mode & 0o111))
        if extras:
            manifest['externalFiles'] = {}
            for p in sorted(extras.rglob('*')):
                if p.is_symlink(): raise ValueError('Symlink in extra corresponding source')
                if p.is_file():
                    name = 'third-party/omr/' + p.relative_to(extras).as_posix()
                    data = p.read_bytes()
                    manifest['externalFiles'][name] = hashlib.sha256(data).hexdigest()
                    add(archive, name, data)
        add(archive, 'SOURCE-MANIFEST.json', (json.dumps(manifest, indent=2) + '\n').encode())
        if vendor:
            omitted = []
            for p in sorted(vendor.rglob('*')):
                if p.is_symlink(): raise ValueError('Symlink in vendored Rust source')
                if not p.is_file(): continue
                name = p.relative_to(vendor).as_posix()
                if windows_binary(name):
                    omitted.append(name)
                    continue
                data = p.read_bytes()
                if p.name == '.cargo-checksum.json':
                    checksums = json.loads(data)
                    crate = p.parent.name
                    checksums['files'] = {k:v for k,v in checksums['files'].items() if not windows_binary(crate + '/' + k)}
                    data = json.dumps(checksums, sort_keys=True).encode()
                add(archive, 'vendor/rust/' + name, data, bool(p.stat().st_mode & 0o111))
            add(archive, 'vendor/KEYANO-OMISSIONS.json', (json.dumps({'reason':'Windows-only binary redistributables are not used by the audited macOS build. Source and manifests are retained; checksum file lists omit these binaries. Other platforms require a separate dependency audit.', 'files':omitted}, indent=2)+'\n').encode())
            add(archive, '.cargo/config.toml', b'[source.crates-io]\nreplace-with = "vendored-sources"\n[source.vendored-sources]\ndirectory = "vendor/rust"\n')
    return manifest

def verify_source(root, path):
    expected = {p.relative_to(root).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in sources(root)}
    with tarfile.open(path, 'r:gz') as archive:
        manifest = json.load(archive.extractfile('keyano/SOURCE-MANIFEST.json'))
        if manifest['files'] != expected: raise ValueError('Source snapshot differs from build inputs')
        members = archive.getmembers()
        if any(not m.isfile() or not m.name.startswith('keyano/') or '..' in Path(m.name).parts for m in members):
            raise ValueError('Unsafe source archive member')
        if len({m.name for m in members}) != len(members): raise ValueError('Duplicate source member')
        if {m.name for m in members} != {'keyano/' + n for n in expected} | {'keyano/SOURCE-MANIFEST.json'}:
            raise ValueError('Unexpected or omitted source archive file')
        for name, digest in expected.items():
            if hashlib.sha256(archive.extractfile('keyano/' + name).read()).hexdigest() != digest:
                raise ValueError('Source archive digest mismatch: ' + name)
    return manifest
