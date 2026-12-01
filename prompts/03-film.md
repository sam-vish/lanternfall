# 03 — Make the film

Write the real `story(t)` following the SPEC.md beat table exactly.

- Camera: one continuous move, no cuts. Pan and zoom the layer stack: glide down the market street, follow Ollo to the dock,
  ride alongside him across the lake, tilt up into the sky for Lanternfall, come back down to the dock for the footer.
- Each beat sets: camera, time of day, Ollo + Pip position and pose (walk, stop, swim, sleep), lantern state, townsfolk schedule,
  and the sketch-to-colour amount for beat 1.
- Beat 1: the Rough.js pencil pass sits on top at full strength, then the watercolour washes bleed in under it in noisy patches
  (animated SVG mask), then the pencil lines hand over to the clean ink lines.
- Characters move by their real gait speed. If a beat is too short to walk somewhere, change where they start, never speed up the gait.
- Film timing: about 1.5s of hold on each landing, so the film breathes where the page will stop.

Render with the skill's capture script, 1920x1080, 30fps, 900 frames:
`node .claude/skills/line-art-animation/scripts/capture.ts "http://localhost:5173/?mode=film&debug" captures/film 900 30 1920 1080`
then `ffmpeg -framerate 30 -i captures/film/f%04d.png -c:v libx264 -preset veryfast -crf 16 -pix_fmt yuv420p -tune animation out/lanternfall-film.mp4`

Make a contact sheet at 1 frame per second, look at it, fix anything that pops or slides, re-render. Show me the sheet.
