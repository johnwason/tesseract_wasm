# Emscripten wasm32 with pthreads + native wasm exceptions, static, release-only.
# Every library (deps and tesseract) must share these flags.
include("${CMAKE_CURRENT_LIST_DIR}/../vcpkg/triplets/community/wasm32-emscripten.cmake")
set(VCPKG_BUILD_TYPE release)
set(VCPKG_C_FLAGS "-pthread -fwasm-exceptions")
set(VCPKG_CXX_FLAGS "-pthread -fwasm-exceptions")
set(VCPKG_LINKER_FLAGS "-pthread -fwasm-exceptions")
