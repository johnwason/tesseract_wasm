#!/usr/bin/env bash
# Non-vcpkg upstream deps of tesseract (offline).
set -euo pipefail
W="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S=$W/scripts/build_pkg.sh
$S $W/src/ros_industrial_cmake_boilerplate rosi_cmake_boilerplate
$S $W/src/boost_plugin_loader boost_plugin_loader -DBUILD_TESTING=OFF -DBUILD_EXAMPLES=OFF
$S $W/src/opw_kinematics opw_kinematics -DOPW_ENABLE_TESTING=OFF -DBUILD_TESTING=OFF
