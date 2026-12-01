# 07 — Polish, verify, ship

1. Full `npm run shots` and a full scroll recording. Go beat by beat, list every problem you can see, fix all of them.
2. Performance: fps on every beat in a real tab. Anything under 55fps, find the cause (too many SVG nodes, the displacement filter
   on big layers, lantern overdraw) and fix it. Check the mobile fallback at 390x844.
3. Zero-asset proof: build for production, list every file in `dist/` and every network request on load.
   No image, model, video or audio files. Fonts and Supabase calls are the only allowed requests.
4. Loader: while fonts load, Ollo draws himself in pencil line by line, max 2s.
5. Meta: title, description, and an OG image rendered from beat 5 at build time.
6. Deploy to Vercel. Give me the URL and a short list of what you'd still improve.
