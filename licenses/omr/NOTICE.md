# Bundled recognition runtime

Keyano's own code is AGPL-3.0-or-later. The components below retain their own
licenses. This inventory covers the pinned **Apple Silicon macOS 14+** App
profile; browser assets contain the import UI and PDF preview, not this runtime.
No Audiveris, JAI ImageIO or JJ2000 is included or invoked.

## Engine, models and runtime

- **score-reader 0.1.9**, commit `9e7c93b181e66e9eef24d78a5fb823340e00d03e`:
  Apache-2.0 code and weights. [Upstream licensing statement](https://github.com/Luckolite/Sheet-Music-Recognition/blob/9e7c93b181e66e9eef24d78a5fb823340e00d03e/docs/licensing.md).
  Retained LICENSE, NOTICE, model card, lineage and font notices are in
  [score-reader/](score-reader/). Keyano modifies `runtime.py` to select the
  pinned LiteRT CPU backend on macOS; the changed file carries a notice.
- **RapidOCR 3.9.2** and its converted PaddleOCR detector, classifier and
  recognizer models: Apache-2.0. Model hashes and provenance are in
  [engine.json](engine.json); the wheel includes these models for offline use.
- **LiteRT 2.3.0**, **ONNX Runtime 1.23.2** and **PDFium/pypdfium2 4.30.0**:
  retain their Apache/MIT/BSD and compiled third-party notices. LiteRT's
  exact TensorFlow submodule and Eigen sources are pinned in
  [source-artifacts.json](source-artifacts.json). Eigen MPL-2.0 source is
  included in the App source archive. ml_dtypes ships a separate vendored Eigen
  subset; its exact source distribution is also included.
- **OpenCV 4.11.0**: Apache-2.0, locally compiled static image modules with
  Python bindings. The prebuilt OpenCV wheel is **not** installed or bundled;
  it contains video libraries outside this profile. No FFmpeg, Qt, GPU backend,
  or video codecs are enabled. Image file decoding uses Pillow. Build options
  are in [opencv-build.json](opencv-build.json), full source is in the App
  source archive, and retained notices are in [opencv/](opencv/).
- **Shapely 2.2.0 / GEOS 3.14.1**: BSD-3-Clause / LGPL-2.1-or-later.
  The unmodified, separately replaceable GEOS shared libraries and their exact
  source archive are included. Shapely's wheel build configuration and notices
  are retained through its versioned source reference and package notices.
- **Temurin Java 21.0.13.1+2**: GPL-2.0 WITH Classpath-exception-2.0 plus module
  notices in [java/](java/). The App includes the exact matching OpenJDK source
  archive. Java runs as a separate process; its license is not replaced by AGPL.
- **Python 3.12.14**: PSF and retained standard-library notices in [python/](python/).
  Its separately bundled native dependencies retain their own notices.
- **Certifi**: MPL-2.0; **tqdm**: MIT and MPL-2.0. Their unmodified corresponding
  source distributions are included. Python package versions, wheel hashes,
  license texts and source links are in [python-packages.json](python-packages.json).
- **PyInstaller 6.17.0**: GPL with its bootloader exception; that exception permits
  distribution of the generated executable under the application's license,
  subject to dependency licenses. The original COPYING and exception are retained.

Recognition glyph/font data retains SIL OFL 1.1. Model data is not relicensed
as AGPL. The engine is experimental; these licenses do not grant rights in a
user's input scores, guarantee transcription accuracy or imply endorsement.

## Corresponding source and rebuilding

The App's **Corresponding source** action exports the exact Keyano source,
locked Rust sources, build scripts and `third-party/omr/` source inputs. That
folder contains the modified score-reader sources, original runtime models,
matching Java source, OpenCV, GEOS, Eigen, ml_dtypes (including its vendored Eigen), Certifi, tqdm and all retained notices.
The remaining unmodified permissive package sources have versioned links in
[python-packages.json](python-packages.json) and [source-artifacts.json](source-artifacts.json).
Hashes identify the reviewed inputs; the archive's manifest covers bundled files.

To rebuild on Apple Silicon macOS 14+, install Rust, Xcode Command Line Tools,
CMake, **Python 3.12.14**, and a JDK 17+ (JDK 21 is the tested build tool). Run:

```sh
python3 scripts/build-omr.py
./build-desktop.sh
```

The first command downloads hash-pinned upstream inputs, installs the locked
Python profile, compiles minimal OpenCV and the Java interpreter, and freezes
the worker. It caches work under `build/omr/`; no build cache is packaged. The
second command reuses those inputs and builds the App. Initial builds require
network access. Runtime inference uses only bundled models; model downloads
are disabled.

The source archive's `third-party/omr/score-reader-build-sources.tar.gz` contains
our marked `runtime.py` change and the source needed to rebuild the runtime JAR.
Extract it as the upstream tree if rebuilding that modified component separately.
The runtime build uses the same patch via [build-omr.py](../../scripts/build-omr.py).
OpenCV's full source and the exact CMake profile are provided; no OpenCV source
files are modified. GEOS can be rebuilt from the included `geos-3.14.1.tar.bz2`
using its CMake build instructions and installed as a compatible shared library.

For debugging modifications, replace the GEOS `.dylib` files in
`Keyano.app/Contents/Resources/omr/keyano-omr/_internal/shapely/.dylibs/`
with ABI-compatible builds, then ad-hoc sign the modified libraries and App
using macOS `codesign --force --sign -`. Keyano has no runtime hash check on
GEOS or other LGPL libraries and imposes no restriction on reverse engineering
for debugging such modifications. Packaging hashes verify original build inputs;
they do not prevent users from running a modified package. The Java runtime can
likewise be replaced with a compatible build. No signing key is needed for this
local ad-hoc build. Other platforms and changed dependencies need a fresh audit.

The [native binary inventory](native-binaries.json) records the validated local build,
including linked library paths. Its hashes describe that build; they are not a
claim of byte-identical output across toolchains. The runtime package carries
its own BUILD-MANIFEST for its actual files. Supplemental LiteRT source notices
are retained under `litert-sources/` and CPU-library notices under `litert-native/`;
source notices can cover optional code that is not linked in this build.

The native source archive retains locked Cargo source/manifests but omits unused
Windows-only binary redistributables (recorded in `vendor/KEYANO-OMISSIONS.json`).
The corresponding vendored checksum file lists omit those binaries; macOS source
and build scripts remain intact. This is not a Windows redistribution audit.
