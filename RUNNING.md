# LANTERNFALL — running and deploying

A one-page scroll site for a fictional lantern festival, drawn entirely in code: SVG ink line art with watercolour
washes, a canvas lantern sky, no image/video/audio/model files. Film first (30 s, `out/lanternfall-film.mp4`), page second.

## Run
```sh
npm install
npm run dev            # http://localhost:5173
```
Flags: `?t=0.42` freeze story time · `?mode=film` the film clock · `?debug` exact stepping (`__step`) ·
`?view=chars` the Ollo + Pip look test · `?view=town|townsfolk|sky|lanterns` area previews · `?hq` full watercolour filters on the page.

## Build / deploy (Vercel)
```sh
npm run build          # vite build + og.png rendered from beat 5 (skipped quietly if no Chromium)
```
`vercel.json` is set (output `dist`). For live wish lanterns: run `supabase/schema.sql` on a Supabase project and set
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (see `.env.example`) in Vercel's env, then redeploy. Without them the
wish form uses a local in-browser store.

## Checks
`npm run typecheck` · `npm run shots` · `npm run scrollrec` · `node scripts/check/*.ts` (perf, assets, wish, interact, …).
Film: `node .claude/skills/line-art-animation/scripts/capture.ts "http://localhost:4173/?mode=film&debug" captures/film 900 30 1920 1080`
from `npx vite preview --port 4173`, then the ffmpeg line in prompts/03-film.md.

The original kit files (README.md, prompts, SPEC, CLAUDE.md) are unchanged; progress log in `PROGRESS.md`.
