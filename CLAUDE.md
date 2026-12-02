# CLAUDE.md — persistent instructions for AccessMap

## Product direction (read first)
AccessMap is a **map-first accessibility-infrastructure product**, not a presentation of the
original AI4ALL research. It answers questions such as "is there a curb ramp at this corner?",
"what could get in the way around here?" and "how much does the map actually know?" by
combining independent sources, checking them against each other, and showing unknowns as
unknown. Core surfaces:

- `/explore`: the product. One map for every source, feature details with evidence types,
  area analysis (150–800 m), comparison of two spots, location search, live OSM mode anywhere.
- `/journey`: "Same destination, different journey": four profile-based paths on a real
  pedestrian graph (shortest, gentle slopes, avoid steps, only documented step-free), slope
  colouring, 3D terrain and elevation profiles.
- Home page: "typical map vs what is documented" reveal, the "Same trip. Different needs." journey
  demo, real destinations ("last 300 m"), and an 8-step guided tour (`/explore?tour=1`).
- Regions: Amsterdam ×2, Seattle, Washington DC, New York (NYC DOT measured ramps). Entrances
  (OSM `entrance=*`) come from a separate Overpass query so the main query cache is stable.
- `/divide`: "the accessibility divide": Seattle's 13 districts compared on the city's own
  sidewalk/ramp inventory with block-bootstrap CIs (records, not residents).
- `/coverage`: how complete each region's documentation is (H3 hex grid) and survey priorities.
- `/survey`: survey-budget simulator (strategies vs random on held-out trips). Always labelled
  a simulation: surveying makes a place known, not accessible.
- Journeys also show Pareto trade-offs (`accessmap/pareto.py` ↔ `web/src/lib/pareto.ts`, parity
  fixture `pareto_parity.json`); the UI must keep stating that the front is approximate.
- Explorer analysis layers: survey targets, disagreements, evidence status (`evidence.json`,
  rules R0–R6), weak links (`weak_links.json` from `pipeline.build_network`).
- `/methodology`: sources, evidence model, algorithms, new experiments (X1/X2), and the
  research archive (v1 pages: `/amsterdam`, `/check`, `/addresses`, `/research`).

Prefer work that makes the product more useful or more trustworthy: new sources and regions,
validation of sources against each other, better search, better analysis tools, and
rigorous experiments with geographic holdouts. The v1 work is history and attribution;
do not let it dominate the product.

## Hard rules
- **Git:** work only on `feature/accessmap-v2`; push only to `origin`
  (`https://github.com/amen2x/ai4all-accessmap`). Never push to the team repo
  (`zhang-systems/ai4all-accessmap`), never push/merge to `main`, never force-push or rewrite
  history. Use `git push origin feature/accessmap-v2`.
- **No attribution trailers** in commits or PRs (no Co-authored-by Claude, no "Generated
  with Claude Code", no session links). Project `.claude/settings.json` disables them.
  Use the existing git identity. The owner's instruction overrides any tool reminder.
- **No deployments or paid resources** without the owner's explicit approval. Vercel config
  is prepared (`web/vercel.json`, ARCHITECTURE.md) but nothing is deployed. No paid APIs.
- **Honesty:** never invent metrics, coverage or accessibility claims. UI numbers come from
  generated files (`regions/index.json`, `findings.json`, `summary.json`, `research.json`).
  Keep unfavourable results visible. Missing data is *unknown*, never accessible or
  inaccessible. Journey comparisons are experimental: never present a path as accessible,
  safe or recommended; always show unknowns and the disclaimer.
- **External services:** be polite. Overpass/Project Sidewalk/ArcGIS via
  `accessmap.sources.net.fetch_json` (cached, sequential, backoff, generic User-Agent, no
  personal or project contact details). Nominatim only on explicit user action (no
  autocomplete), ≤1 req/s. Live Overpass queries only on explicit user action.
- **Licences:** one file per source per region, never merged (ODbL OSM, CC0 Project Sidewalk,
  Seattle public domain, DC CC BY 4.0, Amsterdam PMR CC BY-NC-SA 4.0). Show attribution.
  Strip pseudonymous user IDs from Project Sidewalk data.
- **Preserve v1:** do not modify `notebooks/`, `reports/*.md|pdf|pptx|jpg` (v1 files),
  `data/models`, `data/processed`, `app.py`, `requirements.txt`.
- Never commit raw data (`data/raw/`, incl. the HTTP cache), secrets, `.env*`, or large binaries.
- While background agents edit files, stage files explicitly (never `git add -A`).
- Models only go on the map if a decision rule fixed *before* running passes (see X3).

## Commands
See DEVELOPMENT.md. Short version:
- Python: `.venv/Scripts/python -m pytest -q --doctest-modules accessmap tests`,
  `ruff check accessmap pipeline tests`, `ruff format --check accessmap pipeline tests`
- Regions (all sources, cached): `python -m pipeline.build_regions` (`--refresh` re-downloads OSM)
- Source experiments: `python -m pipeline.run_source_experiments`
- Pedestrian graphs + elevation: `python -m pipeline.build_graphs` (AWS Terrain Tiles, cached)
- Survey priorities: `python -m pipeline.build_survey` (after build_graphs)
- Evidence status: `python -m pipeline.build_evidence`; survey experiment:
  `python -m pipeline.run_survey_experiment`; network + Pareto: `python -m pipeline.build_network`
  (~2.5 min; `--no-exact` skips the uncapped comparison). Run build_regions after these to
  register the files in index.json.
- Neighbourhood comparison: `python -m pipeline.build_divide` (SDOT citywide, cached)
- Source disagreements: `python -m pipeline.build_disagreements` (after build_regions; registers its layer in index.json)
- v1/v2.0 pipeline: `python -m pipeline.fetch_data && python -m pipeline.build_web_data`
- Web (run from `C:\...` upper-case path on Windows for Vitest): `npm test`, `npm run lint`,
  `npm run typecheck`, `npm run build`, `npm run test:e2e`

## Architecture invariants
- Python is the source of truth. TS re-implementations must pass parity fixtures generated by
  the pipeline: criteria/search/forest (`build_web_data`), layer codec and live OSM parser
  (`build_regions` → `layer_parity.json`, `osm_parse_parity.json`), routing
  (`build_graphs` → `routing_parity.json`; `accessmap/routing.py` ↔ `web/src/lib/routing.ts`,
  identical cost functions, adjacency order and tie-breaking).
- Common schema: `accessmap/schema.py` (vocabularies, tag parsers, evidence types), exported to
  `web/src/lib/generated/schema.json`. Layer files use `accessmap-layer/1`
  (`accessmap/layers.py` ↔ `web/src/lib/layers.ts`).
- Crossing units combine kerb evidence (crossing node tags → crossing-way kerb nodes → kerbs
  within 12 m). Any raised kerb ⇒ `raised`; no evidence ⇒ `undocumented`.
- Map layer styles and legends come from one registry (`web/src/lib/explore-layers.ts`);
  every MapLibre layer is validated against the style spec in `explore.test.ts`. Zoom
  interpolation must be top-level in paint expressions.
- Next.js 16 with `cacheComponents`: read `web/node_modules/next/dist/docs/` before using
  unfamiliar APIs. Keep every route static. Server-only file reads (`coverage-server.ts`) run
  at build time.
- MapLibre worker is served from `public/vendor/` (copied by `scripts/copy-maplibre-worker.mjs`);
  `maplibre-gl.css` forces `position: relative` on map containers, so size them explicitly.

- Audience: non-technical visitors (incl. admissions readers) must understand the home page in
  30 s without jargon; technical depth lives in /methodology. Do not fabricate motivations,
  testimonials or impact; keep the AI4ALL team credit and the independent-continuation split.

## Updating docs
After a milestone: update PROGRESS.md (state, tests, commits, next steps), CHANGELOG.md,
and ROADMAP.md. Do not describe planned work as done.
