# Changelog

All notable changes to AccessMap. Dates are 2026.

## [2.0.0-dev] — unreleased (branch `feature/accessmap-v2`)

### Added
- `accessmap` Python package: three-state configurable criteria, PMR and Housing loaders
  that reproduce the v1 notebook cleaning exactly, shared address normalisation, trigram
  TF-IDF and BM25 indexes, reciprocal rank fusion, portable Random Forest export, evaluation
  helpers.
- `pipeline/`: checksum-verified download of the Amsterdam GeoPackage, deterministic web
  artifact builder, experiment suite (P1–P3, H1–H2, R1–R2), real-data preview renderer.
- `reports/metrics/`: generated experiment results (`experiments.json`, `EXPERIMENTS.md`).
- `web/`: Next.js 16 static app with the Amsterdam explorer, segment checker, US address
  search, Research and About pages; design system built on Atkinson Hyperlegible and a
  colour-blind-safe status palette.
- Tests: pytest (criteria semantics, real-data facts, forest parity, retrieval), Vitest
  cross-language parity and unit tests, Playwright end-to-end tests with axe accessibility
  scans on desktop and mobile.
- `pipeline/bootstrap_ci.py`: 95% bootstrap intervals for headline ROC-AUC comparisons
  (fold-wise, group-resampled for geographic holdouts), shown on the Research page.
- Explorer "Change vs v1 rule" view and sidewalk-area context in segment details.
- CI (GitHub Actions), Vercel configuration (not deployed), project documentation,
  README screenshots.

### Changed
- Accessibility is reported as **meets / fails / insufficient data** instead of a binary
  label. 1,921 crossings without curb data are no longer counted as accessible by default.
- Address search accepts free text with typos and explains each match, including when an
  address is not in the dataset (v1 only allowed picking an address from a list).
- The original README moved to `docs/v1-README.md`; a new README describes v2.

### Findings (see Research)
- Reproduced v1 results exactly (Housing 66.8% / 85.0% vs 85.3% baseline; PMR rule
  reconstruction, 99.97% rather than the rounded "100%").
- Geographic leakage confirmed: location-only AUC 0.675 → 0.502 under state holdout.
- No proxy for width/curb: AUC 0.50 on measured sidewalks.
- ModernBERT offers no accuracy gain for address lookup over lexical methods.

### Preserved
- v1 notebooks, reports, poster, model artifacts and the Streamlit `app.py` are unchanged.

## [1.0.0] — Summer 2026 (AI4ALL Ignite Group 13A)
- Notebooks 01–03, Random Forest models, ModernBERT + FAISS address search, Streamlit app,
  reports v1–v3, final presentation and poster.
