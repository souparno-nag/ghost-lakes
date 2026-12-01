---
inclusion: always
---

# Ghost Lakes — Product

## What it is

Ghost Lakes reveals the lakes Indian cities have buried. Type an address → see whether it sits on a former lake bed, traced from 1950s army maps and cross-checked against flood records, overlaid on today's streets. When heavy rain is forecast, the ghost lakes "rise", showing where water may return.

## Problem

Many Indian cities have built over their lakes. Those former lake beds are where water collects in heavy rain. Homebuyers, renters and residents have no simple way to know whether a place sits on one.

**Primary users:**
1. Homebuyers and renters checking a locality before committing.
2. Residents who want to understand why their street floods.
3. Journalists, civic groups and students telling the story of lost lakes.

**Value:** a 10-second, evidence-backed answer ("this spot is about 60 m from the bed of a lake visible on a 1955 map"), with sources shown, plus a reason to care right now (the rain forecast).

## Non-goals (do NOT build)

- A flood prediction or hydrological model.
- Legal claims about any property, building or owner.
- User accounts, a backend server, a database, or anything that needs API keys.
- Native mobile apps.

## Core user flows (MVP)

1. **Land on the map.** Mist clears and ghost lakes fade in (skipped with reduced motion). One obvious action: the search box. First visit: Neer the lake ghost offers a 3-step tour with a single "Got it" button.
2. **Search an address** (or tap a preset neighbourhood). Map flies there; result card shows verdict, distance, source map + year, nearby flood points, "How we know".
3. **Slide back in time.** A slider fades the georeferenced 1950s map over today's streets.
4. **Rain haunting.** Next 3 days of forecast rain; heavy rain makes ghost lakes glow and rise. Plain note, link to official forecast.
5. **Proof panel.** Headline stat (flood points vs. lost lakes), method and sources.
6. **Sources / About page.** Every dataset, its license, its limits, how lakes were traced.
7. **Friendly system states.** Every loading, error, empty and offline state uses Neer's voice and offers a clear next action.

**Nice-to-have (only after MVP is deployed):** satellite water-loss layer, building timeline, second city, shareable URL hash.
