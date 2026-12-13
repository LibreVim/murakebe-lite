#!/usr/bin/env bash
# Regenerates every raster icon from the SVG sources in this folder.
# Requires rsvg-convert and python3 with Pillow.
set -euo pipefail

cd "$(dirname "$0")"
root="$(cd ../.. && pwd)"
web="$root/apps/web/public"
res="$root/apps/android/android/app/src/main/res"

render() { # render <source.svg> <size> <out.png>
  rsvg-convert -w "$2" -h "$2" "$1" -o "$3"
}

round_mask() { # round_mask <file> <size>
  python3 - "$1" "$2" <<'PY'
import sys
from PIL import Image, ImageDraw

path, size = sys.argv[1], int(sys.argv[2])
scale = 4
big = Image.open(path).convert("RGBA").resize((size * scale, size * scale), Image.LANCZOS)
mask = Image.new("L", (size * scale, size * scale), 0)
ImageDraw.Draw(mask).ellipse((0, 0, size * scale - 1, size * scale - 1), fill=255)
big.putalpha(Image.composite(big.getchannel("A"), Image.new("L", big.size, 0), mask))
big.resize((size, size), Image.LANCZOS).save(path)
PY
}

# Web
cp app-icon.svg "$web/favicon.svg"
cp app-icon-maskable.svg "$web/icon-maskable.svg"
render app-icon.svg 512 "$web/icon-512.png"
render app-icon.svg 192 "$web/icon-192.png"
render app-icon.svg 180 "$web/apple-touch-icon.png"
render app-icon-maskable.svg 512 "$web/icon-maskable-512.png"

# Android launcher icons: baseline 48dp legacy, 108dp adaptive foreground.
for entry in mdpi:48:108 hdpi:72:162 xhdpi:96:216 xxhdpi:144:324 xxxhdpi:192:432; do
  density="${entry%%:*}"
  rest="${entry#*:}"
  legacy="${rest%%:*}"
  adaptive="${rest##*:}"
  dir="$res/mipmap-$density"

  render app-icon.svg "$legacy" "$dir/ic_launcher.png"
  render app-icon.svg "$legacy" "$dir/ic_launcher_round.png"
  round_mask "$dir/ic_launcher_round.png" "$legacy"

  render app-icon-foreground.svg "$adaptive" "$dir/ic_launcher_foreground.png"
  render app-icon-monochrome.svg "$adaptive" "$dir/ic_launcher_monochrome.png"
done

echo "icons regenerated"
