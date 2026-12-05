"""Build the pinned, self-contained macOS ARM64 recognition worker (AGPL-3.0-or-later)."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import urllib.request

from importlib.machinery import SourceFileLoader

ROOT = Path(__file__).resolve().parents[1]
REVISION = '9e7c93b181e66e9eef24d78a5fb823340e00d03e'
UPSTREAM_SHA = '087ed1c4014e2f181ac89c8ee32ef9d975a886d49a41362aed7f56882db6bc75'
JRE_URL = 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/'
JRE_NAME = 'OpenJDK21U-jre_aarch64_mac_hotspot_21.0.13.1_2.tar.gz'
JRE_SHA = '848feb1906c7de79de4f8391636042193fbd46eff86e26299506c4656f62c260'
JRE_SOURCE = 'OpenJDK21U-jdk-sources_21.0.13.1_2.tar.gz'
JRE_SOURCE_SHA = '427e3eaec042f61c93258b5a42c86f3ddbad45a2ba95132dd4a3e3c07414bc8c'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def fetch(url, path, sha):
    if not path.is_file() or digest(path) != sha:
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=120) as response, path.open('wb') as out:
            shutil.copyfileobj(response, out)
    if digest(path) != sha:
        raise ValueError('Downloaded artifact digest differs: ' + path.name)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--workdir', type=Path, default=ROOT / 'build/omr')
    args = parser.parse_args()
    if platform.system() != 'Darwin' or platform.machine() != 'arm64' or int(platform.mac_ver()[0].split('.')[0]) < 14:
        raise SystemExit('The pinned worker targets Apple Silicon macOS 14 or newer.')
    if sys.version_info[:3] != (3, 12, 14):
        raise SystemExit('Use Python 3.12.14 to build the pinned worker.')
    work = args.workdir.resolve()
    work.mkdir(parents=True, exist_ok=True)
    archive = work / 'score-reader.tar.gz'
    fetch('https://codeload.github.com/Luckolite/Sheet-Music-Recognition/tar.gz/' + REVISION, archive, UPSTREAM_SHA)
    upstream = work / ('Sheet-Music-Recognition-' + REVISION)
    # Start with exactly the reviewed upstream bytes on every build.
    if upstream.exists():
        shutil.rmtree(upstream)
    with tarfile.open(archive) as source:
        source.extractall(work, filter='data')
    runtime = upstream / 'src/sheet_music_recognition/runtime.py'
    text = runtime.read_text()
    old = 'if bundled and sys.platform == "win32" and platform.machine() == "AMD64":'
    assert old in text
    runtime.write_text(text.replace(old, '# Modified by Keyano: use the pinned LiteRT CPU backend on macOS ARM64.\n    if bundled:'))
    jre_archive = work / JRE_NAME
    fetch(JRE_URL + JRE_NAME, jre_archive, JRE_SHA)
    fetch(JRE_URL + JRE_SOURCE, work / JRE_SOURCE, JRE_SOURCE_SHA)
    output = work / 'runtime'
    output.mkdir(exist_ok=True)
    jre = output / 'jre'
    if not (jre / 'bin/java').is_file():
        extracted = work / 'jre-extract'
        extracted.mkdir(exist_ok=True)
        with tarfile.open(jre_archive) as source:
            source.extractall(extracted, filter='data')
        shutil.copytree(next(extracted.glob('*/Contents/Home')), jre, dirs_exist_ok=True)
    python = work / 'venv/bin/python'
    if not python.is_file():
        subprocess.run([sys.executable, '-m', 'venv', str(work / 'venv')], check=True)
    wheels = work / 'wheels'
    wheels.mkdir(exist_ok=True)
    for row in json.loads((ROOT / 'licenses/omr/python-packages.json').read_text()):
        fetch(row['url'], wheels / row['wheel'], row['sha256'])
    subprocess.run([str(python), '-m', 'pip', 'install', '--no-index', '--find-links', str(wheels),
                    '--no-deps', '--require-hashes', '-r', str(ROOT / 'scripts/requirements-omr.lock')], check=True)
    # The PyPI OpenCV wheel is intentionally NOT installed or redistributed.
    cv_builder = SourceFileLoader('keyano_opencv', str(ROOT / 'scripts/build-opencv.py')).load_module()
    cv_source = cv_builder.build(work, python)
    env = os.environ.copy()
    env['JAVA_HOME'] = str(jre)
    # javac is a build tool, not included in the small JRE. Use an installed JDK.
    build_env = os.environ.copy()
    if Path('/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home/bin/javac').is_file():
        build_env['JAVA_HOME'] = '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home'
    subprocess.run([sys.executable, str(upstream / 'scripts/build_java.py')], env=build_env, check=True)
    env['PYTHONPATH'] = str(upstream / 'src')
    command = [str(python), '-m', 'PyInstaller', '--noconfirm', '--clean', '--onedir',
               '--name', 'keyano-omr', '--distpath', str(output), '--workpath', str(work / 'freeze'),
               '--specpath', str(work), '--paths', str(upstream / 'src')]
    for package in ['sheet_music_recognition', 'rapidocr', 'ai_edge_litert', 'onnxruntime', 'pypdfium2', 'pypdfium2_raw']:
        command += ['--collect-all', package]
    for package in ['certifi', 'shapely']:
        command += ['--collect-data', package]
    for package in ['tensorflow', 'tkinter', 'matplotlib', 'IPython', 'readline']:
        command += ['--exclude-module', package]
    command += [str(ROOT / 'scripts/omr_worker.py')]
    with (work / 'freeze.log').open('wb') as log:
        subprocess.run(command, env=env, stdout=log, stderr=log, check=True)
    subprocess.run([str(output / 'keyano-omr/keyano-omr'), '--self-test'], check=True)
    # Keep local corresponding source for copyleft runtimes and libraries.
    # Immutable upstream references cover the remaining permissive components.
    sources = work / 'sources'
    sources.mkdir(exist_ok=True)
    shutil.copy2(cv_source, sources / cv_source.name)
    # Purge obsolete evaluation-only video-library sources from earlier builds.
    for old in sources.glob('ffmpeg-*'): old.unlink()
    fetch(JRE_URL + JRE_SOURCE, sources / JRE_SOURCE, JRE_SOURCE_SHA)
    artifacts = json.loads((ROOT / 'licenses/omr/source-artifacts.json').read_text())
    for row in artifacts:
        if row['file'].startswith(('geos-', 'eigen-', 'certifi-', 'tqdm-', 'ml_dtypes-', 'shapely-', 'pyclipper-')):
            fetch(row['url'], sources / row['file'], row['sha256'])
    # Exclude unused training checkpoints and generated build output, retain all
    # runtime model bytes, Java/Python sources, training tools and upstream notices.
    with tarfile.open(sources / 'score-reader-build-sources.tar.gz', 'w:gz') as bundle:
        for path in sorted(upstream.rglob('*')):
            rel = path.relative_to(upstream)
            if not path.is_file() or path.is_symlink() or any(p in {'build', '__pycache__', '.git'} for p in rel.parts):
                continue
            if path.name == 'weights.npz' or path.suffix in {'.pyc', '.jar'}:
                continue
            bundle.add(path, arcname='score-reader/' + rel.as_posix(), recursive=False)
    if (sources / 'notices').exists(): shutil.rmtree(sources / 'notices')
    shutil.copytree(ROOT / 'licenses/omr', sources / 'notices', ignore=shutil.ignore_patterns('.DS_Store', '__pycache__'))
    ledger = {p.relative_to(output).as_posix(): digest(p) for p in sorted(output.rglob('*')) if p.is_file() and p.name != 'BUILD-MANIFEST.json'}
    (output / 'BUILD-MANIFEST.json').write_text(json.dumps({'revision': REVISION, 'files': ledger}, indent=2) + '\n')
    print(output)


if __name__ == '__main__':
    main()
