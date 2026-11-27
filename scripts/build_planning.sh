#!/usr/bin/env bash
# Build + install descartes_light and tesseract_planning for wasm (offline).
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S=$W/scripts/build_pkg.sh
if [[ "${SKIP_DESCARTES:-0}" != 1 ]]; then
  $S $W/src/descartes_light/descartes_light descartes_light -DDESCARTES_ENABLE_TESTING=OFF -DBUILD_TESTING=OFF
fi
$S $W/src/tesseract_planning tesseract_planning \
  -DTESSERACT_ENABLE_TESTING=${TESSERACT_ENABLE_TESTING:-ON} \
  -DTESSERACT_WARNINGS_AS_ERRORS=OFF \
  -DTESSERACT_ENABLE_EXAMPLES=${TESSERACT_ENABLE_EXAMPLES:-ON} \
  -DTESSERACT_ENABLE_BENCHMARKING=OFF \
  -DTESSERACT_BUILD_TRAJOPT_IFOPT=ON \
  "$@"
