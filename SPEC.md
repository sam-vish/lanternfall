# LANTERNFALL — story + beats

## Story
In a small town by a mountain lake lives Ollo, an old pelican, and Pip, the kid who rides him.
Once a year, on the last night of summer, every house writes one wish and seals it inside a paper lantern.
Ollo carries them all across the lake. At midnight the town lets them go together and the whole sky fills up.

## Characters
- **Ollo**: big, round, gentle white pelican. Huge orange beak with a pouch, tiny wings, orange webbed feet.
  Wears a small red saddle blanket with yellow polka dots. Slow, dignified waddle. Blinks.
- **Pip**: small kid, navy coat, blue hair sticking out, sits on the saddle. Holds a lantern on a bent pole that hangs in front of Ollo's beak.
- **Townsfolk**: tiny simple figures (capsule body, sphere head, colorful clothes, some with umbrellas). Instanced.
- **Easter egg**: one tiny pelican riding a bicycle somewhere in the market. Ride loop, never centered.

## Copy + beats
`t` ranges are the scroll timeline. A **landing** is a stop: scroll snaps here, motion pauses, text is fully readable.

| # | t range | Scene | What happens | On-screen copy |
|---|---|---|---|---|
| 1 | 0.00–0.12 | The sketch | The market street as Rough.js pencil lines on bare paper. Watercolour bleeds in under the lines as you scroll. | LANTERNFALL / *Every pixel on this page is drawn in code.* |
| 2 | 0.12–0.30 | Morning market | Camera glides down the market street. Ollo and Pip waddle through stalls, bunting, townsfolk. | **Landing 1 (t=0.24):** *One night a year, the whole town lets go.* / Aug 31 · Lake Mirelle |
| 3 | 0.30–0.48 | Collecting wishes | Doors open, people hand Pip lanterns, the basket on Ollo's back fills up. | **Landing 2 (t=0.42):** *Every house writes one wish.* / Music on the docks from 7pm. Food stalls all night. Release at midnight. |
| 4 | 0.48–0.68 | The lake at dusk | Ollo swims across still water. First lanterns float beside him and reflect in the lake. Sky: day blue to orange to violet. | **Landing 3 (t=0.62):** *Ollo carries them across.* |
| 5 | 0.68–0.86 | Lanternfall | Midnight. Thousands of lanterns (canvas layer) rise past the mountain. Hot air balloons drift through. Camera tilts up. | **Landing 4 (t=0.80):** *And at midnight, the sky fills up.* |
| 6 | 0.86–0.96 | Release yours | Sky stays full. Wish form appears. Submitted wishes become lanterns that rise from the bottom of the frame. | *Write a wish. Let it go.* / [ your wish ] / **Release** / "4,812 lanterns in the sky" |
| 7 | 0.96–1.00 | Footer | Ollo asleep on the dock, Pip leaning on him. | Made entirely in code. No images, no models, no video. |

## Sky by time
day `#8EC3E6` → dusk `#F2A86B` (t≈0.55) → violet `#7A5BA6` (t≈0.65) → night `#1E2448` (t≥0.72)

## The film (Stage 2)
30 seconds, 1920x1080, 30fps. Same `story(t)` with t driven by time and an ease that lingers on each landing.
No UI overlay in the film except the LANTERNFALL title at the start and "Aug 31 · Lake Mirelle" at the end.
