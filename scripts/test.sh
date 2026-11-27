#!/usr/bin/env bash
# Run ctest (tests execute under node via CMAKE_CROSSCOMPILING_EMULATOR). Offline.
# Usage: test.sh <build_name> [ctest args...]
set -euo pipefail
NAME="$1"; shift
export TESSERACT_RESOURCE_PATH=${TESSERACT_RESOURCE_PATH:-/work/wasm/prefix/share}
cd /work/wasm/build/$NAME
ctest --output-on-failure -j"$(nproc)" "$@"
