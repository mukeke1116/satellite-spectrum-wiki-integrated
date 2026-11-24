cmake_minimum_required(VERSION 3.20)
project(HXrag LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_executable(hxrag
    src/main.cpp
    src/config.cpp
    src/rag.cpp
    src/server.cpp
)

target_include_directories(hxrag PRIVATE src third_party)
if(WIN32)
    target_sources(hxrag PRIVATE src/http_client.cpp)
    target_link_libraries(hxrag PRIVATE winhttp ws2_32 shell32)
else()
    find_package(CURL REQUIRED)
    target_sources(hxrag PRIVATE src/http_client_posix.cpp)
    target_link_libraries(hxrag PRIVATE CURL::libcurl)
endif()

if(MSVC)
    target_compile_options(hxrag PRIVATE /W4 /utf-8)
elseif(WIN32)
    target_compile_options(hxrag PRIVATE -Wall -Wextra -Wpedantic)
    target_link_options(hxrag PRIVATE -static -static-libgcc -static-libstdc++)
else()
    target_compile_options(hxrag PRIVATE -Wall -Wextra -Wpedantic)
endif()
