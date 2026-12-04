"""Package the compiled Rust executable as a local, ad-hoc-signed macOS app."""
from pathlib import Path
import argparse
import json
import plistlib
import shutil
import sys
import subprocess

if sys.platform != 'darwin':
    raise SystemExit('This packager requires macOS.')
root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--debug', action='store_true')
args = parser.parse_args()
profile = 'debug' if args.debug else 'release'
binary = root / 'src-tauri/target' / profile / 'keylight'
config = json.loads((root / 'src-tauri/tauri.conf.json').read_text())
if not binary.is_file():
    raise SystemExit('Build src-tauri/Cargo.toml first.')
app = root / 'build/Keyano.app/Contents'
(app / 'MacOS').mkdir(parents=True, exist_ok=True)
(app / 'Resources').mkdir(exist_ok=True)
staged = app / 'MacOS/.keylight.new'
shutil.copy2(binary, staged)
if not args.debug:
    subprocess.run(['/usr/bin/strip', '-x', str(staged)], check=True)
staged.replace(app / 'MacOS/keylight')
(app / 'MacOS/keylight').chmod(0o755)
shutil.copy2(root / 'src-tauri/icons/icon.icns', app / 'Resources/keyano.icns')
omr_source = root / 'vendor/omr/Audiveris.app'
if not omr_source.is_dir():
    raise SystemExit('Missing offline OMR engine. Run scripts/setup-omr.py first.')
subprocess.run(['/usr/bin/ditto', str(omr_source), str(app / 'Resources/omr/Audiveris.app')], check=True)
for name in ['NOTICE.txt', 'LICENSE.txt', 'eng.traineddata', 'TESSDATA-LICENSE.txt']:
    shutil.copy2(root / 'vendor/omr' / name, app / 'Resources/omr' / name)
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
        'LSMinimumSystemVersion': '12.3',
        'NSHighResolutionCapable': True,
    }, stream)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app.parent)], check=True)
print(app.parent)
