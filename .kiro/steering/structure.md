---
inclusion: always
---

# Ghost Lakes — Repository Structure

```
ghost-lakes/
├─ .kiro/
│  ├─ steering/        product.md, tech.md, structure.md, data-honesty.md,
│  │                   geo-conventions.md, design.md, project-brief.md (refs PROJECT_BRIEF.md)
│  ├─ specs/           data-pipeline/, ghost-map/, rain-haunting/
│  └─ hooks/           lint-on-save.json, rebuild-data.json, test-scripts.json, kiro-log.json
├─ data/
│  ├─ raw/<city>/      KML downloads, original scans (small files only)
│  └─ traced/<city>/   GeoJSON exported from QGIS
├─ public/data/<city>/ processed files + old map image(s) the app loads
├─ scripts/            build-data.ts, lib/*.ts (pure functions, tested)
├─ src/
│  ├─ cities/          <city>.json, _template.json, types.ts
│  ├─ map/             MapView.tsx, layers.ts, style.ts
│  ├─ features/        search/, result-card/, time-slider/, rain/, proof/, sources/, guide/
│  ├─ content/         states.ts (Neer and all system-state copy, tested)
│  ├─ lib/             verdict.ts, geo.ts, rain.ts (pure, tested)
│  └─ App.tsx, main.tsx, styles/
├─ tests/              *.test.ts (unit + property-based)
├─ docs/               ATTRIBUTION.md, kiro-log.md, writeup.md, TRACE_YOUR_CITY.md,
│                      PROJECT_BRIEF.md
├─ LICENSE (MIT), README.md
```

**Key rules:**
- Never hard-code a city in components. Everything city-specific lives in `src/cities/<city>.json` and `public/data/<city>/`.
- Business logic lives in `src/lib/` and `scripts/lib/` as pure functions — not in React components.
- All system-state copy lives in `src/content/states.ts` — not scattered across components.
