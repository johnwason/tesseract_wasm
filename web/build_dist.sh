#!/bin/bash
# Assemble the static site in wasm/build/web: demo page, worker, wasm module and the three.js viewer client
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT=$W/build/web
rm -rf $OUT && mkdir -p $OUT/viewer
cp $W/web/src/index.html $W/web/src/main.mjs $W/web/src/worker.mjs $W/web/src/sw.js $OUT/
cp $W/build/bindings/tesseract_wasm.mjs $W/build/bindings/tesseract_wasm.wasm $W/build/bindings/tesseract_wasm.data $OUT/
cp -r $W/src/tesseract_visualization_threejs/tesseract_visualization_threejs/resources/static/. $OUT/viewer/
du -sh $OUT
