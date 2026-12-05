"""Corresponding source must be exact, complete and free of private inputs."""
from pathlib import Path
import io
import sys
import tarfile
import tempfile
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from source_archive import FILES, write_source, verify_source

class SourceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        for name in [*FILES, 'src/app.js']:
            p = self.root / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(name)
        self.out = self.root / 'build/source.tar.gz'
    def test_exact_snapshot_excludes_private_scores_caches_and_engine(self):
        for name in ['images.png', '.env', 'src-tauri/target/private', 'vendor/omr/Audiveris.app/private']:
            p = self.root / name; p.parent.mkdir(parents=True, exist_ok=True); p.write_text('PRIVATE')
        write_source(self.root, self.out)
        manifest = verify_source(self.root, self.out)
        self.assertIn('src/app.js', manifest['files'])
        self.assertFalse(any('PRIVATE' in n or 'images.png' in n or 'target/' in n or 'Audiveris.app' in n for n in manifest['files']))
    def test_reproducible_archive_bytes(self):
        write_source(self.root, self.out); before = self.out.read_bytes()
        write_source(self.root, self.out)
        self.assertEqual(before, self.out.read_bytes())
    def test_changed_source_is_rejected(self):
        write_source(self.root, self.out)
        (self.root / 'src/app.js').write_text('different executable code')
        with self.assertRaises(ValueError): verify_source(self.root, self.out)
    def test_symlink_and_secret_source_are_rejected(self):
        link = self.root / 'src/linked.js'; link.symlink_to(self.root / 'README.md')
        with self.assertRaises(ValueError): write_source(self.root, self.out)
        link.unlink(); (self.root / 'src/.env').write_text('secret')
        with self.assertRaises(ValueError): write_source(self.root, self.out)
    def test_vendor_source_keeps_executable_build_scripts(self):
        vendor = self.root / 'build/vendor'; vendor.mkdir(parents=True)
        script = vendor / 'configure'; script.write_text('#!/bin/sh\n'); script.chmod(0o755)
        write_source(self.root, self.out, vendor)
        with tarfile.open(self.out) as archive:
            self.assertEqual(archive.getmember('keyano/vendor/rust/configure').mode, 0o755)
            self.assertIn(b'vendor/rust', archive.extractfile('keyano/.cargo/config.toml').read())

    def test_native_source_extras_have_hashes_and_reject_symlinks(self):
        extra = self.root / 'build/omr-sources'; extra.mkdir(parents=True)
        (extra / 'license.txt').write_text('retained third-party notice')
        manifest = write_source(self.root, self.out, extras=extra)
        self.assertIn('third-party/omr/license.txt', manifest['externalFiles'])
        with tarfile.open(self.out) as archive:
            self.assertEqual(archive.extractfile('keyano/third-party/omr/license.txt').read(), b'retained third-party notice')
        (extra / 'unsafe').symlink_to(self.root / 'README.md')
        with self.assertRaises(ValueError): write_source(self.root, self.out, extras=extra)

    def test_windows_only_binary_redistributables_are_omitted_from_macos_source(self):
        import json
        vendor = self.root / 'build/vendor'; crate = vendor / 'webview2-com-sys-1.0'; crate.mkdir(parents=True)
        (crate / 'loader.dll').write_bytes(b'WINDOWS ONLY')
        (crate / 'lib.rs').write_text('// original Rust source')
        (crate / '.cargo-checksum.json').write_text(json.dumps({'files':{'loader.dll':'unused','lib.rs':'retained'},'package':'original'}))
        write_source(self.root, self.out, vendor)
        with tarfile.open(self.out) as archive:
            self.assertNotIn('keyano/vendor/rust/webview2-com-sys-1.0/loader.dll', archive.getnames())
            checksum = json.load(archive.extractfile('keyano/vendor/rust/webview2-com-sys-1.0/.cargo-checksum.json'))
            self.assertEqual(checksum['files'], {'lib.rs':'retained'})
            self.assertEqual(checksum['package'], 'original')
            self.assertIn('keyano/vendor/KEYANO-OMISSIONS.json', archive.getnames())
        self.assertTrue((crate / 'loader.dll').exists())

if __name__ == '__main__': unittest.main()
