#!/usr/bin/env bash
# Usage: wasm/podman.sh [--net] <command...>
# Runs inside the build image with this repository mounted at /work/wasm (working directory /work).
# Default: --network=none. Pass --net for fetch steps that need the internet.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
IMAGE="${TESSERACT_WASM_IMAGE:-localhost/tesseract-wasm-build:latest}"
NET="--network=none"
if [[ "${1:-}" == "--net" ]]; then NET=""; shift; fi
mkdir -p "$HERE/.home" "$HERE/.emcache"
exec podman run --rm -i $NET --userns=keep-id \
  -v "$HERE":/work/wasm:Z -w /work \
  -e HOME=/work/wasm/.home -e EM_CACHE=/work/wasm/.emcache \
  "$IMAGE" "$@"
