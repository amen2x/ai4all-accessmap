# Progress

_Last updated: 2026-11-29 · branch `feature/accessmap-v2`_

## Current state (works end to end)

| Area | State |
|---|---|
| Python pipeline | `fetch_data` → `build_web_data` → `run_experiments` all run from raw data. Clean counts match v1 (72,274 rows / 58,394 accessible). |
| Web app | 7 static routes: `/`, `/amsterdam`, `/check`, `/addresses`, `/research`, `/about`, 404. `next build` succeeds; all routes prerendered. |
| Tests | pytest 32 (+ doctests) · Vitest 47 · Playwright 14 (7 scenarios × desktop/mobile, axe-clean). |
| CI | `.github/workflows/ci.yml` (Python lint/tests, web lint/typecheck/test/build, e2e). First run happens on push. |
| Deployment | Prepared for Vercel (root `web/`, static, no env vars). **Not deployed.** |

## Milestones and commits

| Milestone | Commit(s) |
|---|---|
| Python package, criteria, retrieval, pipeline | `9e4e3fd` |
| Experiment suite + results | `5579807` |
| Web app (explorer, checker, search, research, about) | `9cb669c` |
| Docs, e2e tests, CI, accessibility fixes | see `git log` after `9cb669c` |

## Important technical decisions
- **Static-first.** No inference server. The criteria, search and legacy forest run in the
  browser, each tested against Python outputs. Rationale and when to revisit: ARCHITECTURE.md.
- **Three-state criteria** with source-traceable presets. Widths are category lower bounds,
  so threshold options snap to category edges (plus the v1 0.9 m).
- **Hybrid lexical search** (trigram + BM25, RRF) with house-number-aware match classes,
  chosen from experiment R1/R1b.
- **Derived Amsterdam data is committed** (CC BY-NC-SA 4.0, attribution in
  `web/public/data/LICENSE.md`); raw data is not.

## Verified findings (from `reports/metrics/EXPERIMENTS.md`)
- P1: RF 99.97% = depth-2 tree 99.97% (rule reconstruction); the 4 errors all have missing width.
- P2/P3: context features reach AUC ~0.75 only via dataset-assembly structure; measured
  sidewalks AUC 0.50 under all splits.
- H1 reproduced exactly; H2 location-kNN AUC 0.675 → 0.502 under state holdout.
- R1: lexical methods saturate; ModernBERT 10–30× slower with no gain. R1b: house-number
  check → 0% false accepts on synthetic out-of-corpus queries (vs ~49%).

## Known issues
- Vitest must run from an upper-case drive path on Windows (see DEVELOPMENT.md).
- `next build` warns that `next/font` has no fallback metrics for Atkinson; fallback
  adjustment is disabled explicitly (minor layout shift while the font loads).
- The OpenFreeMap basemap style logs third-party filter warnings in the console (harmless).
- Address index is built on the main thread (~6.4k docs). Fast on desktop; not yet profiled
  on low-end phones.
- The repository has no source-code licence file; that decision belongs to the team and the owner.
- The explorer is not axe-scanned on mobile in e2e (map overlay layout); it is scanned on desktop.

## Next steps (highest value first)
1. Watch the first CI run on GitHub; fix anything Linux-specific.
2. Lighthouse audit (performance and accessibility) of `/amsterdam` and `/addresses`; move
   index building to a Web Worker if needed.
3. Explorer depth: per-sidewalk aggregation by `sidewalk_id`; criteria diff view.
4. Research depth: bootstrap confidence intervals and calibration plots.
5. With owner approval: Vercel preview deployment of `web/`.
