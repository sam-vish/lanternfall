# 00 — Setup

Read CLAUDE.md and SPEC.md fully first.

1. Install the line-art-animation skill into `.claude/skills/` and read its SKILL.md and every file in its `references/`.
   Copy its `lib/` into `src/lib/`. Read `examples/village/` closely, it is the nearest thing to what we're building.
2. Vite + TypeScript project. Install rough.js, gsap, lenis, @supabase/supabase-js. Playwright as a dev dependency.
3. Create every file in CLAUDE.md's file structure as a stub with a one-line comment saying what it will hold.
4. `story/timeline.ts`: `story(t)` that for now only pans a placeholder layer stack and moves the sky through the four SPEC.md colours.
5. `main.ts`: `?mode=film` runs t from time over 30s. Default runs t from scroll with Lenis (page height 1200vh, scene fixed).
   `?t=0.42` freezes at any point. Keep the skill's `?debug` stepping working in both modes.
6. `scripts/shots.ts` + `npm run shots` as described in CLAUDE.md.

Run it, look at the shots, confirm the sky moves correctly. Then stop and show me.
