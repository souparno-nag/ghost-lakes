# Kiro Log

One row per completed task. Date is IST. The "Surprise" field captures anything Kiro did that was unexpected — good or bad — as requested by judge Geethanjali Jayakumar Uma.

| Date (IST) | What Kiro did | Kiro feature | Surprise |
|---|---|---|---|
| Tue 1 Dec 2026 | Read PROJECT_BRIEF.md; wrote all seven steering files (product, tech, structure, data-honesty, geo-conventions, design, project-brief); created four hook JSON files (lint-on-save, rebuild-data, test-scripts, kiro-log); created this log | Steering (always, fileMatch, manual), Hooks (command, agent) | Steering front matter doesn't support multiple `inclusion` blocks in one file — design.md and geo-conventions.md needed separate `---` blocks stacked, which may not parse as expected; worth verifying in the IDE |
| Tue 1 Dec 2026 | Created git-workflow.md steering file with commit discipline, Conventional Commits format, staging and push rules | Steering (always) | — |
| Thu 3 Dec 2026 | Wrote data-pipeline spec requirements (config, overlays, lake cleaning, geometry, world-file corners, alignment RMS, distances, stats, deterministic atomic outputs, attribution, optional KML) | Specs (requirements-first) | — |
| Thu 3 Dec 2026 | Wrote data-pipeline spec design (module layout, world-file and RMS maths, turf distance rules, deterministic atomic writes with stale-folder recovery, fixtures-only tests, 9 correctness properties); amended requirement 1.8 for staging folders | Specs (design, correctness properties) | Checked installed @turf/turf 7.4.0 and ran pointToPolygonDistance to confirm it is negative inside and positive in holes before relying on it |
| Thu 3 Dec 2026 | Wrote data-pipeline spec tasks (13 top-level tasks ordered for an early end-to-end `data:build`, required property tests 1–4, fixtures-only tests, real-build checkpoint, optional KML work last, dependency waves) | Specs (tasks, dependency graph) | Needed a small pure JPEG-header reader so corners use the original image size before sharp is added |
| Thu 3 Dec 2026 | Revised data-pipeline tasks and design: dropped the hand-written JPEG-header reader, added `sharp` in task 1.5, read the original image size with `sharp(path).metadata()` in `scripts/city-pipeline.ts` (task 2.7), and limited task 10 to the web-image resize | Specs (tasks, design) | — |
