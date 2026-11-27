#!/usr/bin/env bash
# Build + install the tesseract libraries (and tests) for wasm. Offline.
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
$W/scripts/build_pkg.sh $W/src/tesseract tesseract \
  -DTESSERACT_ENABLE_TESTING=${TESSERACT_ENABLE_TESTING:-ON} \
  -DTESSERACT_WARNINGS_AS_ERRORS=OFF \
  -DTESSERACT_ENABLE_EXAMPLES=OFF \
  -DTESSERACT_ENABLE_BENCHMARKING=OFF \
  -DTESSERACT_BUILD_GZ_VISUALIZATION=OFF \
  -DTESSERACT_URDF_ENABLE_PCL=OFF \
  -DTESSERACT_BUILD_IKFAST=${TESSERACT_BUILD_IKFAST:-OFF} \
  "$@"
