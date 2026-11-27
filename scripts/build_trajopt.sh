#!/usr/bin/env bash
# Build + install trajopt packages for wasm (offline). Uses vcpkg osqp/osqp-eigen instead of trajopt_ext.
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S=$W/scripts/build_pkg.sh
T=$W/src/trajopt
COMMON=(-DTRAJOPT_ENABLE_TESTING=${TRAJOPT_ENABLE_TESTING:-ON} -DTRAJOPT_ENABLE_BENCHMARKING=OFF -DTRAJOPT_WARNINGS_AS_ERRORS=OFF)
PKGS=${PKGS:-"trajopt_common trajopt_sco trajopt_ifopt trajopt trajopt_optimizers/trajopt_sqp"}
for p in $PKGS; do
  $S $T/$p trajopt/$(basename $p) "${COMMON[@]}" -DTRAJOPT_BUILD_qpOASES=OFF -DTRAJOPT_BUILD_PIQP=OFF "$@"
done
