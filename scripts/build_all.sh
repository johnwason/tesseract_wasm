#!/usr/bin/env bash
# Build everything offline, in dependency order, and assemble the web site in build/web.
# Run after vcpkg_install.sh and fetch_sources.sh:  ./podman.sh wasm/scripts/build_all.sh
# WASM_TESTS=OFF skips the unit tests and examples (faster, used for the Pages build).
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T=${WASM_TESTS:-ON}
D=$W/scripts
step() { echo "== $1 ($(date +%H:%M:%S))"; }
step support;      $D/build_support.sh
step tesseract;    TESSERACT_ENABLE_TESTING=$T $D/build_tesseract.sh
step trajopt;      TRAJOPT_ENABLE_TESTING=$T $D/build_trajopt.sh
step planning;     TESSERACT_ENABLE_TESTING=$T TESSERACT_ENABLE_EXAMPLES=$T $D/build_planning.sh
step viewer;       $D/build_viewer.sh
step bindings;     $D/build_bindings.sh
step web;          $W/web/build_dist.sh
step done
