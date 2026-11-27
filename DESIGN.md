---
name: "Plano 3D"
description: "The sky over the room: a public demo page whose whole ground is the visitor's hour."
colors:
  sky-night: "#141a33"
  sky-dawn: "#f0b9a0"
  sky-day: "#9cc4e4"
  sky-dusk: "#5b3f86"
  ink-light: "#f3ecdf"
  ink-dark: "#10243a"
  ink-mid-dark: "#03070d"
  ink-mid-light: "#ffffff"
  sun: "#ffb53d"
  on-sun: "#1d1403"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, sans-serif"
    fontSize: "clamp(40px, 4.6vw, 66px)"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.035em"
    fontVariation: "\"opsz\" 96"
  wordmark:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
  body-lead:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  title:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1
  label:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1
  button:
    fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1
  clock:
    fontFamily: "Martian Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "0.02em"
rounded:
  focus: "4px"
  pill: "999px"
  disc: "50%"
spacing:
  u1: "8px"
  u2: "16px"
  gutter: "24px"
  u4: "32px"
  side: "40px"
  u6: "48px"
  strip: "56px"
components:
  pill-install:
    backgroundColor: "{colors.ink-light}"
    textColor: "{colors.sky-night}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "44px"
  sun-disc:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.on-sun}"
    rounded: "{rounded.disc}"
    size: "44px"
  tab:
    textColor: "{colors.ink-light}"
    typography: "{typography.title}"
    padding: "12px 0 10px"
  nav-link:
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 10px"
---

# Design System: Plano 3D

## Overview

**Creative North Star: "The sky over the room"**

The demo page is the sky outside the room. Its entire ground is one colour, the sky at the visitor's local hour, interpolated in oklch between four keyframes placed around today's sunrise and sunset. Pressing the sun drags the page and the embedded room through 24 hours together, so the page never sits still as a neutral frame around a product; it is the weather the product lives in.

Density is low and the composition is spare: a thin strip, a large display headline, the room on a stage, and one hairline 24-hour rail running the full width. Sections are fields of sky separated by space, never boxes. There is exactly one loud object in any viewport, the amber sun disc on the rail, and it is also the primary action.

The world refuses the boxed demo on near-black with a glow. Nothing on the page is grey: every secondary tone is ink mixed into the current sky, so the palette stays in key at every hour.

**Key Characteristics:**
- One drenched ground colour that follows the clock (four sky stops, oklch interpolation).
- Ink flips between a cream and a deep navy by computed contrast, never by time of day alone.
- Amber is the sun and nothing else.
- Lines are hairlines; containers are absent.
- Clock times speak in a monospace; everything else in a warm grotesque pair.

## Colors

A four-hour sky with two inks and one sun; every other tone is derived by mixing, never picked.

### Primary
- **Sun Amber** (`sun`): the sun disc on the rail, the build-mode step sun, the wordmark's dot, the favicon, text selection, and the 24% halo ring around the disc. A brand commitment from PRODUCT.md and the card's primary colour.
- **Ember Text** (`on-sun`): the glyph or text sitting on amber; the only colour amber is ever paired with.

### Neutral (the sky)
- **Night Sky** (`sky-night`): the ground before dawn and after dusk; also the initial value and the initial `theme-color`, which the page then rewrites to the current sky every frame.
- **Dawn Blush** (`sky-dawn`): the keyframe at sunrise.
- **Day Blue** (`sky-day`): the plateau from two hours after sunrise to two hours before sunset.
- **Dusk Violet** (`sky-dusk`): the keyframe at sunset.

The keyframes sit at sunrise -1.4 h (night), sunrise (dawn), sunrise +2 h and sunset -2 h (day), sunset (dusk), sunset +1.4 h (night). Between two keyframes the ground is `color-mix(in oklch, a p%, b)`. The page `html` background eases with a 0.6 s transition.

### Neutral (the ink)
- **Cream Ink** (`ink-light`): text on dark skies.
- **Harbour Navy Ink** (`ink-dark`): text on light skies.
- **Deepest Ink** (`ink-mid-dark`) and **Pure White Ink** (`ink-mid-light`): used only on mid-value skies, where the base ink would fall under 6:1.

The direction contract named a plum ink for dawn and a warm cream for dusk; the build does not use them. Only the two base inks and their two mid-sky extremes ship.

### Named Rules
**The Contrast Picks The Ink Rule.** The ink is whichever of cream or navy has more contrast against the current sky mix, not a per-stop choice. If that ink is under 6:1, it steps to the deepest navy or pure white, and secondary ink collapses to primary ink so body text holds 4.5:1.

**The Ink-Into-Sky Rule.** Secondary ink is `color-mix(in oklch, ink 74%, sky)`; tertiary ink is `color-mix(in oklch, ink 40%, sky)`. Tertiary ink carries only lines, ticks and the scrollbar, never text. No decorative greys anywhere on the page.

**The One Sun Rule.** On the page, amber appears only as the sun and its echoes (disc, step sun, wordmark dot, halo, selection), always as a fill with ember text on it. It is never text colour, border or background of a section.

## Typography

**Display Font:** Bricolage Grotesque (with ui-sans-serif), self-hosted variable, weights 400-800, width 75-100%
**Body Font:** Figtree (with ui-sans-serif, system-ui), self-hosted variable, weights 400-700
**Label/Mono Font:** Martian Mono (with ui-monospace), self-hosted, weights 400-600

**Character:** A tight, ink-heavy grotesque with an optical-size axis for the headline, over a friendly, open humanist sans for reading; the monospace is the almanac's voice, reserved for the rail.

### Hierarchy
- **Display** (700, clamp(40px, 4.6vw, 66px), 0.98, -0.035em, opsz 96, balanced wrap): the single headline. On phones it is 31px / 1.04, two lines.
- **Wordmark** (700, 20px, -0.02em, display face): «Plano 3D» in the strip, after the 14px amber dot.
- **Body lead** (400, 18px, 1.55, max 38ch, secondary ink, pretty wrap): the subline under the headline; 16px on phones.
- **Body** (400, 16px, 1.5): base page text; the local line and the footer step down to 15px and 14px.
- **Title** (600, 16px): tab labels; the sun's action label is the same face at 700 (17px on phones).
- **Label** (500, 15px): strip links in secondary ink.
- **Button** (600, 15px): pill labels.
- **Clock** (500, 11 to 14px, 0.02em on the rail): times next to the sun, hour numbers, and the sunrise and sunset marks.

### Named Rules
**The Almanac Voice Rule.** Martian Mono appears only on the 24 h rail and in the sun's clock readout. It never sets a headline, a button label or body copy.

## Layout

A 12-column grid, max width 1320px, 40px side padding, 24px gutter. The strip is 56px tall (48px on phones). Desktop: copy in columns 1-4, tabs and a 600px stage in columns 5-12, then the full-width rail. Below 1100px the split becomes 5/7. In build mode the copy hides, the stage takes columns 1-7, and the editor host sits sticky in columns 8-12 (min 380px).

Below 900px the page becomes one column in reading order (strip, copy, stage, rail, sun caption, local line, editor, footer), sides and gutter drop to 16px, and the stage height is `max(360px, 100svh - 410px)` so the rail and the sun caption stay in the first viewport. During a replay on a phone the copy and tabs fold away and the stage grows to `100svh - 190px`.

Vertical rhythm is built from an 8px unit (`--u`): 8, 12, 16, 24, 32 and 48 between blocks. Component internals (10px, 18px, 6px gaps and padding) sit off the module, so the module governs spacing between blocks, not every measurement.

## Elevation & Depth

The page is flat. There are no shadows on the page; depth comes from the 3D room itself and from the sky moving behind it. The only ring is the sun's halo, a 6px outline of amber at 24%, which reads as glow, not elevation.

### Named Rules
**The Room Floats On The Sky Rule (intent; see open item).** The embedded card gets a transparent card background, no box shadow and no border width, so the room is meant to sit directly on the sky without a slab.

**Open item, owner decision pending.** The card's own stage still paints a ground: at night `.stage.night` (src/ha-plano-3d-card.ts) draws a near-black radial gradient, and by day the base `.stage` draws a faint 12% grey radial wash with a 12px radius. At night this reads as a dark box on the night sky, and on a day sky the stage edge is faintly visible. Until the owner decides whether the card's stage yields to the host page, treat this rule as the target, not as achieved; do not copy the card's stage colours into this system.

## Shapes

Round where something is held or pressed, straight where something is measured. Pills (999px) for the Install button, nav links and the sun's label backing; full circles for the sun disc, the step sun and the step dots; 4px only on the focus outline. Lines are 1px hairlines (rail, ticks) with 3px rounded night bands on the rail and a 2px ink underline on the selected tab. The single 20px panel radius belongs to the editor host (see Components).

## Components

### Buttons
- **Shape:** fully rounded pill (999px), minimum height 44px.
- **Primary (Install):** solid ink fill with sky-coloured text, 0 18px padding, 600 15px; on hover the fill mixes 12% sky into the ink. Colours transition over 0.4s as the sky changes.
- **The sun (primary action):** a 44px amber disc with an ember play or stop glyph, a 6px 24% amber halo, and its label on a sky-coloured pill to its right (to its left after 15:00). Hover scales the disc to 1.06 over 0.3s. On phones only the disc rides the rail and the label moves into a full-width caption button under it.
- **Focus:** 2px ink outline, 2px offset, 4px radius, everywhere.

### Tabs
- **Style:** text only, 600 16px, secondary ink; selected tab is full ink with a 2px ink underline. No pills, no backgrounds.

### Navigation
- **Strip:** wordmark left; language link, GitHub and the Install pill right. Links are 500 15px in secondary ink, full ink on hover. On phones the GitHub link is dropped.

### The 24 h rail (signature component)
A full-width hairline (tertiary ink) with hour ticks (major every 6 hours in secondary ink), hour numbers every 3 hours in the clock face (only 06, 12, 18 on phones), thicker night bands from 00 to sunrise and sunset to 24, and labelled sunrise and sunset marks above. The sun rides it at the current or replayed time; labels within reach of the disc hide so nothing sits under it. In build mode the rail becomes three steps: hollow 9px dots, step labels at 600 14px (only the current one on phones), and a 28px amber sun that slides to the current step over 0.6s.

### Scoped exception: the editor inside Home Assistant
The editor's «Traer lo de un área» checklist (src/editor.ts: the heading, the per-kind fieldsets with their select-all link, the sticky add bar and the imported notice) lives inside Home Assistant's edit dialog and uses HA theme variables only (`--primary-color`, `--secondary-text-color`, `--divider-color`, `--card-background-color`). Its fallbacks are HA defaults, not part of this palette, and the sky rules above do not apply to it. Inside it the primary colour may be link text and checkbox accent.

On the demo page, build mode hosts that editor in a night-coloured panel (20px radius, sticky) that stands in for HA's dialog, and feeds HA's variables with night values: sun as primary, ember as text on primary, cream as primary text, plus fixed field and divider tones. That panel is the only container on the page and exists because the editor expects a dialog surface; it is not a pattern for page content.

## Do's and Don'ts

### Do:
- **Do** paint the whole page ground with the sky at the current hour and let every other tone derive from sky and ink.
- **Do** derive secondary ink as ink 74% into sky and tertiary ink as ink 40% into sky, and keep tertiary ink off text.
- **Do** keep exactly one loud object per viewport: the amber sun on the rail.
- **Do** separate sections with space on the 8px unit, not with rules or boxes.
- **Do** keep pressable things at 44px minimum height where the build already does (pills, the sun, the sun caption).
- **Do** set clock times in Martian Mono, and keep that face to the rail and the sun's readout.

### Don't:
- **Don't** use amber as text, border or section background on the page; it is a fill with ember text.
- **Don't** introduce greys; a tone that is not ink-into-sky does not belong on the page.
- **Don't** draw boxes, cards or page shadows around content; the only lines are the rail's hairlines, the tab underline and the step dots.
- **Don't** put the room on a dark slab with a glow.
- **Don't** apply the sky palette inside the HA editor checklist; it follows HA's theme variables.
