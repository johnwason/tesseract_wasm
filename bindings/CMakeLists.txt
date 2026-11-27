cmake_minimum_required(VERSION 3.16)
project(tesseract_wasm_bindings LANGUAGES CXX)

find_package(tesseract REQUIRED COMPONENTS common environment kinematics visualization)
set(PLANNING_COMPONENTS
    command_language
    motion_planners_simple
    motion_planners_trajopt
    motion_planners_trajopt_ifopt
    motion_planners_ompl
    motion_planners_descartes
    time_parameterization_isp
    time_parameterization_totg
    time_parameterization_kdl
    time_parameterization_ruckig
    task_composer
    task_composer_planning
    task_composer_taskflow)
find_package(tesseract_planning REQUIRED COMPONENTS ${PLANNING_COMPONENTS})
find_package(tesseract_visualization_threejs REQUIRED)
find_package(jsoncpp REQUIRED)

# Browser/worker module: replaces the node test flags from wasm-common.cmake
get_filename_component(SHARE "${CMAKE_CURRENT_SOURCE_DIR}/../prefix/share" ABSOLUTE)
set(TESSERACT_WASM_PRELOAD
    ${SHARE}/tesseract/package.xml@/share/tesseract/package.xml
    ${SHARE}/tesseract/support/urdf@/share/tesseract/support/urdf
    ${SHARE}/tesseract/support/meshes/abb_irb2400@/share/tesseract/support/meshes/abb_irb2400
    ${SHARE}/tesseract/support/meshes/lbr_iiwa_14_r820@/share/tesseract/support/meshes/lbr_iiwa_14_r820
    ${SHARE}/tesseract_planning/package.xml@/share/tesseract_planning/package.xml
    ${SHARE}/tesseract_planning/task_composer/config@/share/tesseract_planning/task_composer/config)
set(PRELOAD_ARGS)
foreach(p IN LISTS TESSERACT_WASM_PRELOAD)
  string(APPEND PRELOAD_ARGS " --preload-file ${p}")
endforeach()
set(CMAKE_EXE_LINKER_FLAGS
    "-pthread -fwasm-exceptions -lembind -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=256MB -sMAXIMUM_MEMORY=4GB \
-sSTACK_SIZE=2MB -sDEFAULT_PTHREAD_STACK_SIZE=2MB -sPTHREAD_POOL_SIZE=16 -sPTHREAD_POOL_SIZE_STRICT=2 -sENVIRONMENT=web,worker,node -sMODULARIZE=1 -sEXPORT_ES6=1 \
-sEXPORT_NAME=createTesseract -sEXIT_RUNTIME=0 -Wno-pthreads-mem-growth -sEXPORTED_RUNTIME_METHODS=ENV,FS,getExceptionMessage,decrementExceptionRefcount \
--pre-js=${CMAKE_CURRENT_SOURCE_DIR}/prejs.js${PRELOAD_ARGS}")

option(TESSERACT_WASM_DEBUG "Keep function names and enable runtime assertions" OFF)
if(TESSERACT_WASM_DEBUG)
  string(APPEND CMAKE_EXE_LINKER_FLAGS " --profiling-funcs -sASSERTIONS=1 -sEXCEPTION_STACK_TRACES=1")
endif()

add_executable(tesseract_wasm tesseract_wasm.cpp)
set_target_properties(tesseract_wasm PROPERTIES SUFFIX ".mjs")
target_compile_features(tesseract_wasm PRIVATE cxx_std_17)
target_link_libraries(
  tesseract_wasm
  PRIVATE tesseract::environment
          tesseract::kinematics
          tesseract::command_language
          tesseract::task_composer
          tesseract::task_composer_planning_nodes
          tesseract::task_composer_taskflow
          tesseract::motion_planners_simple
          tesseract::motion_planners_trajopt
          tesseract::motion_planners_trajopt_ifopt
          tesseract::motion_planners_ompl
          tesseract::motion_planners_descartes
          tesseract::time_parameterization_isp
          tesseract::time_parameterization_totg
          tesseract::time_parameterization_kdl
          tesseract::time_parameterization_ruckig
          tesseract::tesseract_visualization_threejs
          JsonCpp::JsonCpp)
set_property(TARGET tesseract_wasm APPEND PROPERTY LINK_DEPENDS ${CMAKE_CURRENT_SOURCE_DIR}/prejs.js)
