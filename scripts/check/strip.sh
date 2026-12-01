#!/bin/bash
# strip.sh <who: walker|swimmer> <out.png> [frames] [fps] — follow one Ollo on the character sheet,
# capture frames deterministically, tile them into a strip.
set -e
WHO=$1; OUT=$2; N=${3:-12}; FPS=${4:-12}
DIR=$(mktemp -d)
KEY=$([ "$WHO" = swimmer ] && echo swimX || echo walkX)
Y=$([ "$WHO" = swimmer ] && echo 300 || echo 70)
FRAME="(() => { const s = __lf.state; const v = document.querySelector('svg.layer'); v.setAttribute('viewBox', (s.$KEY - 115) + ' $Y 250 210'); return true })()"
node .claude/skills/line-art-animation/scripts/capture.ts "${LF_URL:-http://localhost:5173}/?view=chars&debug&clock=3" "$DIR" $N $FPS 500 420 "true" "$FRAME" >/dev/null
COLS=$(( N > 6 ? 6 : N )); ROWS=$(( (N + COLS - 1) / COLS ))
ffmpeg -y -loglevel error -i "$DIR/f%04d.png" -vf "scale=330:-1,tile=${COLS}x${ROWS}:padding=3:color=white" -frames:v 1 -update 1 "$OUT"
rm -rf "$DIR"; echo "$OUT"
