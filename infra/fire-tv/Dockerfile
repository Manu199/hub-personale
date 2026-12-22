# Builds the screensaver and talks to the Fire TV with Debian's own packages: no Android Studio,
# no Google SDK to install on the PC. Bullseye is the last release with the dex compiler and the
# Android platform among them; it is out of support, so its packages come from Debian's archive.
FROM debian:bullseye-slim
RUN printf '%s\n' \
    'deb http://archive.debian.org/debian bullseye main' \
    'deb http://archive.debian.org/debian-security bullseye-security main' \
    > /etc/apt/sources.list \
  && apt-get -o Acquire::Check-Valid-Until=false update \
  && apt-get install -y --no-install-recommends \
    aapt adb apksigner dalvik-exchange default-jdk-headless libandroid-23-java zipalign \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY AndroidManifest.xml build.sh install.sh ./
COPY res res
COPY src src
RUN sed -i 's/\r$//' build.sh install.sh
ENTRYPOINT ["bash"]
