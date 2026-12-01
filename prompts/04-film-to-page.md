# 04 — Turn the film into the scroll page

Here's the film: out/lanternfall-film.mp4. Turn it into a landing page for the festival.

1. **Watch it first.** Pull one frame per second with ffmpeg and look at every frame, then write down in `notes/film.md`:
   - the carrying idea: the one thing that runs through the whole film and ties it together
     (here it's the day turning into night while Ollo carries the wishes across)
   - the list of elements the film uses (characters, places, props, lights)
   - where the film pauses, those become the landings
2. **The page plays the film with the scroll.** Don't build a second animation. Bind the same `story(t)` to scroll with
   ScrollTrigger scrub + Lenis. Scrolling down plays the story forward, scrolling up rewinds it.
3. **Landings.** The 4 landing t values in SPEC.md are snap points. If a visitor stops anywhere near one, the page eases onto it.
   A half scroll must never leave text half shown.
4. **Two surfaces.** The scene is the marketing surface, its job is the feeling. The copy is the information surface, its job is clarity.
   The copy is not a card on top of the scene. Place it where the drawing leaves room: in the sky, on the lake, on a hanging banner,
   on the side of a stall. Readable at every landing.
5. **Make it a world, not a video.** Things the film can't do: pointer movement is wind (bunting, lanterns, Pip's hair), clicking a
   townsperson makes them wave or tip a hat, clicking the birds scatters them, clicking a lit window makes someone lean out.
6. End on the conversion: beat 6, release your lantern (prompt 06 builds it, leave the slot).

Then run `scripts/scrollrec.ts`: a real wheel scroll top to bottom recorded at 20fps. Look through it and fix any stutter, wrong snap
or half-faded text.
