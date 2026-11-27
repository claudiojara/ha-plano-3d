# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Home Assistant users who already have lights, blinds and sensors in a room and want a dashboard that shows that room as it is, not a grid of tiles. The demo's primary visitor arrives from a post on r/homeassistant or from GitHub, reads English (Spanish when the browser asks for it), and decides in seconds whether to install. The card's own user is the household: someone tapping a lamp on a wall tablet or phone.

## Product Purpose
Plano 3D (`custom:ha-plano-3d-card`, MIT) is a Lovelace card that draws one room in 3D and keeps it live: each light glows with its real colour and brightness, blinds, doors, windows, climate and the TV move with their entities, and tapping an object controls it. Success for the demo: a visitor understands the idea in one look, plays with it, and follows the link to install.

## Positioning
One room, drawn in depth and full of information, inside the user's own dashboard, rather than a whole-house app. Things only this card does: replay the last 24 hours of the room («Repetir el día», with download and video), a window panel with the day's sun, power and temperature per zone, the light roulette and seasonal touches. Neighbours (Homescape, NeonPlan 3D, ha-dollhouse) model whole houses; this card does not compete on that.

## Operating Context
Runs inside Home Assistant dashboards (desktop, phones, wall tablets) with HA's theme variables; set up with the visual editor (room, lights placed by tapping the preview, devices, scenes from an HA area, «Traer lo de un área»). The public demo is a static page on a simulated Home Assistant (`demo/`, `pnpm build:demo`), meant for GitHub Pages under `/ha-plano-3d/`.

## Capabilities and Constraints
- Everything runs locally; no cloud, no account, no tokens in the card (uses the `hass` object Lovelace passes).
- All 3D geometry is generated in code (three.js + Lit), one ES module.
- The demo must not use the owner's real data: its day replay is synthetic.
- Spanish and English UI.
- Not decided: public release date, GitHub Pages enablement (waits for the owner's go-ahead).

## Brand Commitments
- Name: «Plano 3D».
- Amber accent `#ffb53d` (the card's primary colour) stays.
- Voice: local and private, no cloud, plain words.

## Evidence on Hand
- The live card itself (the demo embeds it), `shots/` screenshots, the PDF guide in `docs/guia/`, the day video renders.
- No testimonials, user counts, stars or press: do not invent any.

## Product Principles
1. Show the room as it is now; the 3D is the interface, not decoration.
2. Local first: nothing leaves the house, and the demo leaves nothing leave the browser.
3. Easy to make your own: from an HA area to a placed room in minutes.
4. One room done deeply beats a whole house done shallowly.
