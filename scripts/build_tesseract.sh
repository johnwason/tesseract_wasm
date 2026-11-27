#!/usr/bin/env bash
# Build + install the tesseract libraries (and tests) for wasm. Offline.
set -euo pipefail
/work/wasm/scripts/build_pkg.sh /work/wasm/src/tesseract tesseract \
  -DTESSERACT_ENABLE_TESTING=${TESSERACT_ENABLE_TESTING:-ON} \
  -DTESSERACT_WARNINGS_AS_ERRORS=OFF \
  -DTESSERACT_ENABLE_EXAMPLES=OFF \
  -DTESSERACT_ENABLE_BENCHMARKING=OFF \
  -DTESSERACT_BUILD_GZ_VISUALIZATION=OFF \
  -DTESSERACT_URDF_ENABLE_PCL=OFF \
  -DTESSERACT_BUILD_IKFAST=${TESSERACT_BUILD_IKFAST:-OFF} \
  "$@"
