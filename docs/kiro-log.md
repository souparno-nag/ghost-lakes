# Kiro Log

One row per completed task. Date is IST. The "Surprise" field captures anything Kiro did that was unexpected — good or bad — as requested by judge Geethanjali Jayakumar Uma.

| Date (IST) | What Kiro did | Kiro feature | Surprise |
|---|---|---|---|
| Tue 1 Dec 2026 | Read PROJECT_BRIEF.md; wrote all seven steering files (product, tech, structure, data-honesty, geo-conventions, design, project-brief); created four hook JSON files (lint-on-save, rebuild-data, test-scripts, kiro-log); created this log | Steering (always, fileMatch, manual), Hooks (command, agent) | Steering front matter doesn't support multiple `inclusion` blocks in one file — design.md and geo-conventions.md needed separate `---` blocks stacked, which may not parse as expected; worth verifying in the IDE |
| Tue 1 Dec 2026 | Created git-workflow.md steering file with commit discipline, Conventional Commits format, staging and push rules | Steering (always) | — |
| Thu 3 Dec 2026 | Wrote data-pipeline spec requirements (config, overlays, lake cleaning, geometry, world-file corners, alignment RMS, distances, stats, deterministic atomic outputs, attribution, optional KML) | Specs (requirements-first) | — |
