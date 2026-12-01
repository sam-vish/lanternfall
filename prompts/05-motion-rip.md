# 05 — Steal the motion, not the look

Reference site: <PASTE URL OF THE AWARD-WINNING SITE>

1. Open the reference in the browser and record a full scroll top to bottom, plus hovering the main buttons and links.
2. Go through the recording frame by frame (ffmpeg to frames). For every distinct animation, write a spec in `motion/specs.md`:
   trigger, what moves (letter, word, line, block, mask), which properties, duration, delay, stagger, and easing
   (estimate the curve from frame positions and give a cubic-bezier).
3. Ignore the reference's colours, fonts, images and layout completely. We only take the motion.
4. Pick the best 4-5 and map them onto LANTERNFALL:
   - the LANTERNFALL title and each landing line
   - small info lines (date, times, place)
   - the lantern counter ticking up
   - section transitions between landings
   Slow everything 10-20% if the original is snappy. This is a storybook.
5. Implement in `ui/overlay.ts` with GSAP, tied to the landing snaps from prompt 04.

Show me a side-by-side frame strip: the reference animation next to ours, for each one.
