---
version: 1
slug: "demo-index-html"
primary_target: "demo/index.html"
related_targets: ["demo/main.ts"]
---

# Demo page (demo/)

Scope: the public demo page (Persuade) and the editor's «Traer lo de un área» checklist (Operate, inside HA's dialog: HA theme variables only). The card's internals are fixed.

Audience: English-speaking Home Assistant users from r/homeassistant and GitHub, often on a phone in the evening; Spanish when the browser asks. Action: tap a lamp, watch a day, then install from GitHub. Proof: the live card itself and its replay. No testimonials, stars or counts.

Design advisor: Fable (proposal 15-11). Build path: code-led (no image generation on this machine).

## Direction contract

THESIS: The page is the sky outside the room. Its whole ground is the visitor's local hour, and pressing the sun drags page and room through 24 hours together. Refuses the boxed demo on near-black with a glow.

OWN-WORLD: Drenched sky in four stops interpolated in oklch (night #141a33 / ink #f3ecdf, dawn #f0b9a0 / #2a1c2e, day #9cc4e4 / #10243a, dusk #5b3f86 / #fbeedd). Amber #ffb53d is the sun only, always a fill with #1d1403 text. Secondary ink is ink mixed into sky, never grey. Bricolage Grotesque display, Figtree body, Martian Mono only for clock times, self-hosted. One hairline 24 h rail with hour ticks, sunrise and sunset marks, the amber sun disc riding it; text tabs with an ink underline; solid-ink pills; no cards, borders or page shadows; the room floats on the sky (card background = sky). Raises: no decorative greys (Datamatics); sections are fields of sky separated by space (Quarry); one loud object per viewport, the sun (Aisle); one 8 px module (Pixorama).

STORY: See your room at your own hour, tap a lamp, press the sun, watch page and room live a day, read that in your house it replays the real last 24 h, install. Then Build yours: pick the area, tick, tap where each light goes.

FIRST VIEWPORT: Desktop 12 cols max 1320: 56 px strip (wordmark; Español, GitHub, ink Install pill). Cols 1-4 headline 44-68 px «One room, drawn live in Home Assistant.», subline, local line. Cols 5-12 tabs above a ~600 px stage. Full-width rail beneath with the sun at the current time: the primary action «Watch a day in 48 s». Phone: 48 px strip, two-line 31 px headline, two-line subline, tabs, stage max(360px, 100svh-410px) so the rail and its sun caption stay in the first viewport (the advisor's 316 px pushed the sun below the fold at 390x844), rail with the sun disc and a caption button under it, then the local line; during replay the head collapses and the stage grows. In build mode on phones the three steps sit above the editor.

FORM: «The sky over the room», candidate 7 of the advisor's grounded list (sun and almanac graphics); seed key 177b2973.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
