---
inclusion: fileMatch
fileMatchPattern: "src/**/*.{tsx,css,ts}"
---
# Ghost Lakes design direction

## What the judges asked for → what the UI must do
- Floor Mesters (UX, Kiro), "Scare me, then make it easy": an eerie first moment, then ONE obvious action. Neer guides; errors make you smile; you always know what to tap next.
- Sergio Rodriguez Inclan, "simple, focused, clean, intuitive": one primary action (search) per screen. Everything secondary is collapsed or in a drawer.
- Vivek Velso, "a real problem": the landing states the stakes in one line before anything else.
- Dustin Ellis, "presentation": every screen should look good in a demo video at 1080p and on a phone.
- Sameer Ali, "outlives the hackathon": "Trace your city" is visible, not buried.
- Geethanjali Jayakumar Uma, "show how Kiro got you there": the About drawer links to the specs and docs/kiro-log.md on GitHub.

## Mood
Playful, spooky-cute, alive: a friendly haunting, not a horror film. Think "Studio Ghibli spirit meets an old cartographer's desk". No skulls, blood, red alarms or jump scares. The map is the hero; the UI floats over it and reacts to everything you do.

## Motion and delight (build in tiers; finish each tier before starting the next)

### Tier 1: the demo moments (must have)
1. **Summoning intro (about 2 s):** fog drifts across the map (CSS/SVG noise layer), then the 11 lakes materialise one by one, each with an expanding ripple ring. A counter ticks up "11 lost lakes found", then the hook line and search slide in. Skippable on click or keypress.
2. **Sonar ping on search:** when a place is chosen, Neer swooshes off, the camera flies in, and a sonar ripple expands from the place. A dotted line then draws itself from the place to the nearest lake edge, with the distance label riding along it.
3. **Verdict reveal:** the card slides up with a slight overshoot, the verdict fades in word by word, and a water-ripple underline draws under it. For "on", the matching lake's halo surges brighter for a moment, then settles.
4. **Time scrubber:** dragging toward 1914 fades in the sepia old map with a paper-grain texture. The serif year readout rolls like an odometer (2026 → 1914). At the 1914 end, the lakes shimmer as if filling with water.
5. **Neer has a personality:** an idle float plus a blink every few seconds. Reactions per state: welcome = waves; no results = spins and shrugs; offline = turns translucent; not traced yet = peeks in from the panel edge; loading = bobs like a buoy.

### Tier 2: ambient life (if Tier 1 is done by noon)
6. **Will-o'-wisps:** a few dozen soft glowing particles drift over the lake halos (one canvas overlay; paused when the tab is hidden).
7. **Click ripples:** tapping the map leaves a water ripple at the touch point.
8. **Halo breathing:** a slow opacity pulse (about 4 s); the nearest lake breathes slightly faster.
9. **Chips:** "Try a haunted spot" chips wobble on hover and splash on press.

### Tier 3: easter eggs (only if there's time)
10. Typing "neer" in the search makes Neer do a loop.
11. A 404 page: "This page is lost, like so many of the city's lakes." with Neer and a "Back to the map" button.

### Motion rules
- Transforms and opacity only; aim for 60 fps on a mid-range phone. Use the `motion` package for UI (card, drawer, Neer, intro), CSS for small things, MapLibre paint transitions and `requestAnimationFrame` for the map, and one canvas for particles. No Lottie, no video files.
- Any animation can be interrupted: a new search cancels the old ping; the intro is skippable.
- `prefers-reduced-motion` turns ALL of it off: instant states, static halos, no particles, no intro. Everything still works and reads the same.
- Fun never touches the meaning: verdict wording stays plain; no rising water over buildings; no animation implies danger or a prediction.

## Layout
- Desktop: full-bleed map. A floating left column (max 380 px) with the brand, the search (largest control) and the result card. Nothing else is open by default.
- The time slider is NOT in the panel. It is a floating "time scrubber" at the bottom centre of the map, with tick labels "Today" and "1914" and a large serif year readout that updates as you drag. It is the hero interaction of the demo.
- "How we know", "Sources" and "Trace your city" move into an About drawer, opened from a small header link ("How we know"). The result card links into it.
- Phone (< 600 px): a bottom sheet with a drag handle. Collapsed, it shows only the verdict line (or the search field before any search). The time scrubber sits just above the sheet. Preset chips scroll horizontally in one row.

## First visit
- Intro, about 1.5 s: mist or vignette clears, then the lake halos fade in one by one. Skipped entirely under prefers-reduced-motion.
- Hook line over the map: "Bengaluru once had hundreds of lakes. Is your street standing on one?" with the search field focused below it, then Neer's welcome line and the preset chips ("Try a haunted spot").

## Visual system
- Colour: near-black / ink-blue base. Spectral cyan-teal for ghost lakes and the primary accent. Warm sepia only for the old map and its caption. Never red. Verdict accents: on = bright cyan glow; near = softer cyan; not near = muted grey-blue; not traced = dashed outline. All text and controls meet WCAG AA.
- Type: one clean sans for UI (self-hosted via @fontsource, no external font CDN). One serif accent (also @fontsource) only for years, lake names and map captions, like old map lettering. Clear sizes: verdict 28–32 px, body 15–16 px, labels 13 px. Never a fallback serif by accident.
- Spacing: an 8 px grid; generous padding; one radius (12 px) for panels and one for chips (pill).
- Map: halos breathe slowly (opacity pulse, about 4 s), unless reduced motion is set. The selected place is a glowing ring, not a default pin. When a nearest lake is on/near, show its name on the map in the serif.
- Old map: slightly sepia (raster-saturation / raster-contrast), with a soft vignette; the opacity follows the scrubber.
- Motion: ease-out, 200–400 ms; the card slides in; fly-to with easing. All of it off under reduced motion.

## Result card
- The verdict is the largest text. Below it, a one-line plain explanation. Then the lake name in the serif ("Dharmambudhi Tank, 1914"). Then compact fact rows: distance or margin-of-error line, confidence, "Today: no longer a lake on today's map". Then a small "How we know" link.
- Plain and serious. Neer never appears on the card.

## Neer
- An original water-drop ghost; slightly larger, soft cyan glow, gentle float (off under reduced motion), copy in a speech-bubble style. Only in the welcome and system states.

## Rules that never change
- All copy comes from src/content/states.ts, src/lib/verdict.ts and format.ts. No copy in JSX. Banned phrases stay banned.
- Don't change logic in src/lib, scripts/ or the data. This is presentation only; all existing tests must still pass.
- Keyboard: every control is reachable with a visible focus ring; the scrubber works with the arrow keys and Home/End and has aria-valuetext.
- Works at 360 px wide and at 1440 px.
