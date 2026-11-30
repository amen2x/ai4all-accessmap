# AccessMap

**What sidewalk data can tell you about accessibility, and what it can't.**

AccessMap turns two public datasets into tools anyone can explore: 72,224 measured
sidewalk segments in Amsterdam and 6,425 crowd-labelled addresses in the United States.
Every assumption is visible, every threshold is adjustable, and every model is tested
against a baseline. When the data cannot answer a question, AccessMap says so.

> AccessMap was created by **AI4ALL Ignite Group 13A** (Zheng Zhang, Zaina Nadeem,
> Laxmi Pesara, Ashton Moraes, Amen Bush) in Summer 2026. **Version 2.0** is an
> independent continuation by Amen Bush in this fork. The original README, notebooks,
> reports, poster and Streamlit app are preserved: see [`docs/v1-README.md`](docs/v1-README.md)
> and the [original live app](https://accessmap-13a.streamlit.app).

![AccessMap home page: headline, explanation and a real map of every Nieuwmarkt-Lastage segment coloured by criteria status](docs/images/home.webp)

---

## What's in version 2.0

| | |
|---|---|
| **Amsterdam explorer** (`/amsterdam`) | Every segment of the City of Amsterdam's reduced-mobility network on one map. Adjust the width and curb thresholds and all 72,224 segments re-evaluate instantly. Click a segment to see why it passes, fails or lacks data, and how its sidewalk area fares. A "change vs v1" view shows exactly what the new criteria reclassify. Includes a keyboard-accessible table view, shareable URLs and CSV/GeoJSON export. |
| **Segment checker** (`/check`) | Describe a segment the way the dataset records it. Shows a transparent criteria check, how often that profile occurs in the real data, and the original Random Forest running in the browser for comparison. |
| **US address search** (`/addresses`) | Typo-tolerant hybrid search (trigram TF-IDF + BM25) over crowd-labelled addresses. Each result says whether it is an exact match, a different house number, or not in the data. Shows geographic and ModernBERT neighbours with an honest caveat, plus a coverage breakdown. |
| **Research** (`/research`) | Every experiment, generated from code: rule reconstruction, geographic leakage, spatial holdouts, retrieval benchmarks, limitations and reproducibility. |

<table>
<tr>
<td width="50%"><img src="docs/images/explorer.webp" alt="Amsterdam explorer with a selected segment: width 0.80 m fails the 0.90 m threshold; detail panel explains evidence, legacy model and sidewalk-area context"><br><sub>Explorer: every segment explains its result</sub></td>
<td width="50%"><img src="docs/images/change.webp" alt="Change-vs-v1 view of Osdorp-Midden: crossings without curb data highlighted as now having insufficient data"><br><sub>Change vs v1: 1,921 crossings were never measured</sub></td>
</tr>
<tr>
<td><img src="docs/images/addresses.webp" alt="Address search flags a non-existent house number as 'Same street, different house number' and warns the address is probably not in the dataset"><br><sub>Search that says when an address is not covered</sub></td>
<td><img src="docs/images/research.webp" alt="Research page dumbbell chart: ROC-AUC drops to chance for every method when whole states are held out"><br><sub>Geographic leakage, shown rather than hidden</sub></td>
</tr>
</table>

### Key findings (reproduced and extended from v1)

- **Amsterdam "100% accuracy" is rule reconstruction.** The forest scores 99.97% because
  it re-learns the label rule (width ≥ 0.9 m, curb ≤ 6 cm); a two-split decision tree does
  equally well. Without width and curb measurements, nothing predicts the label
  (ROC-AUC 0.50 on measured sidewalks under random, spatial-block and cross-district splits).
- **US labels follow geography.** Location-only kNN reaches ROC-AUC 0.675 on random folds
  and **0.502** when whole states are held out; ModernBERT neighbours fall from 0.626 to
  0.518. The original Housing results (66.8% / 85.0% vs an 85.3% baseline) reproduce exactly.
- **Unknown is not accessible.** 1,921 crossings with no recorded curb height were labelled
  "accessible" by the v1 rule. v2 reports them as insufficient data.
- **Search: lexical is enough; saying "not found" matters more.** All lexical methods
  saturate known-item recall, and ModernBERT is no more accurate but 10–30× slower. Score
  thresholds alone accept ~49% of addresses that are not in the data, while adding a
  house-number check removes those false matches (on synthetic negatives).

Full tables: [`reports/metrics/EXPERIMENTS.md`](reports/metrics/EXPERIMENTS.md).

---

## Repository layout

```
accessmap/          Python package: criteria, data loaders, retrieval, forest export, evaluation
pipeline/           fetch_data · build_web_data · run_experiments · render_preview
tests/              pytest suite (criteria semantics, real-data facts, parity, retrieval)
web/                Next.js 16 + TypeScript + Tailwind 4 + MapLibre app (static)
reports/metrics/    Generated experiment results (JSON + Markdown)
notebooks/          Original v1 research notebooks (unchanged)
app.py              Original v1 Streamlit app (unchanged; still deployable)
data/               v1 model + embedding artifacts; data/raw/ is git-ignored
docs/v1-README.md   Original team README
```

## Quick start

```bash
# Python 3.11+ (pipeline, experiments, tests)
python -m venv .venv && . .venv/Scripts/activate      # Windows; use bin/activate elsewhere
pip install -e ".[geo,dev]"                           # add ",semantic" for ModernBERT experiments
python -m pipeline.fetch_data                         # downloads + verifies the Amsterdam GeoPackage
python -m pipeline.build_web_data                     # regenerates web/public/data and fixtures
pytest

# Web app (Node 20+)
cd web
npm ci
npm run dev                                           # http://localhost:3000
npm test && npm run lint && npm run typecheck && npm run build
```

The committed artifacts in `web/public/data/` mean the web app runs without the Python
steps. See [DEVELOPMENT.md](DEVELOPMENT.md) for details, [ARCHITECTURE.md](ARCHITECTURE.md)
for design decisions and deployment, and [PROGRESS.md](PROGRESS.md) / [ROADMAP.md](ROADMAP.md)
for status.

The original Streamlit app still runs: `pip install -r requirements.txt && streamlit run app.py`.

## Data and licences

| Data | Source | Licence |
|---|---|---|
| Amsterdam PMR network | Amsterdam Intelligence / City of Amsterdam, [Kaggle](https://www.kaggle.com/datasets/amsintelligence/network-for-persons-with-reduced-mobility) | **CC BY-NC-SA 4.0** — derived files in `web/public/data/amsterdam/` carry the same licence; non-commercial use only |
| US housing & accessibility | CrowdFlower "Data for Everyone", [Kaggle re-upload](https://www.kaggle.com/datasets/peacehegemony/housing-and-accessibility) | CC0 (as listed) |
| Basemap | [OpenFreeMap](https://openfreemap.org), © OpenStreetMap contributors | ODbL (data) |

See [`web/public/data/LICENSE.md`](web/public/data/LICENSE.md). **The repository's own
source code has no licence file yet.** Choosing one is a decision for the original team
and the fork owner, so none has been added.

## Limitations

AccessMap describes data. It is not a navigation aid and does not certify that any place
is accessible. No Amsterdam segment has a verified accessibility label; widths are
0.2 m categories; surface, slope and obstacles are absent; the network covers two districts
and is not fully connected. US labels are subjective judgements of single photos for a
non-random sample of addresses. See the Research page for the full list.

## Acknowledgments

Built on the work of AI4ALL Ignite Group 13A and the AI4ALL program. Data from the City of
Amsterdam (Amsterdam Intelligence) and CrowdFlower/Figure Eight. Methods: Breiman (2001),
Robertson & Zaragoza (2009, BM25), Cormack et al. (2009, RRF), Johnson et al. (2019, FAISS),
Warner et al. (2024, ModernBERT), Saha et al. (2019, Project Sidewalk). Typeface: Atkinson
Hyperlegible (Braille Institute).
