"""Check the tracked source and clean static output before publication.

Uses only Python's standard library and git. Does not print secret matches.
This catches common mistakes; it is not a comprehensive security audit.
"""
from pathlib import Path, PurePosixPath
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote
import hashlib
import json
import re
import subprocess
import sys
from source_archive import verify_source

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
LIMIT = 25 * 1024 * 1024  # Cloudflare Pages per-file limit
ERRORS = []

def fail(message):
    ERRORS.append(message)


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


tracked = [p for p in git('ls-files', '-z').decode().split('\0') if p]
for name in tracked:
    path = PurePosixPath(name)
    if any(part in ('node_modules', 'target', 'build', 'dist', '.wrangler', '.venv', '__pycache__') for part in path.parts):
        fail(f'Local/generated directory is tracked: {name}')
    if (path.name.startswith(('.env', '.dev.vars')) and not path.name.endswith('.example')) or path.suffix in ('.pem', '.key', '.p12', '.pfx'):
        fail(f'Potential secret file is tracked: {name}')
    if len(path.parts) == 1 and path.suffix.lower() in ('.png', '.jpg', '.jpeg', '.pdf', '.mp3', '.wav'):
        fail(f'Unreviewed root media file is tracked: {name}')
    if (ROOT / name).is_symlink():
        fail(f'Tracked symlink requires review: {name}')
    if (ROOT / name).is_file() and (ROOT / name).stat().st_size > LIMIT:
        fail(f'Tracked file exceeds 25 MiB: {name}')

# Scan tracked text only, and never echo a matched credential.
secrets = {
    'private key': re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----'),
    'GitHub token': re.compile(rb'\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{40,255})\b'),
    'AWS access key': re.compile(rb'\b(?:AKIA|ASIA)[A-Z0-9]{16}\b'),
    'Slack token': re.compile(rb'\bxox[baprs]-[A-Za-z0-9-]{20,}\b'),
}
for name in tracked:
    p = ROOT / name
    if not p.is_file():
        fail(f'Tracked file missing: {name}')
        continue
    data = p.read_bytes()
    if b'\0' not in data[:8192]:
        for kind, pattern in secrets.items():
            if pattern.search(data):
                fail(f'Possible {kind} in {name}')

if not DIST.is_dir() or DIST.is_symlink():
    fail('Run python3 build.py to create a regular dist directory first.')
else:
    roots = {'index.html', 'credits.html', '_headers', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md', 'src', 'licenses', 'source'}
    for p in DIST.rglob('*'):
        rel = p.relative_to(DIST)
        if p.is_symlink():
            fail(f'Deployment symlink: {rel}')
        if rel.parts[0] not in roots or p.name == '.DS_Store':
            fail(f'Unexpected deployment file: {rel}')
        if p.is_file():
            if p.stat().st_size > LIMIT:
                fail(f'Deployment file exceeds 25 MiB: {rel}')
            if rel.parts[0] == 'source':
                if rel.as_posix() != 'source/keyano-source.tar.gz': fail(f'Unexpected generated source file: {rel}')
                continue
            source = ROOT / rel
            if rel.as_posix() not in tracked:
                fail(f'Deployment contains an untracked source file: {rel}')
            if not source.is_file() or source.read_bytes() != p.read_bytes():
                fail(f'Deployment differs from source; rebuild: {rel}')
    for name in ('LICENSE', 'NOTICE', 'credits.html', 'src/transcription/runtime.js',
                 'src/fonts/Bravura-LICENSE.txt', 'src/score/PDF-LICENSE.txt', 'src/score/ZIP-LICENSE.txt', 'src/audio/LICENSE.txt'):
        if not (DIST / name).is_file():
            fail(f'Missing required release asset: {name}')
    if len([p for p in DIST.rglob('*') if p.is_file()]) > 20000:
        fail('Deployment exceeds the Pages free-plan file count.')

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('href', 'src') and value:
                self.links.append(value)

for p in (DIST / 'index.html', DIST / 'credits.html'):
    if not p.is_file():
        continue
    parser = Links()
    parser.feed(p.read_text())
    for link in parser.links:
        url = urlsplit(link)
        if not url.scheme and not url.netloc and url.path:
            target = (p.parent / unquote(url.path)).resolve()
            if not target.is_relative_to(DIST.resolve()) or not target.is_file():
                fail(f'Broken local HTML link in {p.name}: {link}')

for row in json.loads((ROOT / 'licenses/web-sources.json').read_text()):
    p = ROOT / 'licenses/web' / row['file']
    if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest() != row['sha256']:
        fail(f'License source digest differs: {row["file"]}')
for row in json.loads((ROOT / 'licenses/web-packages.json').read_text()):
    if not row.get('licenseFiles'):
        fail(f'No retained license for {row["name"]}')
    for name in row.get('licenseFiles', []):
        if not (DIST / name).is_file():
            fail(f'Missing bundled package license: {name}')
        elif hashlib.sha256((DIST / name).read_bytes()).hexdigest() != row['licenseSha256'][name]:
            fail(f'Bundled package license digest differs: {name}')
for row in json.loads((ROOT / 'licenses/core/sources.json').read_text())['files']:
    p = DIST / 'licenses/core' / row['file']
    if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest() != row['sha256']:
        fail(f'Rust toolchain license digest differs: {row["file"]}')
if not (DIST / 'src/core/runtime.js').is_file():
    fail('Missing Rust/WASM assessment core.')
try:
    manifest = verify_source(ROOT, DIST / 'source/keyano-source.tar.gz')
    for name in manifest['files']:
        if name not in tracked: fail(f'Source snapshot contains untracked input: {name}')
except (OSError, ValueError, KeyError) as error:
    fail(f'Invalid corresponding source: {error}')
if 'GNU AFFERO GENERAL PUBLIC LICENSE' not in (ROOT / 'LICENSE').read_text():
    fail('Missing root AGPL license.')
subprocess.run([sys.executable, str(ROOT / 'scripts/check-licenses.py')], check=True)
if 'https://github.com/Darrin-Lin/keyano' not in (ROOT / 'index.html').read_text():
    fail('Website is missing its source repository link.')

# Catch accidental relative links in user-facing docs (skip generated license texts).
for doc in [ROOT / 'README.md', ROOT / 'THIRD_PARTY_NOTICES.md', *sorted((ROOT / 'docs').glob('*.md'))]:
    for link in re.findall(r'\]\(([^\s)]+)\)', doc.read_text()):
        url = urlsplit(link)
        if not url.scheme and not url.netloc and url.path and not (doc.parent / unquote(url.path)).exists():
            fail(f'Broken local Markdown link in {doc.relative_to(ROOT)}: {link}')

if ERRORS:
    for message in ERRORS:
        print('FAIL:', message, file=sys.stderr)
    raise SystemExit(1)
files = [p for p in DIST.rglob('*') if p.is_file()]
print(f'PASS: {len(tracked)} tracked files; {len(files)} deployment files, '
      f'{sum(p.stat().st_size for p in files) / 1024 / 1024:.1f} MiB; licenses and links verified.')
