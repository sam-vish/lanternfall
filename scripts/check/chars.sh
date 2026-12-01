#!/bin/bash
# chars.sh <outdir> [extra query] — render the character sheet and crop zooms of each Ollo.
set -e
OUT=${1:-shots/chars}; Q=${2:-}
node scripts/shots.ts --t 0.3 --vp 1920x1080 --q "view=chars${Q:+&$Q}" --out "$OUT" >/dev/null
IMG="$OUT/1920x1080/t0.30.png"
ffmpeg -y -loglevel error -i "$IMG" -vf "crop=400:360:150:150,scale=1000:-1:flags=lanczos" "$OUT/zoom-stand.png"
ffmpeg -y -loglevel error -i "$IMG" -vf "crop=560:330:200:700,scale=1120:-1:flags=lanczos" "$OUT/zoom-swim.png"
echo "$OUT"
