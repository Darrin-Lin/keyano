"""AGPL-3.0-or-later: verify the reviewed recognition inputs and native closure."""
from pathlib import Path
import argparse
import hashlib
import json
import subprocess

ROOT = Path(__file__).resolve().parents[1]
def sha(path):
    with path.open('rb') as stream: return hashlib.file_digest(stream, 'sha256').hexdigest()

def check(runtime=None):
    base = ROOT / 'licenses/omr'
    rows = json.loads((base / 'python-packages.json').read_text())
    assert all(r['name'] not in {'opencv-python', 'opencv-python-headless', 'tensorflow'} for r in rows)
    for row in rows:
        assert row['reviewed_license'] and row['scope'] in {'runtime', 'build tool'}
        assert row['source'].startswith('https://'), row['name']
        assert row['notices'], row['name']
        for notice in row['notices']:
            assert sha(ROOT / notice['file']) == notice['sha256'], notice['file']
    notices = json.loads((base / 'notices-manifest.json').read_text())
    actual_notices = {p.relative_to(base).as_posix() for p in base.rglob('*') if p.is_file() and p.name not in {'notices-manifest.json', '.DS_Store'}}
    assert actual_notices == set(notices), 'Retained notice inventory changed'
    for name, expected in notices.items():
        assert sha(base / name) == expected, name
    cv = json.loads((base / 'opencv-build.json').read_text())
    assert all(cv['cmake'][k] == 'OFF' for k in ['WITH_FFMPEG', 'WITH_QT', 'WITH_GSTREAMER', 'WITH_OPENJPEG'])
    for name in ['NOTICE.md', 'python/LICENSE', 'python/LICENSE-stdlib.txt', 'python/OpenSSL-LICENSE.txt',
                 'python/mpdecimal-COPYRIGHT.txt', 'java/java.base/LICENSE', 'opencv/LICENSE', 'score-reader/NOTICE']:
        assert (base / name).is_file(), name
    if runtime:
        ledger = json.loads((runtime / 'BUILD-MANIFEST.json').read_text())
        actual = {p.relative_to(runtime).as_posix() for p in runtime.rglob('*') if p.is_file() and p.name != 'BUILD-MANIFEST.json'}
        assert actual == set(ledger['files']), 'Frozen runtime file set changed'
        for path in runtime.rglob('*'):
            if path.is_symlink(): assert path.resolve().is_relative_to(runtime.resolve()), path
        for name, expected in ledger['files'].items(): assert sha(runtime / name) == expected, name
        internal = runtime / 'keyano-omr/_internal'
        assert not (internal / 'cv2/.dylibs').exists(), 'Unreviewed OpenCV codec closure'
        for path in runtime.rglob('*'):
            lower = path.name.lower()
            assert not any(b in lower for b in ['audiveris', 'jj2000', 'jai-imageio', 'libx264', 'libx265', 'libavcodec', 'libgnutls', 'libquadmath', 'libgfortran']), path
            if path.is_file() and not path.is_symlink() and (path.suffix in {'.so', '.dylib'} or path.name in {'java','keyano-omr','Python'}):
                result = subprocess.run(['/usr/bin/otool', '-L', str(path)], text=True, capture_output=True, check=True)
                for line in result.stdout.splitlines()[1:]:
                    library = line.strip().split(' (', 1)[0]
                    assert not library.startswith('/') or library.startswith(('/System/Library/', '/usr/lib/')), (path, library)
        for model in json.loads((base / 'engine.json').read_text())['ocr_models']:
            assert sha(internal / 'rapidocr/models' / model['file']) == model['sha256']
    print(f'PASS: {len(rows)} pinned Python inputs; minimal OpenCV; retained runtime notices' + ('; frozen native closure' if runtime else ''))

if __name__ == '__main__':
    parser=argparse.ArgumentParser();parser.add_argument('runtime',type=Path,nargs='?');args=parser.parse_args();check(args.runtime)
