"""AGPL-3.0-or-later: Keyano's bounded, offline Score Reader worker."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--pages', default='1')
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    resource = Path(sys.executable).resolve().parent.parent
    java = resource / 'jre/bin/java'
    if not java.is_file():
        raise RuntimeError('Bundled Java runtime is missing')
    os.environ['JAVA_HOME'] = str(java.parent.parent)
    os.environ['PATH'] = str(java.parent) + os.pathsep + '/usr/bin:/bin'
    os.environ['JAVA_TOOL_OPTIONS'] = '-Xmx1024m -Djava.awt.headless=true'
    os.environ['OPENBLAS_NUM_THREADS'] = '1'
    os.environ['OMP_NUM_THREADS'] = '2'
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 40_000_000
    import sheet_music_recognition as reader
    data = Path(reader.__file__).parent / 'data'
    expected = {
        'music_sheets_v4_float16.tflite': '92ab7c34c27cb704d95f0cde247b3611d1563fdf1c114b9f9817abb18a7b6a93',
        'paper_field_v1.onnx': 'dc27aec9f1d29cc423510277992523991fbbb568770a3acf73875107476ab460',
    }
    for name, digest in expected.items():
        if hashlib.sha256((data / name).read_bytes()).hexdigest() != digest:
            raise RuntimeError('Bundled recognition model checksum mismatch')
    if args.self_test:
        print(json.dumps({'engine': 'score-reader 0.1.9', 'models': expected, 'java': str(java)}))
        return
    if args.input is None or args.output is None:
        parser.error('--input and --output are required')
    pages = [int(p) for p in args.pages.split(',')]
    if not 1 <= len(pages) <= 20 or pages != sorted(set(pages)) or any(p < 1 or p > 500 for p in pages):
        raise ValueError('Invalid page selection')
    if not 0 < args.input.stat().st_size <= 32_000_000:
        raise ValueError('Invalid input size')
    # All required OCR models are bundled. Never download a replacement or update.
    import requests
    def offline(*_args, **_kwargs):
        raise RuntimeError('Network access is disabled in the recognition worker')
    requests.sessions.Session.request = offline
    print('KEYANO_PROGRESS 0.03', flush=True)
    engine = reader.Interpreter(threads=2)
    def progress(done, total, _page):
        print('KEYANO_PROGRESS ' + str(0.05 + 0.85 * done / max(1, total)), flush=True)
    is_pdf = args.input.suffix.lower() == '.pdf'
    if not is_pdf and pages != [1]:
        raise ValueError('Images have exactly one page')
    result = engine.interpret_document(args.input, pages=pages if is_pdf else None, progress=progress)
    if not any(page.get('events') for page in result['pages']):
        raise ValueError('No recognized notes')
    reader.write_musicxml(result, args.output)
    if args.output.stat().st_size > 10_000_000:
        args.output.unlink()
        raise ValueError('Recognition output exceeds 10 MB')
    print('KEYANO_PROGRESS 1', flush=True)


if __name__ == '__main__':
    main()
