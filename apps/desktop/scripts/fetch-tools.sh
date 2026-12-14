#!/usr/bin/env bash
# Fetches the two helpers the desktop build ships with. Both are stored in
# `vendor/` so the packaged app needs nothing installed on the user's machine.
#
#   yt-dlp  Unlicense        https://github.com/yt-dlp/yt-dlp
#   ffmpeg  GPL-3.0          https://johnvansickle.com/ffmpeg/
#
# Re-running is cheap: a file that is already present with the right size is
# left alone.
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p vendor

YTDLP_URL="https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
FFMPEG_URL="https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"

if [ ! -x vendor/yt-dlp ] || [ "$(stat -c%s vendor/yt-dlp)" -lt 10000000 ]; then
  echo "→ fetching yt-dlp"
  curl -fL --retry 3 -o vendor/yt-dlp.part "$YTDLP_URL"
  chmod +x vendor/yt-dlp.part
  mv vendor/yt-dlp.part vendor/yt-dlp
else
  echo "✓ yt-dlp present"
fi

if [ ! -x vendor/ffmpeg ]; then
  echo "→ fetching ffmpeg"
  tmp="$(mktemp -d)"
  curl -fL --retry 3 -o "$tmp/ffmpeg.tar.xz" "$FFMPEG_URL"
  tar -xf "$tmp/ffmpeg.tar.xz" -C "$tmp"
  install -m 755 "$(find "$tmp" -maxdepth 2 -name ffmpeg -type f | head -1)" vendor/ffmpeg
  rm -rf "$tmp"
else
  echo "✓ ffmpeg present"
fi

printf 'yt-dlp  %s  %s\n' "$(du -h vendor/yt-dlp | cut -f1)" "$(vendor/yt-dlp --version 2>/dev/null || echo '?')"
printf 'ffmpeg  %s  %s\n' "$(du -h vendor/ffmpeg | cut -f1)" "$(vendor/ffmpeg -version 2>/dev/null | head -1 | cut -d' ' -f1-3)"
