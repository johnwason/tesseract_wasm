#!/usr/bin/env bash
# Networked step: install vcpkg deps for the wasm triplet. Run via: wasm/podman.sh --net wasm/scripts/vcpkg_install.sh [features...]
set -euo pipefail
cd /work/wasm
FEATURES=("${@:-tesseract}")
ARGS=()
for f in "${FEATURES[@]}"; do ARGS+=("--x-feature=$f"); done
export VCPKG_DOWNLOADS=/work/wasm/vcpkg_downloads
export VCPKG_DEFAULT_BINARY_CACHE=/work/wasm/vcpkg_cache
mkdir -p "$VCPKG_DOWNLOADS" "$VCPKG_DEFAULT_BINARY_CACHE"
./vcpkg/vcpkg install --triplet=wasm32-emscripten-pthreads --host-triplet=x64-linux-release \
  --x-buildtrees-root=/work/wasm/build/vcpkg-buildtrees --x-install-root=/work/wasm/vcpkg_installed \
  --clean-buildtrees-after-build --keep-going --disable-metrics "${ARGS[@]}"
