#!/bin/bash
# Embind module for the browser (Web Worker) and node: wasm/build/bindings/tesseract_wasm.{mjs,wasm,data}
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
B=$W/build/bindings
cmake -S $W/bindings -B $B -G Ninja -C $W/cmake/wasm-common.cmake \
  -DCMAKE_TOOLCHAIN_FILE=$W/vcpkg/scripts/buildsystems/vcpkg.cmake "$@" > $B.configure.log 2>&1 || { tail -40 $B.configure.log; exit 1; }
cmake --build $B -j"$(nproc)"
