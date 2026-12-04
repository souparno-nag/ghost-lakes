# Ghost Lakes UI design direction

## Scope

This redesign changes presentation and presentation state only. It does not change `src/lib/`, `scripts/`, city configuration, generated data, verdict rules, distance calculations, search behaviour, or map-data loading. Existing user-facing claims remain sourced from `src/content/states.ts`, `src/lib/verdict.ts`, and the existing formatter/model files rather than being written directly in JSX.

The visual target is playful and spooky-cute: a friendly haunting on an old cartographer's desk, with an ink-dark map, lively spectral lake marks, warm paper details, and one obvious action. Neer, ripples, glows, and tactile motion give the interface personality without turning serious place results into jokes. The map stays dominant. Supporting evidence remains available without competing with search.

## Layout

### Desktop, 600 px and wider

- The map fills the viewport and remains the visual background.
- A floating left rail sits 24 px from the top and left. It is 380 px wide at normal laptop sizes and never exceeds the viewport. The rail contains, in order:
  1. compact brand/header;
  2. the hook line and large address search;
  3. the current Neer state or result card;
  4. one horizontally wrapping row of preset chips when relevant.
- The rail is not a single tall opaque slab. Header/search and the state/result read as one compact ink-glass panel with a 12 px radius, restrained border, and deep shadow. Secondary evidence is removed from this rail.
- A small **How we know** control in the header opens an About drawer from the right. The drawer contains the proof, complete source credits, data limits, **Trace your city**, and repository links to the specs and Kiro log. It is closed by default.
- The time control floats independently at the bottom centre of the map. It uses a wide, low cartographic plate, a large serif year, and endpoint labels for Today and the earliest available map year. It remains visually separate from the left rail.
- Map attribution and the old-map source caption remain unobscured. The caption uses the warm paper accent only while the historical overlay is visible.
- At 1440 px the composition leaves a broad uninterrupted map field between the left rail, time scrubber, and right drawer. At 1080p all primary controls stay inside safe margins for a demo recording.

### Phone, below 600 px

- The map still fills the viewport.
- A compact top bar carries the Ghost Lakes wordmark and the **How we know** button.
- The primary content becomes a bottom sheet with a visible drag handle and two stable states:
  - before a selection, collapsed shows the search field and submit control;
  - after a selection, collapsed shows the verdict line;
  - expanded reveals the explanation, lake details, system-state actions, and preset chips.
- The expanded sheet is height-bounded and internally scrollable. It never pushes the map wider than a 360 px viewport.
- Preset chips stay on one horizontally scrolling row with edge fade cues. They do not wrap into a tall block.
- The time scrubber sits above the current sheet height and remains reachable when the sheet is collapsed. Its year remains legible, while its supporting label is shortened visually without changing its accessible name.
- The old-map caption stays at the top, below attribution and the compact header.
- The About drawer becomes a full-height modal sheet. It traps focus while open, closes with Escape and its close button, and restores focus to the opener.

## Colour tokens

All colours will continue to live in `src/styles/theme.ts`; stylesheets will consume CSS custom properties only. Opaque foreground/background pairs will be listed in `CONTRAST_PAIRS` and tested. Cyan is informational and atmospheric, never an alarm colour. Sepia is reserved for historical-map material.

| Token | Value | Use |
|---|---:|---|
| `ink` / `bg` | `#061018` | viewport fallback, deepest map-adjacent surface |
| `panel` | `#0B1821` | main floating panels and drawer |
| `panelRaised` | `#10232D` | raised controls, sheet handle surround, hover surface |
| `field` | `#0C1D27` | search field and recessed scrubber track |
| `disabled` | `#20313A` | disabled controls |
| `divider` | `#264653` | quiet rules and panel boundaries |
| `controlBorder` | `#6F98A3` | form-control boundaries; 5.74:1 against `panel` |
| `text` | `#D8E8E8` | body text; 14.25:1 against `panel` |
| `textMuted` | `#9CB4B8` | labels and secondary facts; 8.26:1 against `panel` |
| `textStrong` | `#F2FAF7` | headings and verdicts; 16.96:1 against `panel` |
| `spectral` / `accent` | `#63E6D6` | primary action, links, ghost lakes; 11.84:1 against `panel` |
| `spectralBright` / `focus` | `#A4FFF1` | focus rings and selected-place glow; 16.58:1 against `ink` |
| `onAccent` | `#06201D` | text on spectral controls; 11.22:1 against `accent` |
| `sepia` | `#D8B77A` | historical year, map caption, paper details; 9.41:1 against `panel` |
| `verdictMuted` | `#8DA4AF` | “not near” accent; 6.91:1 against `panel` |
| `mapVignette` | `#02080D` | decorative edge vignette only |

Verdict presentation uses the same text models and varies only decoration:

- on a former lake bed: `spectralBright` underline and strongest soft halo;
- near a former lake bed: `spectral` underline and quieter halo;
- not near a traced former lake: `verdictMuted`, with no warning treatment;
- not traced yet: neutral dashed frame and no implied boundary precision.

Lake edges remain soft halos. No UI treatment introduces a hard legal-looking boundary.

## Type

Both families are self-hosted through npm, with no external font request.

- **Manrope** via `@fontsource/manrope`: UI, body, labels, controls, buttons, and map controls. Import weights 400, 500, 600, and 700 only. Its open shapes stay clear at 13–16 px and keep the interface contemporary rather than theatrical.
- **Cormorant Garamond** via `@fontsource/cormorant-garamond`: the “Lakes” half of the wordmark, years, lake names, and historical-map captions. Import weights 500 and 600 only. It is never used for body text or controls.

CSS families:

```css
--font-ui: 'Manrope', system-ui, sans-serif;
--font-map: 'Cormorant Garamond', Georgia, serif;
```

Type scale:

- verdict: 30–32 px desktop, 28 px phone, 700 UI weight;
- current year: 34 px desktop, 30 px phone, 600 map-serif weight;
- product name: 22 px, with only the accent word or detail in the map serif;
- body: 15–16 px;
- control text: 15 px, 600;
- labels and fact terms: 13 px, 600, with modest tracking rather than all-caps paragraphs.

## Component plan

### Header

Change the current `app__header` into a compact brand row. The wordmark gives the playful haunting a clear face: “Ghost” uses bold Manrope, while “Lakes” uses Cormorant Garamond with a soft spectral-cyan glow. It will hold a short location/context line where needed and the **How we know** drawer trigger. On desktop it belongs to the left rail. On phone it becomes the fixed top bar. It will not add a second prominent call to action.

### Search

Restyle `SearchBox` as the largest and clearest control. The input and submit button form one 52–56 px high search unit, with a visible label, search icon, loading treatment, and unchanged submit-only network behaviour. On submit, Neer swooshes out of the panel before the result card appears; a new submission cancels an earlier swoosh. Reduced motion skips the swoosh and renders the next final state immediately. Focus, disabled, pending, and offline states remain explicit. Preset chips become the quiet secondary route and scroll horizontally on phone.

### Result card

Restructure `ResultCard` visually without changing its model. The verdict leads at 28–32 px, followed by the plain explanation. The lake name and source year use the map serif. Facts become compact rows separated by quiet rules. A small **How we know** control opens the About drawer. Neer never appears in this card. On entry, the card slides up with a slight overshoot, the verdict fades in word by word, and a water-ripple underline draws beneath it. When the verdict is “on,” the matching map halo surges brighter for about 600 ms and settles. Reduced motion renders the complete card, underline, words, and settled halo immediately.

### Time scrubber

Change `TimeSlider` into a standalone `TimeScrubber` presentation while retaining the native range input and the existing `steps`, `position`, and `onPositionChange` contract. The old-map opacity follows the thumb continuously from 0 at Today to 0.85 at the historical endpoint. The serif year rolls like an odometer between the endpoint years as the thumb moves; Today and the earliest available year remain endpoint ticks. The cartographic plate carries a subtle paper-grain texture, and the old map receives a warm sepia tint without obscuring streets or lake halos. Reaching the historical endpoint makes the lake halos shimmer once. Arrow keys and Home/End remain native, and `aria-valuetext` continues to use the computed accessible label. Reduced motion updates the final year, opacity, tint, and settled halos immediately with no roll or shimmer.

### Sonar ping and distance line

Create a map presentation effect for each completed selection. A spectral ripple expands from the selected place, then a dotted line draws from that point to the edge of the already selected nearest lake. The line label rides with the draw and uses the existing card detail: the rounded “about N m” text when distance is the useful statement, or the existing margin-of-error text when alignment uncertainty is larger. The existing `PlaceEvaluation.nearest` result chooses the lake and distance; the presentation layer must not introduce another nearest-lake calculation or change verdict geometry. A new selection cancels and removes the previous ping and line. Reduced motion renders the final ring, complete dotted line, and label immediately.

### About drawer

Create an `AboutDrawer` shell and move `ProofPanel` and `SourcesPanel` into it. The drawer also presents the existing trace guide and repository links for specs and `docs/kiro-log.md`. It is closed by default and uses a real dialog pattern: labelled heading, close button, Escape handling, focus containment, scroll lock, and opener-focus restoration. Source credits remain complete and linked; no data layer is hidden or dropped.

### Bottom sheet

Create a `BottomSheet` presentation wrapper for phone layouts. It owns only collapsed/expanded UI state and measurements used for map padding and scrubber placement. A button-backed handle gives keyboard users the same expand/collapse action as pointer users. The collapsed summary is derived from the current panel state, never duplicated as new verdict logic. Desktop renders the same content in the left rail without sheet behaviour.

### Neer bubble

Refine `NeerMark` into a larger original water-drop ghost with a soft outline, blink, idle float, and state-specific CSS classes. `NeerStatePanel` becomes a speech bubble beside or above Neer. Reactions remain limited to welcome and system states: wave for welcome, buoy bob for loading, spin-and-shrug for no results, reduced opacity for offline, and edge peek for not traced yet. On search submit, Neer swooshes toward the map and leaves the panel before the serious result card arrives. The existing state copy and next actions remain unchanged. Every reaction and the swoosh become static final states under reduced motion.

### Intro

Create a `SummoningIntro` overlay for the first visit. It uses the loaded lake count and city name from existing data, never a typed headline number. A mist texture clears, lake marks appear in sequence, and the computed count settles before the hook/search composition appears. Any click, keypress, or skip control dismisses it. It is omitted entirely when `prefers-reduced-motion: reduce` matches. The intro does not delay data-error or offline actions, and it does not imply a flood forecast.

The intro is a presentation layer above the live map. It will not duplicate map geometry, alter datasets, or put water over buildings. If reliable lake-by-lake sequencing would require map/data logic changes, the implementation will use a non-geographic atmospheric reveal instead.

## Motion rules

- Add `motion` for interruptible UI transitions in the card, drawer, bottom sheet, Neer, and intro. Keep tiny hover/focus effects in CSS.
- Animate only transform and opacity in DOM UI. Use existing MapLibre transitions for map paint.
- Standard transitions run 200–400 ms with ease-out. The first-visit intro may run up to about 2 seconds but is always skippable.
- A new selection cancels any in-progress presentation sequence.
- The global reduced-motion rule remains the final override. Component code also skips delayed sequences and renders final states immediately.
- Tier 1 comes first. Will-o'-wisps, click ripples, chip wobble, and easter eggs are excluded until every Tier 1 interaction and accessibility check passes.

## Build order

1. **Foundation:** add the two `@fontsource` packages and `motion`; update theme tokens, contrast pairs, font imports, spacing, focus treatment, and the full-viewport shell. Verify colour contrast and reduced-motion defaults before component work.
2. **Desktop rail, header, wordmark, and search:** establish the 380 px left rail; build the characterful split-font wordmark; restyle the existing search contract and desktop presets; preserve map/control stacking and submit-only geocoding.
3. **About drawer:** build the accessible drawer and move proof, sources, Trace your city, specs, and Kiro-log links into it. Secondary evidence leaves the primary rail and the drawer stays closed by default.
4. **Result card and verdict reveal:** implement the serious evidence hierarchy, word-by-word verdict reveal, ripple underline, overshooting card entry, About link, and the 600 ms “on” halo surge. Keep all existing models and plain copy sources.
5. **Time scrubber:** move it out of the rail; preserve native range semantics; add continuous 0–0.85 overlay opacity, interpolated odometer year, endpoint ticks, paper grain, old-map sepia, and the one-time historical-end shimmer.
6. **Sonar ping and distance line:** add the cancellable selected-place ripple, animated dotted line to the existing nearest-lake result, and the existing distance or margin-of-error label. Do not create a second nearest-lake or verdict calculation.
7. **Summoning intro:** add the computed-count first-visit sequence, mist and sequential reveal, skip paths, interruption, and complete reduced-motion bypass.
8. **Neer bubble and reactions:** add the improved Neer mark, speech bubble, welcome/loading/error/offline/not-traced reactions, and search-submit swoosh. After this step, stop for browser review before building the phone sheet.
9. **Phone bottom sheet:** after approval, add collapsed/expanded states, keyboard-operable handle, horizontal presets, dynamic map padding, and scrubber positioning. Verify at 360 px before adding more motion.
10. **Map polish and validation:** tune selected-place ring, soft lake halos, vignette, captions, and map-label typography without changing geometry or data behaviour; then run lint, the complete Vitest suite, production build, contrast checks, static accessibility tests, and visual checks at 360 px, 600 px, 1080p, and 1440 px.

Each build step receives its own commit and Kiro-log row. Every animated component receives a reduced-motion example test that checks its complete final state appears immediately. Tests may change only where old structure, class names, or markup are asserted; tests of copy, verdicts, data, search behaviour, and accessibility outcomes remain unchanged.

## Acceptance checks for implementation

- Search is the only visually primary action in the initial usable state.
- The map remains visible and useful with every panel closed or collapsed.
- Desktop has a left rail and independent bottom-centre scrubber; phone has a bottom sheet with the scrubber above it.
- About is closed by default and contains proof, every source credit, Trace your city, specs, and the Kiro log.
- Every control is keyboard reachable with a visible focus state. Drawer and sheet interactions have equivalent keyboard controls.
- The interface fits at 360 px and remains composed at 1440 px.
- Reduced motion shows final states immediately and runs no intro, particle, float, blink, shimmer, or slide animation.
- Every distance remains rounded and prefixed by “about”; map alignment uncertainty remains visible; no presentation implies certainty, danger, legality, or a forecast.
- No address is stored or logged.
- `npm run lint`, `npx vitest run`, and `npm run build` pass before the redesign is considered complete.
