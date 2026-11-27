#!/usr/bin/env bash
# Non-vcpkg upstream deps of tesseract (offline).
set -euo pipefail
S=/work/wasm/scripts/build_pkg.sh
$S /work/wasm/src/ros_industrial_cmake_boilerplate rosi_cmake_boilerplate
$S /work/wasm/src/boost_plugin_loader boost_plugin_loader -DBUILD_TESTING=OFF -DBUILD_EXAMPLES=OFF
$S /work/wasm/src/opw_kinematics opw_kinematics -DOPW_ENABLE_TESTING=OFF -DBUILD_TESTING=OFF
