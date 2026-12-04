# Third-party notices

Keyano original code is [MIT](LICENSE). This does **not** replace the licenses below. Preserve this inventory, [NOTICE](NOTICE), attribution and license texts when redistributing the corresponding assets.

## Audio and fonts

| Material                                                                         | Author / source                                                                                                                                               | License and changes                                                                                                                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Salamander Grand Piano v3, 15 MP3 samples embedded in `src/audio/sample-bank.js` | Alexander Holm; [original](https://github.com/sfzinstruments/SalamanderGrandPiano), [MP3 conversions](https://github.com/Tonejs/audio/tree/master/salamander) | [CC BY 3.0 Unported](licenses/web/Salamander-CC-BY-3.0.txt); files unchanged. Keyano transposes, filters and envelopes playback. [Attribution](src/audio/LICENSE.txt). |
| Bravura embedded in `src/fonts/font.css`                                         | Steinberg Media Technologies GmbH; [Bravura](https://github.com/steinbergmedia/bravura), Reserved Font Name “Bravura”                                         | [OFL 1.1](src/fonts/Bravura-LICENSE.txt); embedded font, no claim of exclusive ownership.                                                                              |
| PDF standard fonts embedded in `src/score/pdf.js`                                | Foxit Software and Liberation font contributors                                                                                                               | [Foxit BSD-3-Clause](src/score/LICENSE_FOXIT.txt), [Liberation OFL 1.1](src/score/LICENSE_LIBERATION.txt).                                                             |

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
| [pdfjs-dist](https://github.com/mozilla/pdf.js)                      | 4.10.38 | Apache-2.0         | [pdfjs-dist-LICENSE](licenses/web/pdfjs-dist-LICENSE)                                                                                            |
| [seedrandom](https://github.com/davidbau/seedrandom)                 | 3.0.5   | MIT                | [seedrandom-LICENSE.txt](licenses/web/seedrandom-LICENSE.txt)                                                                                    |

## WASM implementation dependencies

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

Source revisions and license SHA-256 values are in [web-sources.json](licenses/web-sources.json). Package metadata is in [web-packages.json](licenses/web-packages.json). Copyright and other notices in generated files are retained.

## Optional native OMR and Rust desktop

- **Audiveris 5.11.0**: [AGPL-3.0-or-later](https://github.com/Darrin-Lin/keyano/blob/main/vendor/omr/LICENSE.txt), [official release / corresponding source](https://github.com/Audiveris/audiveris/releases/tag/5.11.0), [source tree](https://github.com/Audiveris/audiveris/tree/5.11.0), [source archive](https://github.com/Audiveris/audiveris/archive/refs/tags/5.11.0.tar.gz). Invoked unmodified through its CLI. Downloaded app and Java runtime are excluded from Git and static output. [OMR notices](https://github.com/Darrin-Lin/keyano/blob/main/vendor/omr/NOTICE.txt).
- **tessdata_fast English OCR data**: [Apache 2.0](https://github.com/Darrin-Lin/keyano/blob/main/vendor/omr/TESSDATA-LICENSE.txt), [upstream](https://github.com/tesseract-ocr/tessdata_fast). Download revision and digest are pinned in [setup-omr.py](https://github.com/Darrin-Lin/keyano/blob/main/scripts/setup-omr.py).
- **Rust dependencies**: primarily MIT/Apache, with MPL-2.0, Unicode-3.0, BSD and other permissive components. See [resolved macOS dependency inventory](licenses/rust-packages.json) and [Cargo.lock](https://github.com/Darrin-Lin/keyano/blob/main/src-tauri/Cargo.lock). It includes build dependencies and is not a binary composition guarantee. Upstream license files accompany the downloaded crates.

This publication provides source and a static website, not a desktop binary release. Root MIT does not relicense Audiveris, its Java runtime, Rust libraries or user music. Before redistributing a bundled desktop app, retain every component's notices and satisfy applicable source distribution / source offer requirements; an upstream source link alone is not a substitute for all obligations. Running Audiveris as a separate process is an architectural fact, not a blanket legal determination about combined works.

## Project assets and user content

The Keyano SVG icon and utility icons are created in this repository; no external icon pack is included. Logo licensing does not grant exclusive trademark rights. Demo melody is the traditional “Ah! vous dirai-je, maman” / “Twinkle, Twinkle, Little Star” melody, arranged in code without lyrics or an external recording. Regression audio and score fixtures are generated by the repository's scripts; their construction is documented in [tests/fixtures/README.md](https://github.com/Darrin-Lin/keyano/blob/main/tests/fixtures/README.md).

User-imported scores, audio and projects are not covered by the project's MIT license. Obtain the necessary rights before sharing or publishing them. No endorsement by third-party authors is implied.
