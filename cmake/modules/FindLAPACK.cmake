# wasm shim: LAPACK is only requested by tests (ikfast). Report found with no libraries.
set(LAPACK_FOUND TRUE)
set(LAPACK_LIBRARIES "")
if(NOT TARGET LAPACK::LAPACK)
  add_library(LAPACK::LAPACK INTERFACE IMPORTED)
endif()
