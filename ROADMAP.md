# Roadmap

Prioritised from the v2 audit (Nov 2026). ✅ done · 🔄 in progress · ⏳ planned · 💤 deferred

## Milestone 1 — Foundation and honest re-evaluation ✅
- ✅ Python package + checksum-verified pipeline reproducing v1 cleaning exactly
- ✅ Three-state, configurable criteria replacing the binary label
- ✅ Experiment suite: rule reconstruction, context-only prediction under spatial and
  cross-district holdouts, Housing replication, geographic leakage, retrieval benchmark,
  out-of-corpus detection, neighbour semantics
- ✅ Portable JSON export of the legacy forest with parity tests

## Milestone 2 — Product ✅
- ✅ Static Next.js app with design system (Atkinson Hyperlegible, CVD-safe status palette)
- ✅ Amsterdam explorer (live criteria on 72k segments, table view, share, export)
- ✅ Segment checker (criteria, real-data profile counts, legacy model comparison)
- ✅ US address search (hybrid lexical, match classification, coverage)
- ✅ Research and About pages generated from pipeline outputs

## Milestone 3 — Quality and delivery 🔄 (only deployment-dependent items remain)
- ✅ Playwright end-to-end smoke tests + axe accessibility scans (desktop + mobile)
- ✅ GitHub Actions CI (Python lint/tests; web lint/typecheck/test/build; e2e), green on first run
- ⏳ Lighthouse pass (performance, accessibility) and fixes
- ⏳ Vercel preview deployment (needs owner approval)

## Milestone 4 — Depth (candidates, in priority order)
- ✅ Explorer: sidewalk-area context (group segments by `sidewalk_id`) in the detail panel
- ✅ Explorer: change-vs-v1 view (segments whose status changes)
- ⏳ Explorer: generalise to comparing any two criteria sets
- ⏳ Data-quality layer for crossings by source (curb data vs OSM vs Project Sidewalk)
- ✅ Research: fold-wise bootstrap 95% CIs for the headline AUC comparisons
- ⏳ Research: calibration plots for the context models
- ⏳ Move address-index construction to a Web Worker if low-end devices show jank
- 💤 Optional FastAPI service for free-text semantic search. Deferred: R1 shows no accuracy
  gain for lookup, and it would need paid or container hosting.
- 💤 New datasets (e.g. Project Sidewalk city exports, OpenSidewalks). Must be evaluated for
  licence and schema compatibility, and kept as separate pipelines, never merged silently.

## Explicit non-goals
- Accessible routing or "safe route" recommendations: the network is incomplete and
  unvalidated.
- Predicting US sidewalk condition: no signal survives geographic holdout.
