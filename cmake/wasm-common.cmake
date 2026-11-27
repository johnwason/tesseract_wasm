# Initial cache (-C) shared by every non-vcpkg CMake project in the wasm build.
get_filename_component(_W "${CMAKE_CURRENT_LIST_DIR}/.." ABSOLUTE)
# vcpkg's install root: vcpkg_install.sh uses vcpkg_installed/, the CI action vcpkg/installed/
if(DEFINED ENV{VCPKG_INSTALLED_DIR})
  set(_I "$ENV{VCPKG_INSTALLED_DIR}")
else()
  set(_I "${_W}/vcpkg_installed")
endif()
set(VCPKG_TARGET_TRIPLET wasm32-emscripten-pthreads CACHE STRING "")
set(VCPKG_INSTALLED_DIR ${_I} CACHE PATH "")
set(VCPKG_MANIFEST_MODE OFF CACHE BOOL "")
set(VCPKG_CHAINLOAD_TOOLCHAIN_FILE ${_W}/vcpkg/scripts/toolchains/emscripten.cmake CACHE FILEPATH "")
set(CMAKE_BUILD_TYPE Release CACHE STRING "")
set(BUILD_SHARED_LIBS OFF CACHE BOOL "")
set(CMAKE_INSTALL_PREFIX ${_W}/prefix CACHE PATH "")
set(CMAKE_PREFIX_PATH "${_W}/prefix" CACHE STRING "")
set(CMAKE_FIND_ROOT_PATH "${_W}/prefix;${_I}/wasm32-emscripten-pthreads" CACHE STRING "")
set(CMAKE_C_FLAGS "-pthread -fwasm-exceptions" CACHE STRING "")
set(CMAKE_CXX_FLAGS "-pthread -fwasm-exceptions" CACHE STRING "")
# Executables (tests/examples) run under node: real FS access, threads pool, proxied main.
set(CMAKE_EXE_LINKER_FLAGS
    "-pthread -fwasm-exceptions -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=256MB -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=2MB -sDEFAULT_PTHREAD_STACK_SIZE=2MB -sPTHREAD_POOL_SIZE=16 -sPROXY_TO_PTHREAD=1 -sEXIT_RUNTIME=1 -sNODERAWFS=1 -sENVIRONMENT=node,worker -Wno-pthreads-mem-growth --pre-js=${_W}/cmake/node_env_prejs.js"
    CACHE STRING "" FORCE)
set(CMAKE_CROSSCOMPILING_EMULATOR node CACHE STRING "")
set(CMAKE_POSITION_INDEPENDENT_CODE OFF CACHE BOOL "")
set(CMAKE_MODULE_PATH "${_W}/cmake/modules" CACHE STRING "")
set(CMAKE_PROJECT_INCLUDE "${_W}/cmake/static_plugins.cmake" CACHE FILEPATH "")
set(CMAKE_FIND_PACKAGE_TARGETS_GLOBAL ON CACHE BOOL "")
