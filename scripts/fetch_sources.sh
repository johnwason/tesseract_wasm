#!/bin/bash
# Fetch vcpkg and the pinned sources into src/, and apply the patches in patches/.
# Networked step: ./podman.sh --net wasm/scripts/fetch_sources.sh
# Rerunning resets each checkout to its pinned commit and reapplies its patch.
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p $W/src

fetch() { # dir url sha [patch]
  local d=$1
  [ -d "$d/.git" ] || git init -q "$d"
  git -C "$d" remote remove origin 2>/dev/null || true
  git -C "$d" remote add origin "$2"
  if [ -n "${FULL_HISTORY:-}" ]; then git -C "$d" fetch -q origin "$3"; else git -C "$d" fetch -q --depth 1 origin "$3"; fi
  git -C "$d" -c advice.detachedHead=false checkout -q -f "$3"
  git -C "$d" clean -qfd
  if [ -n "${4:-}" ]; then git -C "$d" apply "$W/patches/$4"; fi
  echo "$(basename "$d") @ ${3:0:10} ${4:+(+ $4)}"
}

# vcpkg (baseline in vcpkg-configuration.json must match). SKIP_VCPKG=1 when something else provides it (CI).
if [ -z "${SKIP_VCPKG:-}" ]; then
  FULL_HISTORY=1 fetch $W/vcpkg https://github.com/microsoft/vcpkg.git ab382686cf11388a92ce46f4d306adb0c0993862
  # Version pins (overrides, baseline) are resolved from git history, so vcpkg needs a full clone
  [ "$(git -C $W/vcpkg rev-parse --is-shallow-repository)" = false ] || git -C $W/vcpkg fetch -q --unshallow origin
  [ -x $W/vcpkg/vcpkg ] || $W/vcpkg/bootstrap-vcpkg.sh -disableMetrics > /dev/null
fi

S=$W/src
fetch $S/ros_industrial_cmake_boilerplate https://github.com/ros-industrial/ros_industrial_cmake_boilerplate.git f6db7e152c7ca428e1c8388432cf61e82131f467
fetch $S/boost_plugin_loader https://github.com/tesseract-robotics/boost_plugin_loader.git 79c0c357c510e714bf5828974078d97f9427d557 boost_plugin_loader-static-registry.patch
fetch $S/opw_kinematics https://github.com/Jmeyer1292/opw_kinematics.git 8a32bda8197c50bd0d60dfe1d12ecb4c13111b72
fetch $S/tesseract https://github.com/tesseract-robotics/tesseract.git b96e9c94dc5fbb4b23755db55d8689871cf5794f tesseract.patch
fetch $S/trajopt https://github.com/tesseract-robotics/trajopt.git 4664f89f3157113998e7c02ac2fefc45469a21c4 trajopt-no-bpmpd-emscripten.patch
fetch $S/descartes_light https://github.com/swri-robotics/descartes_light.git 21e620008be557fdf62be73426ca490cd7db0757
fetch $S/tesseract_planning https://github.com/tesseract-robotics/tesseract_planning.git 6a64a76d77f4c290f5bea79ca716cc97d2fc60a4 tesseract_planning.patch
fetch $S/tesseract_visualization_threejs https://github.com/johnwason/tesseract_visualization_threejs.git bd6377725048ae52079d034831ad2e44bd2fe8a2 tesseract_visualization_threejs-no-openssl.patch
