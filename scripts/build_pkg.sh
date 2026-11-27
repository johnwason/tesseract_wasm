#!/usr/bin/env bash
# Configure/build/install one CMake project for wasm (offline).
# Usage: build_pkg.sh <source_dir> <build_name> [extra cmake args...]
set -euo pipefail
SRC="$1"; NAME="$2"; shift 2
B=/work/wasm/build/$NAME
cmake -S "$SRC" -B "$B" -G Ninja -C /work/wasm/cmake/wasm-common.cmake \
  -DCMAKE_TOOLCHAIN_FILE=/work/wasm/vcpkg/scripts/buildsystems/vcpkg.cmake "$@"
cmake --build "$B" -j"$(nproc)"
cmake --install "$B"
