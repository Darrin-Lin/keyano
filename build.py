"""Build only public static assets; never reuse stale deployment files."""
from pathlib import Path
import shutil

root = Path(__file__).resolve().parent
out = root / 'dist'
if out.is_symlink():
    raise SystemExit('Refusing to replace a symlinked dist directory.')
if out.exists():
    shutil.rmtree(out)
out.mkdir()
for name in ('index.html', 'credits.html', '_headers', 'LICENSE', 'NOTICE',
             'THIRD_PARTY_NOTICES.md'):
    shutil.copy2(root / name, out / name)
for name in ('src', 'licenses'):
    shutil.copytree(root / name, out / name,
                    ignore=shutil.ignore_patterns('.DS_Store', '__pycache__', '*.pyc'))
print('Built clean dist/ (website, offline assets and license notices).')
