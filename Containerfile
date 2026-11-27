# Build image for Tesseract -> WebAssembly
FROM docker.io/emscripten/emsdk:6.0.13
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ninja-build git curl zip unzip tar pkg-config python3 autoconf automake libtool make \
    && rm -rf /var/lib/apt/lists/*
# Newer CMake than distro (vcpkg/boost-cmake friendly)
RUN pip3 install --no-cache-dir --break-system-packages cmake==3.31.6 || pip3 install --no-cache-dir cmake==3.31.6
ENV VCPKG_FORCE_SYSTEM_BINARIES=1
