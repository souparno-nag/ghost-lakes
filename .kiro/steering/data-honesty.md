---
inclusion: always
---

# Honesty and safety rules (always apply)

These rules override style preferences. Kiro must follow them in code, UI copy, tests and docs.

1. **Never say** a place "will flood", "is unsafe", "is illegal" or "is encroached". Say "near a former lake bed", "within X m of a lake shown on a [year] map", "areas like this often collect water in heavy rain".
2. **Always show uncertainty.** Old maps are misaligned by tens of metres. Lake edges are drawn as soft halos, never hard lines. Distances are rounded (to 10 m) and prefixed with "about".
3. **Every data layer is credited** in `docs/ATTRIBUTION.md` and in the app's Sources panel, with license and link. No layer ships without an attribution entry.
4. **The rain feature is an awareness note, not a warning.** Always link to the official weather source and say so.
5. **Headline numbers are computed from data in the repo**, never typed in by hand, and state their method (e.g., "X% of BBMP flood-prone points lie within 100 m of a traced former lake").
6. **No personal data.** Address searches are not stored or logged.
7. **Humour only in system states.** Onboarding, loading, errors, empty states, offline and the 404 page may be playful. Verdicts about a place, distances, rain notes and the proof panel are always plain and serious.
