#!/usr/bin/env bash
# Run ctest (tests execute under node via CMAKE_CROSSCOMPILING_EMULATOR). Offline.
# Usage: test.sh <build_name> [ctest args...]
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="$1"; shift
export TESSERACT_RESOURCE_PATH=${TESSERACT_RESOURCE_PATH:-$W/prefix/share}
cd $W/build/$NAME
ctest --output-on-failure -j"$(nproc)" "$@"
