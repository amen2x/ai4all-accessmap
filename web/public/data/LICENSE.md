# Data licences for files in this directory

## `amsterdam/` — CC BY-NC-SA 4.0

Derived from **"Network for Persons With Reduced Mobility"** by Amsterdam
Intelligence (City of Amsterdam), published on Kaggle
(`amsintelligence/network-for-persons-with-reduced-mobility`) under the
[Creative Commons Attribution-NonCommercial-ShareAlike 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)
licence.

Changes made by AccessMap: exact duplicates removed (attributes + geometry),
line geometry simplified with a 0.2 m tolerance, reprojected from EPSG:28992
to EPSG:4326, columns renamed and compacted, and the legacy model's
probability and the v1 label added. These derived files are shared under the
same CC BY-NC-SA 4.0 licence. Non-commercial use only.

`summary.json` (Amsterdam section), `models/rf_pmr.json` and
`research.json` contain statistics and a model computed from this data and
are shared under the same terms.

## `us/` — CC0 1.0

Derived from **"Housing and Wheelchair Accessibility"** (CrowdFlower / Figure
Eight "Data for Everyone"), re-published on Kaggle
(`peacehegemony/housing-and-accessibility`) with a CC0 public-domain
dedication. The 768-dimensional ModernBERT embeddings were reduced to
precomputed nearest-neighbour lists.
