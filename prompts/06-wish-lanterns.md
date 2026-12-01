# 06 — Release your lantern

Run `supabase/schema.sql` on the Supabase project first. Put the URL and anon key in `.env` as
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

Wish text is stored but NEVER shown on the site. The public only sees that a lantern exists (id, hue, time).
Do not add any way to read wishes from the client.

Build beat 6 from SPEC.md:
1. The form: sakuga-vfx `<sakuga-input>` (max 140 chars, every key kicks up a puff) and `<sakuga-button>` labelled Release.
   Install with `npx shadcn add finktheartist/sakuga-vfx/input` and `.../button`. Retint them with our palette through the `--sk-*` CSS variables.
2. On Release: call the `release_lantern(wish, hue)` RPC. Don't wait for it. Immediately draw the moment:
   the paper folds around the words in ink, a small flame lights inside, and the lantern rises from the bottom of the frame
   into the sky on the canvas layer. If the call fails, the lantern gutters out and a line says so. Call `button.done()` on success.
3. Cooldown: one lantern per 30s per browser (localStorage), button disabled while sending.
4. On load: read the count and the latest 2,000 rows from `public_lanterns`, add them to the sky (cap 5,000, oldest fade first).
5. Every 15s: fetch new rows and rise them in, so the sky visibly grows while people are on the page.
6. Counter line: "4,812 lanterns in the sky", using the counter motion from prompt 05.

Test: release 5 lanterns, reload, confirm they're in the sky and the count matches.
