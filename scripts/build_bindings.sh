#!/bin/bash
# Embind module for the browser (Web Worker) and node: wasm/build/bindings/tesseract_wasm.{mjs,wasm,data}
set -euo pipefail
B=/work/wasm/build/bindings
cmake -S /work/wasm/bindings -B $B -G Ninja -C /work/wasm/cmake/wasm-common.cmake \
  -DCMAKE_TOOLCHAIN_FILE=/work/wasm/vcpkg/scripts/buildsystems/vcpkg.cmake "$@" > $B.configure.log 2>&1 || { tail -40 $B.configure.log; exit 1; }
cmake --build $B -j"$(nproc)"
