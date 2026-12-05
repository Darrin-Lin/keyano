"""Package the compiled Rust executable as a local, ad-hoc-signed macOS app."""
from pathlib import Path
import argparse
import hashlib
import json
import plistlib
import shutil
import sys
import subprocess
import os
from scripts.source_archive import write_source

if sys.platform != 'darwin':
    raise SystemExit('This packager requires macOS.')
root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--debug', action='store_true')
parser.add_argument('--omr-dir', type=Path, default=root / 'build/omr')
args = parser.parse_args()
omr = args.omr_dir.resolve()
runtime = omr / 'runtime'
subprocess.run([sys.executable, str(root / 'scripts/check-omr.py'), str(runtime)], check=True)
ledger = json.loads((runtime / 'BUILD-MANIFEST.json').read_text())
for name, expected in ledger['files'].items():
    path = runtime / name
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise SystemExit('Recognition runtime changed: ' + name)
if not (omr / 'sources/score-reader-build-sources.tar.gz').is_file():
    raise SystemExit('Build recognition worker and corresponding sources first.')
profile = 'debug' if args.debug else 'release'
binary = root / 'src-tauri/target' / profile / 'keylight'
config = json.loads((root / 'src-tauri/tauri.conf.json').read_text())
rust_vendor = root / 'build/source-vendor'
task_env = os.environ.copy()
if shutil.which('rustup'):
    cargo = subprocess.check_output(['rustup', 'which', 'cargo'], text=True).strip()
    task_env['PATH'] = str(Path(cargo).parent) + os.pathsep + task_env.get('PATH', '')
else:
    cargo = 'cargo'
with (root / 'build/source-vendor.log').open('wb') as log:
    subprocess.run([cargo, 'vendor', '--locked', '--offline', '--versioned-dirs', str(rust_vendor),
                    '--manifest-path', str(root / 'src-tauri/Cargo.toml')], env=task_env, check=True,
                   stdout=subprocess.DEVNULL, stderr=log)
if not binary.is_file():
    raise SystemExit('Build src-tauri/Cargo.toml first.')
app = root / 'build/Keyano.app/Contents'
(app / 'MacOS').mkdir(parents=True, exist_ok=True)
(app / 'Resources').mkdir(exist_ok=True)
write_source(root, app / 'Resources/source/keyano-source.tar.gz', vendor=rust_vendor, extras=omr / 'sources')
for name in ['LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md']:
    shutil.copy2(root / name, app / 'Resources' / name)
old_licenses = app / 'Resources/licenses'
if old_licenses.exists():
    shutil.rmtree(old_licenses)
shutil.copytree(root / 'licenses', old_licenses)
staged = app / 'MacOS/.keylight.new'
shutil.copy2(binary, staged)
if not args.debug:
    subprocess.run(['/usr/bin/strip', '-x', str(staged)], check=True)
staged.replace(app / 'MacOS/keylight')
(app / 'MacOS/keylight').chmod(0o755)
shutil.copy2(root / 'src-tauri/icons/icon.icns', app / 'Resources/keyano.icns')
# Remove resources left by older local packages as well as future builds.
old_engine = app / 'Resources/omr'
if old_engine.exists():
    shutil.rmtree(old_engine)
shutil.copytree(runtime, old_engine, symlinks=True)
for path in old_engine.rglob('*'):
    if any(bad in path.name.lower() for bad in ['audiveris', 'jai_imageio', 'jai-imageio', 'jj2000']):
        raise SystemExit('Unreviewed OMR component: ' + str(path))
with (app / 'Info.plist').open('wb') as stream:
    plistlib.dump({
        'CFBundleExecutable': 'keylight',
        'CFBundleIdentifier': config['identifier'],
        'CFBundleName': config['productName'],
        'CFBundleDisplayName': config['productName'],
        'CFBundlePackageType': 'APPL',
        'CFBundleIconFile': 'keyano.icns',
        'CFBundleShortVersionString': config['version'],
        'CFBundleVersion': '3',
        'LSMinimumSystemVersion': '14.0',
        'NSHighResolutionCapable': True,
    }, stream)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app.parent)], check=True)
subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(app.parent)], check=True)
print(app.parent)
