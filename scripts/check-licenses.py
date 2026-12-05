"""Check the reviewed AGPL distribution policy and retained dependency notices."""
from pathlib import Path
import hashlib
import json
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
LICENSE = 'AGPL-3.0-or-later'
assert 'GNU AFFERO GENERAL PUBLIC LICENSE' in (ROOT / 'LICENSE').read_text()
assert json.loads((ROOT / 'package.json').read_text())['license'] == LICENSE
assert json.loads((ROOT / 'package-lock.json').read_text())['packages']['']['license'] == LICENSE
for name in ['src-tauri/Cargo.toml', 'crates/keyano-core/Cargo.toml']:
    assert tomllib.loads((ROOT / name).read_text())['package']['license'] == LICENSE

# These are the expressions in the reviewed, resolved macOS dependency graph.
# An unknown license requires review instead of being silently accepted.
PERMISSIVE = {'MIT', 'Apache-2.0', 'Apache-2.0 AND MIT', 'MIT OR Apache-2.0',
 'Apache-2.0 OR MIT', 'Apache-2.0 / MIT', 'MIT/Apache-2.0', 'BSD-3-Clause',
 'BSD-3-Clause AND MIT', 'BSD-3-Clause/MIT', 'Unlicense OR MIT', 'Unlicense/MIT',
 'Zlib', 'MIT OR Apache-2.0 OR Zlib', 'MIT OR Zlib OR Apache-2.0',
 'Zlib OR Apache-2.0 OR MIT', '0BSD OR MIT OR Apache-2.0',
 'CC0-1.0 OR MIT-0 OR Apache-2.0', 'Unicode-3.0',
 '(MIT OR Apache-2.0) AND Unicode-3.0', 'ISC'}
rust = json.loads((ROOT / 'licenses/rust-sources.json').read_text())
web = json.loads((ROOT / 'licenses/web-packages.json').read_text())
source_refs = json.loads((ROOT / 'licenses/web-source-archives.json').read_text())
assert {(r['name'], r['version']) for r in source_refs} == {(r['name'], r['version']) for r in web}
mpl = []
for row in rust:
    assert row['license'] in PERMISSIVE | {'MPL-2.0'}, (row['name'], row['license'])
    assert row['notices'], ('No retained license', row['name'])
    if row['license'] == 'MPL-2.0': mpl.append(row['name'])
    for notice in row['notices']:
        path = ROOT / notice['file']
        assert path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == notice['sha256'], path
for row in web:
    assert row['license'] in PERMISSIVE, (row['name'], row['license'])
    for name in row['licenseFiles']:
        assert hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == row['licenseSha256'][name], name

if len(sys.argv) > 1:
    metadata = json.loads(Path(sys.argv[1]).read_text())
    resolved = {node['id'] for node in metadata['resolve']['nodes']}
    actual = {(p['name'], p['version']) for p in metadata['packages'] if p['id'] in resolved and p['source']}
    reviewed = {(p['name'], p['version']) for p in rust}
    assert actual == reviewed, ('Native dependency inventory changed', actual ^ reviewed)
    for package in metadata['packages']:
        if package['id'] not in resolved or package['license'] != 'MPL-2.0': continue
        root = Path(package['manifest_path']).parent
        for path in root.rglob('*.rs'):
            assert 'Incompatible With Secondary Licenses' not in path.read_text(), ('MPL Exhibit B', path)
print(f'PASS: AGPL metadata; {len(web)} web packages; {len(rust)} macOS Rust packages; {len(mpl)} MPL source obligations retained.')
