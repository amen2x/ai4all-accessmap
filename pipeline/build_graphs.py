"""Build pedestrian graphs with elevation for every curated region.

Usage::

    python -m pipeline.build_graphs            # uses cached OSM + terrain tiles
    python -m pipeline.build_graphs --only seattle-capitol-hill

Writes ``web/public/data/regions/<id>/graph.json`` (``accessmap-graph/1``),
``web/public/data/graphs.json`` (summary + grade validation),
``web/src/lib/__fixtures__/routing_parity.json`` and ``reports/metrics/graph_report.json``.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from typing import Any

import numpy as np

from accessmap import graph as G
from accessmap import paths, regions, routing
from accessmap.coverage import haversine_m
from accessmap.elevation import DEM, SOURCE
from accessmap.sources import osm
from accessmap.sources import project_sidewalk as ps
from pipeline.build_regions import SOURCES, write_json

OUT = paths.WEB_DATA / "regions"
FIXTURE_REGIONS = ("seattle-capitol-hill", "washington-dc-downtown", "amsterdam-centrum")
GRADE_BINS = [
    (0, 0.02, "<2%"),
    (0.02, 0.05, "2-5%"),
    (0.05, 0.08, "5-8%"),
    (0.08, 0.12, "8-12%"),
    (0.12, math.inf, ">12%"),
]


def summarize(gj: dict[str, Any], stats: dict[str, Any]) -> dict[str, Any]:
    e = gj["edges"]
    kinds, ekerb = gj["vocab"]["kind"], gj["vocab"]["edge_kerb"]
    n_e = len(e["a"])
    kinds_km: dict[str, float] = defaultdict(float)
    crossings: dict[str, int] = defaultdict(int)
    hist = {lab: 0.0 for _, _, lab in GRADE_BINS}
    steep = []
    scale = gj["coord_scale"]
    for i in range(n_e):
        L = e["length_dm"][i] / 10
        k = kinds[e["kind"][i]]
        kinds_km[k] += L / 1000
        if k == "crossing":
            crossings[ekerb[e["kerb"][i]]] += 1
        r = e["rise_dm"][i]
        if r is not None and L >= 10:
            gr = abs(r / 10 / L)
            for lo, hi, lab in GRADE_BINS:
                if lo <= gr < hi:
                    hist[lab] += L / 1000
            if L >= 20:
                a, b = e["a"][i], e["b"][i]
                lon = (gj["nodes"]["lon"][a] + gj["nodes"]["lon"][b]) / 2 / scale
                lat = (gj["nodes"]["lat"][a] + gj["nodes"]["lat"][b]) / 2 / scale
                steep.append(
                    {
                        "name": e["name"][i],
                        "grade": round(gr, 4),
                        "length_m": round(L, 1),
                        "lon": round(lon, 6),
                        "lat": round(lat, 6),
                        "kind": k,
                    }
                )
    steep.sort(key=lambda x: -x["grade"])
    elev = [v / 10 for v in gj["nodes"]["elev_dm"] if v is not None]
    return {
        "nodes": len(gj["nodes"]["lon"]),
        "edges": n_e,
        "length_km": round(sum(e["length_dm"]) / 10000, 2),
        "components_before": stats["components_before"],
        "largest_component_share": stats["largest_component_share"],
        "kinds_km": {k: round(v, 2) for k, v in sorted(kinds_km.items())},
        "crossings": dict(crossings),
        "grade_hist": {k: round(v, 2) for k, v in hist.items()},
        "elevation_range_m": [round(min(elev), 1), round(max(elev), 1)] if elev else None,
        "steepest_edges": steep[:5],
    }


def _pearson(x, y) -> float | None:
    if len(x) < 3:
        return None
    return float(np.corrcoef(x, y)[0, 1])


def _spearman(x, y) -> float | None:
    if len(x) < 3:
        return None
    from scipy.stats import spearmanr

    return float(spearmanr(x, y).statistic)


def validate_grades(region: regions.Region, dem: DEM) -> dict[str, Any] | None:
    """DEM grades vs Project Sidewalk's per-street ``mean_grade`` (fraction)."""
    if not region.project_sidewalk:
        return None
    streets = ps.fetch_streets(region.project_sidewalk, region.lonlat_bbox())
    ps_g, end_g, mean_abs_g = [], [], []
    for st in streets:
        if st["mean_grade"] is None:
            continue
        L = G.line_length_m(st["geom"])
        if L < 30:
            continue
        pts = G.sample_along(st["geom"])
        vals = [dem.sample(x, y) for x, y, _ in pts]
        if any(v is None for v in vals):
            continue
        end = abs(vals[-1] - vals[0]) / L
        segs = [
            abs(vals[i + 1] - vals[i]) / (pts[i + 1][2] - pts[i][2])
            for i in range(len(vals) - 1)
            if pts[i + 1][2] > pts[i][2]
        ]
        ps_g.append(abs(float(st["mean_grade"])))
        end_g.append(end)
        mean_abs_g.append(float(np.mean(segs)) if segs else end)
    if not ps_g:
        return {"n": 0}
    p, e1, e2 = np.array(ps_g), np.array(end_g), np.array(mean_abs_g)
    return {
        "n": len(p),
        "ps_mean_grade_pct_median": round(float(np.median(p)) * 100, 2),
        "endpoint_grade": {
            "pearson": _r(_pearson(e1, p)),
            "spearman": _r(_spearman(e1, p)),
            "mae_pct_points": round(float(np.mean(np.abs(e1 - p))) * 100, 2),
            "median_pct": round(float(np.median(e1)) * 100, 2),
        },
        "mean_abs_sampled_grade": {
            "pearson": _r(_pearson(e2, p)),
            "spearman": _r(_spearman(e2, p)),
            "mae_pct_points": round(float(np.mean(np.abs(e2 - p))) * 100, 2),
            "median_pct": round(float(np.median(e2)) * 100, 2),
        },
    }


def _r(x: float | None) -> float | None:
    return None if x is None or math.isnan(x) else round(x, 3)


def parity_cases(region_id: str, gj: dict[str, Any], n_pairs: int = 6) -> list[dict[str, Any]]:
    g = routing.Graph(gj)
    rng = np.random.default_rng(42)
    pairs: list[tuple[int, int]] = []
    tries = 0
    while len(pairs) < n_pairs and tries < 10_000:
        tries += 1
        o, d = (int(v) for v in rng.integers(0, g.n, 2))
        if o == d or haversine_m((g.lon[o], g.lat[o]), (g.lon[d], g.lat[d])) < 400:
            continue
        pairs.append((o, d))
    cases = []
    for o, d in pairs:
        for prof in routing.PROFILES:
            r = routing.shortest_path(g, o, d, prof)
            cases.append(
                {
                    "region": region_id,
                    "origin": o,
                    "dest": d,
                    "profile": prof,
                    "cost": None if r is None else r["cost"],
                    "nodes": None if r is None else r["nodes"],
                    "metrics": None if r is None else routing.metrics(g, r),
                }
            )
    return cases


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)
    chosen = [r for r in regions.REGIONS if not args.only or r.id in args.only]
    dem = DEM()
    summary_path = paths.WEB_DATA / "graphs.json"
    summary: dict[str, Any] = {
        "format": "accessmap-graphs/1",
        "elevation": SOURCE,
        "regions": {},
        "validation": {},
    }
    if args.only and summary_path.exists():
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
    cases: list[dict[str, Any]] = []
    for region in chosen:
        print(f"\n== {region.id}")
        elements, meta = osm.fetch(region)
        w, s, e, n = region.bbox
        print(f"  terrain tiles: {dem.prefetch((w - 0.003, s - 0.003, e + 0.003, n + 0.003))}")
        gj, stats = G.build(elements, region.bbox, dem)
        osm_src = {"id": "osm", **SOURCES["osm"], "fetched_at": meta and meta.get("osm_base")}
        gj = {
            "format": gj["format"],
            "region": region.id,
            "coord_scale": gj["coord_scale"],
            "source": {"osm": osm_src, "elevation": SOURCE},
            **{k: v for k, v in gj.items() if k not in ("format", "coord_scale")},
        }
        out = OUT / region.id / "graph.json"
        write_json(out, gj)
        # Round-trip through JSON so routing runs on exactly what the browser loads.
        gj = json.loads(out.read_text(encoding="utf-8"))
        summary["regions"][region.id] = summarize(gj, stats)
        v = validate_grades(region, dem)
        if v is not None:
            summary["validation"][region.id] = v
        print(
            f"  {summary['regions'][region.id]['nodes']} nodes, {summary['regions'][region.id]['edges']} edges; validation {v}"
        )
        if region.id in FIXTURE_REGIONS:
            cases += parity_cases(region.id, gj)
    summary["validation_note"] = (
        "DEM grades compared with Project Sidewalk's per-street mean_grade (both as absolute fractions) on audited streets >= 30 m. "
        "SDOT cross-slope is a different quantity (across the sidewalk) and is not compared. "
        "Project Sidewalk grades are themselves computed from elevation data, so high agreement shows consistency between "
        "elevation pipelines, not field-measured accuracy. In flat Amsterdam, grades of ~1% are within DEM noise and do not agree."
    )
    write_json(summary_path, summary)
    write_json(paths.METRICS / "graph_report.json", summary)
    if cases:
        write_json(paths.WEB_FIXTURES / "routing_parity.json", {"cases": cases})
    return 0


if __name__ == "__main__":
    sys.exit(main())
