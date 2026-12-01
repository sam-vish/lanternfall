# LANTERNFALL kit

Drop this folder into an empty project folder, open it in Claude Code, and run the prompts in order.
CLAUDE.md loads automatically every session, so the rules and the look stay the same across every step.

## The pipeline: film first, page second
1. Draw the world in code (SVG ink + watercolour, line-art-animation for the characters).
2. Render it as a 30s film.
3. Hand the film to the agent and turn it into the scroll page. Same timeline, scroll replaces the clock.

| Step | Prompt | What you get | Video stage |
|---|---|---|---|
| 0 | prompts/00-setup.md | Project, skill installed, timeline stub, screenshot script | — |
| 1 | prompts/01-look-test.md | Ollo + Pip approved, then the lake at dusk as one finished frame | Build the world |
| 2 | prompts/02-world.md | Town, market, townsfolk, sky, lanterns (subagents) | Build the world |
| 3 | prompts/03-film.md | out/lanternfall-film.mp4 | Make the film |
| 4 | prompts/04-film-to-page.md | The scroll page with landings + interactions | Film to page |
| 5 | prompts/05-motion-rip.md | Text motion taken from a reference site | Steal the motion |
| 6 | prompts/06-wish-lanterns.md | Live wish lanterns on Supabase | Payoff |
| 7 | prompts/07-polish-ship.md | Perf, zero-asset proof, deploy | Ship |

Stop after step 1. If Ollo and the lake don't look like a picture book, fix that before building anything else.

Start with: `Read prompts/00-setup.md and do it.`
