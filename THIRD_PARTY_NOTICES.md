# Third-party notices

Keyano original code is [AGPL-3.0-or-later](LICENSE). This does **not** replace the licenses below. Preserve this inventory, [NOTICE](NOTICE), attribution and license texts when redistributing the corresponding assets.

## Audio and fonts

| Material                                                                         | Author / source                                                                                                                                               | License and changes                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Salamander Grand Piano v3, 15 MP3 samples embedded in `src/audio/sample-bank.js` | Alexander Holm; [original](https://github.com/sfzinstruments/SalamanderGrandPiano), [MP3 conversions](https://github.com/Tonejs/audio/tree/master/salamander) | [CC BY 3.0 Unported](licenses/web/Salamander-CC-BY-3.0.txt); files unchanged. Keyano transposes, filters and envelopes playback. [Attribution](src/audio/LICENSE.txt). |
| Bravura embedded in `src/fonts/font.css`                                         | Steinberg Media Technologies GmbH; [Bravura](https://github.com/steinbergmedia/bravura), Reserved Font Name “Bravura”                                         | [OFL 1.1](src/fonts/Bravura-LICENSE.txt); embedded font, no claim of exclusive ownership.                                                                              |

## Bundled JavaScript and model

Versions reflect the checked-in runtime and lockfile, not the latest upstream versions. Basic Pitch's model and weights are included in the transcription runtime. The adapter bundles assets, selects WASM/CPU, handles cancellation and converts inference output; upstream code and model retain their licenses. [Transcription notices](src/transcription/NOTICE.txt).

| Package                                                              | Version | License            | Retained text                                                                                                                                    |
| -------------------------------------------------------------------- | ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [@spotify/basic-pitch](https://github.com/spotify/basic-pitch-ts)    | 1.0.1   | Apache-2.0         | [spotify-basic-pitch-LICENSE](licenses/web/spotify-basic-pitch-LICENSE)                                                                          |
| [@tensorflow/tfjs](https://github.com/tensorflow/tfjs)               | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-backend-cpu](https://github.com/tensorflow/tfjs)   | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-backend-wasm](https://github.com/tensorflow/tfjs)  | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-backend-webgl](https://github.com/tensorflow/tfjs) | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-converter](https://github.com/tensorflow/tfjs)     | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-core](https://github.com/tensorflow/tfjs)          | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-data](https://github.com/tensorflow/tfjs)          | 3.21.0  | Apache-2.0         | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt)                                                                              |
| [@tensorflow/tfjs-layers](https://github.com/tensorflow/tfjs)        | 3.21.0  | Apache-2.0 AND MIT | [tensorflow-Apache-2.0.txt](licenses/web/tensorflow-Apache-2.0.txt), [tensorflow-layers-LICENSE.txt](licenses/web/tensorflow-layers-LICENSE.txt) |
| [@tonejs/midi](https://github.com/Tonejs/Midi)                       | 2.0.28  | MIT                | [tonejs-midi-LICENSE.md](licenses/web/tonejs-midi-LICENSE.md)                                                                                    |
| [array-flatten](https://github.com/blakeembrey/array-flatten)        | 3.0.0   | MIT                | [array-flatten-LICENSE](licenses/web/array-flatten-LICENSE)                                                                                      |
| [fflate](https://github.com/101arrowz/fflate)                        | 0.8.3   | MIT                | [fflate-LICENSE](licenses/web/fflate-LICENSE)                                                                                                    |
| [long](https://github.com/dcodeIO/long.js)                           | 4.0.0   | Apache-2.0         | [long-LICENSE](licenses/web/long-LICENSE)                                                                                                        |
| [midi-file](https://github.com/carter-thaxton/midi-file)             | 1.2.4   | MIT                | [midi-file-LICENSE.md](licenses/web/midi-file-LICENSE.md)                                                                                        |
| [seedrandom](https://github.com/davidbau/seedrandom)                 | 3.0.5   | MIT                | [seedrandom-LICENSE.txt](licenses/web/seedrandom-LICENSE.txt)                                                                                    |

## WASM implementation dependencies

Keyano's own assessment engine is AGPL-3.0-or-later Rust, compiled with rustc 1.100.1
for wasm32-unknown-unknown. It has no Cargo package dependencies. The emitted
module includes standard-library/toolchain support, including the dlmalloc
allocator. [Retained toolchain notices](licenses/core/NOTICE.txt) and
[upstream copyright inventory](licenses/core/Rust-COPYRIGHT-library.html)
accompany the runtime; the inventory also includes components for other targets
and does not imply they all occur in this module.

TensorFlow.js WASM 3.21.0 uses XNNPACK and support libraries. The pinned references were taken from its [WORKSPACE](https://github.com/tensorflow/tfjs/blob/tfjs-v3.21.0/WORKSPACE); these are an inclusive build inventory, not a claim that every optional CPU path runs on every browser.

- [XNNPACK license](licenses/web/XNNPACK-LICENSE.txt)
- [FP16 license](licenses/web/FP16-LICENSE.txt)
- [FXdiv license](licenses/web/FXdiv-LICENSE.txt)
- [pthreadpool license](licenses/web/pthreadpool-LICENSE.txt)
- [clog license](licenses/web/clog-LICENSE.txt)
- [cpuinfo license](licenses/web/cpuinfo-LICENSE.txt)
- [psimd license](licenses/web/psimd-LICENSE.txt)
- [Emscripten license](licenses/web/Emscripten-LICENSE.txt)
- WASM standard libraries (inclusive toolchain inventory): [musl](licenses/web/musl-COPYRIGHT.txt), [compiler-rt](licenses/web/compiler-rt-LICENSE.txt), [libc++](licenses/web/libcxx-LICENSE.txt), [libc++abi](licenses/web/libcxxabi-LICENSE.txt), [libunwind](licenses/web/libunwind-LICENSE.txt).

Source revisions and license SHA-256 values are in [web-sources.json](licenses/web-sources.json). Package metadata is in [web-packages.json](licenses/web-packages.json). Copyright and other notices in generated files are retained. Exact upstream preferred-source archives and npm build inputs are listed in [web-source-archives.json](licenses/web-source-archives.json); their fixed download locations were checked during this audit.

## Rust desktop

- **Rust dependencies**: primarily MIT/Apache, with MPL-2.0, Unicode-3.0, BSD and other permissive components. See [resolved macOS dependency inventory](licenses/rust-packages.json) and [Cargo.lock](https://github.com/Darrin-Lin/keyano/blob/main/src-tauri/Cargo.lock). It includes build dependencies and is not a binary composition guarantee. Retained license texts and pinned source URLs are in [rust-sources.json](licenses/rust-sources.json). The native source archive includes the locked Cargo vendor source, including all MPL-covered files. MPL files are also provided under AGPL for the combination pursuant to MPL 2.0 section 3.3; original MPL notices and rights are retained. The reviewed sources contain no applied Exhibit B opt-out.

## Native score recognition

The macOS App bundles score-reader 0.1.9 at commit `9e7c93b181e66e9eef24d78a5fb823340e00d03e` (Apache-2.0 code and weights), RapidOCR/PaddleOCR models, LiteRT, ONNX Runtime, PDFium, a minimal OpenCV build, Python and Temurin Java. These are App resources, not browser execution assets. Exact versions, hashes, retained licenses, copyleft source and replacement instructions are in [the recognition notices](licenses/omr/NOTICE.md). The web UI can pair with the local App; it does not download the engine.

Audiveris and its JAI/JJ2000 dependencies remain removed. [The historical audit](licenses/external-omr-audit.json) records that removal; it is not the current dependency inventory. This repo does not provide a prebuilt desktop release. Local packaging includes corresponding source and notices for the exact build. User music retains its own rights.
