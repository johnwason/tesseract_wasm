# wasm shim: no libomp for Emscripten. Provide an interface target with a serial omp.h stub;
# `#pragma omp` is ignored (code runs serially).
set(OpenMP_FOUND TRUE)
set(OpenMP_CXX_FOUND TRUE)
set(OpenMP_C_FOUND TRUE)
set(OpenMP_CXX_FLAGS "")
set(OpenMP_C_FLAGS "")
foreach(_l C CXX)
  if(NOT TARGET OpenMP::OpenMP_${_l})
    add_library(OpenMP::OpenMP_${_l} INTERFACE IMPORTED)
    set_property(TARGET OpenMP::OpenMP_${_l} PROPERTY INTERFACE_INCLUDE_DIRECTORIES "${CMAKE_CURRENT_LIST_DIR}/../omp_stub")
    set_property(TARGET OpenMP::OpenMP_${_l} PROPERTY INTERFACE_COMPILE_OPTIONS "-Wno-unknown-pragmas;SHELL:-include ${CMAKE_CURRENT_LIST_DIR}/../omp_stub/omp.h")
  endif()
endforeach()
