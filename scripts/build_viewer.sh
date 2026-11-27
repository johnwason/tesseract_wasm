#!/bin/bash
# three.js viewer core (glTF/trajectory/marker conversion, viewer state) without the Beast server
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
$W/scripts/build_pkg.sh $W/src/tesseract_visualization_threejs/tesseract_visualization_threejs tesseract_visualization_threejs \
  -DTESSERACT_VISUALIZATION_THREEJS_BUILD_SERVER=OFF \
  -DTESSERACT_VISUALIZATION_THREEJS_USE_OPENSSL=OFF \
  -DTESSERACT_VISUALIZATION_THREEJS_ENABLE_TESTING=OFF
