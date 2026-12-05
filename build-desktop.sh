#!/bin/sh
set -eu
cd "$(dirname "$0")"
if command -v rustup >/dev/null 2>&1; then
  task_rust_bin="$(dirname "$(rustup which cargo)")"
  PATH="$task_rust_bin:$PATH"
  export PATH
fi
python3 scripts/build-omr.py
python3 build.py
case "${1:-}" in
  --debug)
    cargo build --locked --manifest-path src-tauri/Cargo.toml
    if [ "$(uname -s)" = Darwin ]; then python3 package_macos.py --debug; fi
    ;;
  ''|--release)
    cargo build --release --locked --manifest-path src-tauri/Cargo.toml
    if [ "$(uname -s)" = Darwin ]; then python3 package_macos.py; fi
    ;;
  *) echo 'Usage: ./build-desktop.sh [--release|--debug]' >&2; exit 2 ;;
esac
