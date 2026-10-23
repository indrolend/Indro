cmake_minimum_required(VERSION 3.20)
project(NdraPairedResidue LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(ndra_original residue_trace.cpp "${NATIVE_ROOT}/game/Game.cpp")
target_include_directories(ndra_original PRIVATE "${NATIVE_ROOT}/game")

add_executable(ndra_migrated residue_trace.cpp "${MIGRATED_ROOT}/parent/game/Game.cpp")
target_include_directories(ndra_migrated PRIVATE "${MIGRATED_ROOT}/parent/game")

if(MSVC)
  target_link_options(ndra_original PRIVATE /STACK:8388608)
  target_link_options(ndra_migrated PRIVATE /STACK:8388608)
endif()
