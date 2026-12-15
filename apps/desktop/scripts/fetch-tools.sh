#!/usr/bin/env bash
# Fetches the helpers the desktop build ships with. Both are stored in
# `vendor/` so the packaged app needs nothing installed on the user's machine.
#
#   yt-dlp  Unlicense        https://github.com/yt-dlp/yt-dlp
#   ffmpeg  GPL-3.0          https://johnvansickle.com/ffmpeg/  (Linux)
#                            https://www.gyan.dev/ffmpeg/      (Windows)
#
# Usage:
#   ./fetch-tools.sh              Linux binaries into vendor/
#   ./fetch-tools.sh --windows    Windows binaries into vendor/win32/
#   ./fetch-tools.sh --all        both
#
# Re-running is cheap: a file that is already present with the right size is
# left alone.
set -euo pipefail

cd "$(dirname "$0")/.."

want_linux=1
want_windows=0
case "${1:-}" in
  --windows) want_linux=0; want_windows=1 ;;
  --all) want_windows=1 ;;
  "") ;;
  *)
    echo "unknown option: $1" >&2
    exit 2
    ;;
esac

fetch_linux() {
  mkdir -p vendor

  if [ ! -x vendor/yt-dlp ] || [ "$(stat -c%s vendor/yt-dlp)" -lt 10000000 ]; then
    echo "→ fetching yt-dlp (linux)"
    curl -fL --retry 3 -o vendor/yt-dlp.part \
      "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
    chmod +x vendor/yt-dlp.part
    mv vendor/yt-dlp.part vendor/yt-dlp
  else
    echo "✓ yt-dlp (linux) present"
  fi

  if [ ! -x vendor/ffmpeg ]; then
    echo "→ fetching ffmpeg (linux)"
    tmp="$(mktemp -d)"
    curl -fL --retry 3 -o "$tmp/ffmpeg.tar.xz" \
      "https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"
    tar -xf "$tmp/ffmpeg.tar.xz" -C "$tmp"
    install -m 755 "$(find "$tmp" -maxdepth 2 -name ffmpeg -type f | head -1)" vendor/ffmpeg
    rm -rf "$tmp"
  else
    echo "✓ ffmpeg (linux) present"
  fi

  printf 'linux  yt-dlp %s  %s\n' "$(du -h vendor/yt-dlp | cut -f1)" \
    "$(vendor/yt-dlp --version 2>/dev/null || echo '?')"
  printf 'linux  ffmpeg %s  %s\n' "$(du -h vendor/ffmpeg | cut -f1)" \
    "$(vendor/ffmpeg -version 2>/dev/null | head -1 | cut -d' ' -f1-3)"
}

fetch_windows() {
  mkdir -p vendor/win32

  if [ ! -s vendor/win32/yt-dlp.exe ] || [ "$(stat -c%s vendor/win32/yt-dlp.exe)" -lt 5000000 ]; then
    echo "→ fetching yt-dlp.exe"
    curl -fL --retry 3 -o vendor/win32/yt-dlp.exe.part \
      "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
    mv vendor/win32/yt-dlp.exe.part vendor/win32/yt-dlp.exe
  else
    echo "✓ yt-dlp.exe present"
  fi

  if [ ! -s vendor/win32/ffmpeg.exe ]; then
    echo "→ fetching ffmpeg.exe"
    tmp="$(mktemp -d)"
    curl -fL --retry 3 -o "$tmp/ffmpeg.zip" \
      "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
    unzip -o -j "$tmp/ffmpeg.zip" "*/bin/ffmpeg.exe" -d vendor/win32 >/dev/null
    rm -rf "$tmp"
  else
    echo "✓ ffmpeg.exe present"
  fi

  printf 'windows yt-dlp %s\n' "$(du -h vendor/win32/yt-dlp.exe | cut -f1)"
  printf 'windows ffmpeg %s\n' "$(du -h vendor/win32/ffmpeg.exe | cut -f1)"
}

[ "$want_linux" = 1 ] && fetch_linux
[ "$want_windows" = 1 ] && fetch_windows

exit 0
