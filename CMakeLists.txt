# Kosmik VJ Pack: FFGL plugins for Resolume Arena, Windows (x64) and macOS (universal).
#   Windows: cmake -S . -B build -A x64 && cmake --build build --config Release
#   macOS:   cmake -S . -B build -G Xcode -DCMAKE_OSX_ARCHITECTURES="arm64;x86_64" && cmake --build build --config Release
#            (or plugin/build_mac.sh, which needs only the Xcode command line tools)
cmake_minimum_required(VERSION 3.20)
project(KosmikVJ LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_OSX_DEPLOYMENT_TARGET 12.0 CACHE STRING "")
find_package(Python3 REQUIRED COMPONENTS Interpreter)

set(FFGL_LIB ${CMAKE_SOURCE_DIR}/third_party/ffgl/source/lib)
set(GLEW_DIR ${CMAKE_SOURCE_DIR}/third_party/ffgl/deps/glew-2.1.0)
file(GLOB SHADER_FILES ${CMAKE_SOURCE_DIR}/visuals/*/*.frag ${CMAKE_SOURCE_DIR}/visuals/*/manifest.json
  ${CMAKE_SOURCE_DIR}/plugin/glsl/*.glsl ${CMAKE_SOURCE_DIR}/assets/*/*.png)
set(SHADERS_H ${CMAKE_SOURCE_DIR}/plugin/src/generated/shaders.h)
add_custom_command(
  OUTPUT ${SHADERS_H} ${CMAKE_SOURCE_DIR}/plugin/src/generated/textures.h ${CMAKE_SOURCE_DIR}/plugin/src/generated/texture_logo.h
  COMMAND Python3::Interpreter ${CMAKE_SOURCE_DIR}/tools/embed_shaders.py
  DEPENDS ${SHADER_FILES} ${CMAKE_SOURCE_DIR}/tools/embed_shaders.py
  COMMENT "Embedding shaders")
add_custom_target(kosmik_shaders DEPENDS ${SHADERS_H} ${CMAKE_SOURCE_DIR}/plugin/src/generated/textures.h ${CMAKE_SOURCE_DIR}/plugin/src/generated/texture_logo.h)

function(kosmik_plugin target display_name)
  add_library(${target} MODULE ${CMAKE_SOURCE_DIR}/plugin/src/${target}.cpp ${FFGL_LIB}/FFGLSDK.cpp)
  add_dependencies(${target} kosmik_shaders)
  target_include_directories(${target} PRIVATE ${FFGL_LIB} ${CMAKE_SOURCE_DIR}/plugin/src)
  set_target_properties(${target} PROPERTIES OUTPUT_NAME "${display_name}" PREFIX "")
  if(APPLE)
    set_target_properties(${target} PROPERTIES BUNDLE TRUE BUNDLE_EXTENSION bundle
      MACOSX_BUNDLE_GUI_IDENTIFIER com.kosmik.ffgl.${target})
    target_compile_definitions(${target} PRIVATE TARGET_OS_MAC=1 NDEBUG=1)
    target_link_libraries(${target} PRIVATE "-framework OpenGL" "-framework Carbon" "-framework AppKit")
  elseif(WIN32)
    target_include_directories(${target} PRIVATE ${GLEW_DIR}/include)
    target_compile_definitions(${target} PRIVATE GLEW_STATIC NDEBUG _WINDOWS _USRDLL)
    target_link_libraries(${target} PRIVATE ${GLEW_DIR}/lib/Release/x64/glew32s.lib opengl32)
    # /MD like the official SDK (glew32s.lib is built with it); Arena's installer already brings the VC++ runtime.
    set_property(TARGET ${target} PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreadedDLL")
  endif()
endfunction()

kosmik_plugin(Kosmik "Kosmik")
kosmik_plugin(KosmikLook "Kosmik Look")
kosmik_plugin(KosmikRouter "Kosmik Router")
kosmik_plugin(KosmikFX "Kosmik FX")
