---
inclusion: fileMatch
fileMatchPattern: ["src/**/*.tsx", "src/**/*.css"]
---

# Design language

## Mood

Calm, eerie, trustworthy. "A séance with the city's past" — not a horror movie. No skulls, blood or jump scares.

## Visual style

- **Map:** near-black / ink-blue basemap, muted streets, low-contrast labels.
- **Ghost lakes:** spectral cyan/teal glow with blurred, feathered edges. This is also the honest representation of spatial uncertainty. Two halo bands: inner (on the bed), outer (~100 m, "near").
- **Old map overlay:** sepia, adjustable opacity via the time slider. Label: "1955 · US Army Map Service".
- **Rain state:** gentle ripple and rising glow. Respects `prefers-reduced-motion`.
- **Type:** one clean sans-serif for UI; an optional serif/typewriter accent for map captions and dates.

## Copy voice

Plain, short, kind. Explain jargon in a few words. Always "about" + rounded numbers. Never "will flood", "unsafe", "illegal" or "encroached".

## Layout rules

- **"Scare me, then make it easy":** every screen has one obvious next action. The eerie mood sets the scene; it never hides the controls.
- **Result card:** verdict (large) → one-line explanation → distance → source map + year → flood points nearby → "How we know".
- Responsive: works on a 360 px wide phone and a laptop.
- Keyboard-reachable controls, visible focus rings, WCAG AA contrast on dark theme.
- Text alternative for every map-only signal (the result card must state everything the map shows).

## Neer, the lake ghost

Neer is a small, original water-drop ghost ("neer" = water in several Indian languages). **Design our own — do not reuse Kiro's ghost logo or any existing character.** Neer appears only in onboarding and system states, never on top of a verdict.

| State | Copy (draft) | Next action |
|---|---|---|
| First visit | "I'm Neer. I remember where the water used to be. Tell me a place." | Search box focused; "Show me around" (3-step tour) |
| Loading old maps | "Summoning the 1955 map…" | — |
| Address not found | "Even ghosts get lost. I couldn't find that one." | Try a landmark; preset neighbourhood chips |
| Outside traced area | "I haven't wandered this far yet. These maps only cover [areas]." | "Help trace this area" → Trace your city guide |
| Rain forecast unavailable | "The weather spirits aren't answering right now." | Link to the official forecast |
| Offline | "You're offline. The ghosts will wait." | Retry |
| 404 | "This page is lost, like so many of the city's lakes." | Back to the map |

All state copy lives in `src/content/states.ts` — not in component JSX — so it can be tested.
