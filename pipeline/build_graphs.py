"""Build pedestrian graphs with elevation for every curated region.

Usage::

    python -m pipeline.build_graphs            # uses cached OSM + elevation tiles
    python -m pipeline.build_graphs --only seattle-capitol-hill

Writes ``web/public/data/regions/<id>/graph.json`` (``accessmap-graph/1``),
``web/public/data/graphs.json`` (summary + grade validation),
``web/src/lib/__fixtures__/routing_parity.json`` and ``reports/metrics/graph_report.json``.

Elevation: USGS 3DEP (about 1 m) in US regions and AHN4 DTM (0.5 m) in the Netherlands,
with AWS Terrain Tiles as a fallback for samples without a high-resolution value. Edges
are sampled every 5 m. Edges shorter than 10 m take their OSM way's average grade: with
a lidar DTM's vertical error of roughly 0.1-0.15 m, a 10 m run keeps grade error near
1-1.5 percentage points, while shorter runs would be dominated by noise. Each build also
recomputes the previous terrarium-only grades (10 m sampling, 20 m short-edge rule) for
the same edges, so the change can be validated edge by edge.
"""

from __future__ import annotations

import argparse
import contextlib
import functools
import json
import math
import sys
from collections import defaultdict
from typing import Any

import numpy as np

from accessmap import elevation as E
from accessmap import graph as G
from accessmap import paths, regions, routing
from accessmap.coverage import haversine_m
from accessmap.elevation import DEM, SOURCE
from accessmap.sources import osm
from accessmap.sources import project_sidewalk as ps
from pipeline.build_regions import SOURCES, write_json

OUT = paths.WEB_DATA / "regions"
FIXTURE_REGIONS = ("seattle-capitol-hill", "washington-dc-downtown", "amsterdam-centrum")
SAMPLE_STEP_M = 5.0
# Each elevation sample is the median of the DEM within this distance: OSM sidewalk lines sit
# 1-5 m from the real sidewalk, so a single 0.5-1 m pixel can land on a kerb, wall or embankment.
BUFFER_M = 3.0
SHORT_EDGE_M = 10.0
PREVIOUS = {"step_m": 10.0, "short_edge_m": 20.0}  # terrarium-era settings, for comparison
SLOPE_CLASSES = ((0, 0.05, "<5%"), (0.05, 0.08, "5-8%"), (0.08, math.inf, ">8%"))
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


@contextlib.contextmanager
def sampling(step_m: float, short_edge_m: float):
    """Temporarily set accessmap.graph's sampling step and short-edge threshold."""
    orig_sample, orig_short = G.sample_along, G.SHORT_EDGE_M
    G.sample_along = functools.partial(orig_sample, step_m=step_m)
    G.SHORT_EDGE_M = short_edge_m
    try:
        yield
    finally:
        G.sample_along, G.SHORT_EDGE_M = orig_sample, orig_short


def hires_dem(region: regions.Region, fallback: DEM):
    """(sampler, source metadata) for the best free elevation source in the region."""
    if region.country == "US":
        return E.usgs_3dep_grid(region.bbox, fallback, buffer_m=BUFFER_M), E.USGS_3DEP
    if region.country == "NL":
        return E.ahn4_grid(region.bbox, fallback, buffer_m=BUFFER_M), E.AHN4
    return fallback, {**SOURCE, "resolution_m": None}


def slope_class(g: float) -> str:
    """Slope class of a signed grade (fraction).

    >>> slope_class(0.01), slope_class(0.06), slope_class(-0.09)
    ('<5%', '5-8%', '>8%')
    """
    for lo, hi, lab in SLOPE_CLASSES:
        if lo <= abs(g) < hi:
            return lab
    return SLOPE_CLASSES[-1][2]


def compare_grades(new: dict[str, Any], old: dict[str, Any]) -> dict[str, Any]:
    """Edge-by-edge comparison of two builds of the same graph (identical topology)."""
    en, eo = new["edges"], old["edges"]
    assert en["a"] == eo["a"] and en["b"] == eo["b"] and en["length_dm"] == eo["length_dm"], (
        "topology differs"
    )
    gn, go, lengths = [], [], []
    for i in range(len(en["a"])):
        L = en["length_dm"][i] / 10
        rn, ro = en["rise_dm"][i], eo["rise_dm"][i]
        if L < 10 or rn is None or ro is None:
            continue
        gn.append(rn / 10 / L)
        go.append(ro / 10 / L)
        lengths.append(L)
    if not gn:
        return {"edges": 0}
    gn_a, go_a, w = np.array(gn), np.array(go), np.array(lengths)
    cn = [slope_class(x) for x in gn]
    co = [slope_class(x) for x in go]
    trans: dict[str, int] = defaultdict(int)
    for a, b in zip(co, cn, strict=True):
        trans[f"{a} -> {b}"] += 1
    changed = sum(1 for a, b in zip(co, cn, strict=True) if a != b)
    return {
        "edges": len(gn),
        "pearson_signed": _r(_pearson(gn_a, go_a)),
        "mae_pct_points": round(float(np.mean(np.abs(gn_a - go_a))) * 100, 2),
        "length_weighted_mae_pct_points": round(
            float(np.sum(np.abs(gn_a - go_a) * w) / w.sum()) * 100, 2
        ),
        "slope_class_changed": changed,
        "slope_class_changed_share": round(changed / len(gn), 4),
        "slope_class_transitions": dict(sorted(trans.items())),
        "steeper_than_8pct_km": {
            "previous": round(float(w[np.abs(go_a) >= 0.08].sum()) / 1000, 2),
            "new": round(float(w[np.abs(gn_a) >= 0.08].sum()) / 1000, 2),
        },
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)
    chosen = [r for r in regions.REGIONS if not args.only or r.id in args.only]
    dem = DEM()
    summary_path = paths.WEB_DATA / "graphs.json"
    summary: dict[str, Any] = {
        "format": "accessmap-graphs/1",
        "elevation": {
            "US": E.USGS_3DEP,
            "NL": E.AHN4,
            "fallback": SOURCE,
            "sample_step_m": SAMPLE_STEP_M,
            "short_edge_m": SHORT_EDGE_M,
        },
        "regions": {},
        "validation": {},
        "validation_previous_terrarium": {},
        "change_vs_terrarium": {},
    }
    if args.only and summary_path.exists():
        previous = json.loads(summary_path.read_text(encoding="utf-8"))
        for key in (
            "regions",
            "validation",
            "validation_previous_terrarium",
            "change_vs_terrarium",
        ):
            summary[key] = previous.get(key, {})
    cases: list[dict[str, Any]] = []
    for region in chosen:
        print(f"\n== {region.id}")
        elements, meta = osm.fetch(region)
        w, s, e, n = region.bbox
        print(f"  terrain tiles: {dem.prefetch((w - 0.003, s - 0.003, e + 0.003, n + 0.003))}")
        with sampling(PREVIOUS["step_m"], PREVIOUS["short_edge_m"]):
            old_gj, _ = G.build(elements, region.bbox, dem)
        hdem, hsrc = hires_dem(region, dem)
        # Decision rule: adopt the high-resolution model unless, where Project Sidewalk grades
        # exist, its mean-absolute-grade error against them is worse than the terrarium model's.
        with sampling(SAMPLE_STEP_M, SHORT_EDGE_M):
            v_hi = validate_grades(region, hdem) if hdem is not dem else None
            v_ter = validate_grades(region, dem)

        def mae(v):
            return v["mean_abs_sampled_grade"]["mae_pct_points"] if v and v.get("n") else None

        use_hi = hdem is not dem and (
            mae(v_hi) is None or mae(v_ter) is None or mae(v_hi) <= mae(v_ter)
        )
        decision = {
            "chosen": hsrc["name"] if use_hi else SOURCE["name"],
            "rule": "high resolution unless its mean-absolute-grade MAE vs Project Sidewalk exceeds terrarium's",
            "mae_pct_points": {"high_resolution": mae(v_hi), "terrarium": mae(v_ter)},
        }
        print(f"  decision: {decision}")
        if not use_hi:
            hdem, hsrc = dem, {**SOURCE, "resolution_m": None}
        if hasattr(hdem, "counts"):
            hdem.counts = dict.fromkeys(hdem.counts, 0)
        with sampling(SAMPLE_STEP_M, SHORT_EDGE_M):
            gj, stats = G.build(elements, region.bbox, hdem)
        counts = dict(getattr(hdem, "counts", {}))
        elev_src = {
            **hsrc,
            "zoom": SOURCE["zoom"],
            "sample_step_m": SAMPLE_STEP_M,
            "short_edge_m": SHORT_EDGE_M,
            "buffer_m": BUFFER_M if hdem is not dem else None,
            "fallback": SOURCE["name"] if hdem is not dem else None,
            "fallback_share": round(counts["fallback"] / counts["samples"], 4)
            if counts.get("samples")
            else None,
            "note": (
                f"Grades are estimates from a {hsrc.get('resolution_m') or '5-10'} m elevation model, sampled every {SAMPLE_STEP_M:g} m"
                + (f" (median within {BUFFER_M:g} m)" if hdem is not dem else "")
                + "; "
                f"edges under {SHORT_EDGE_M:g} m use their way's average grade. "
                + E.TERRARIUM_FALLBACK_NOTE
            ),
        }
        osm_src = {"id": "osm", **SOURCES["osm"], "fetched_at": meta and meta.get("osm_base")}
        gj = {
            "format": gj["format"],
            "region": region.id,
            "coord_scale": gj["coord_scale"],
            "source": {"osm": osm_src, "elevation": elev_src},
            **{k: v for k, v in gj.items() if k not in ("format", "coord_scale")},
        }
        out = OUT / region.id / "graph.json"
        write_json(out, gj)
        # Round-trip through JSON so routing runs on exactly what the browser loads.
        gj = json.loads(out.read_text(encoding="utf-8"))
        summary["regions"][region.id] = {
            **summarize(gj, stats),
            "elevation_source": hsrc["name"],
            "elevation_resolution_m": hsrc.get("resolution_m"),
            "elevation_samples": counts,
            "elevation_decision": decision,
        }
        summary["change_vs_terrarium"][region.id] = compare_grades(gj, old_gj)
        print(
            f"  elevation {hsrc['name']}: {counts}; change {summary['change_vs_terrarium'][region.id]}"
        )
        v = v_hi if use_hi else v_ter
        if v is not None:
            summary["validation"][region.id] = v
            summary["validation_previous_terrarium"][region.id] = v_ter
        print(
            f"  {summary['regions'][region.id]['nodes']} nodes, {summary['regions'][region.id]['edges']} edges; validation {v}"
        )
        if region.id in FIXTURE_REGIONS:
            cases += parity_cases(region.id, gj)
    summary["validation_note"] = (
        "DEM grades compared with Project Sidewalk's per-street mean_grade (both as absolute fractions) on audited streets >= 30 m, "
        "for the adopted model ('validation') and the terrarium model at the same 5 m sampling ('validation_previous_terrarium'). "
        "Decision rule per region (see regions.*.elevation_decision): use the high-resolution model (USGS 3DEP ~1 m in the US, "
        "AHN4 0.5 m in the Netherlands; each sample the median within 3 m) unless its mean-absolute-grade MAE against Project "
        "Sidewalk is worse than terrarium's; regions without Project Sidewalk use the high-resolution model. "
        "SDOT records cross-slope (across the sidewalk), not running grade, so it is not compared. "
        "Project Sidewalk grades are themselves computed from elevation data, so agreement shows consistency between "
        "elevation pipelines, not field-measured accuracy. In flat Amsterdam, street grades of about 1% are near the noise level."
    )
    write_json(summary_path, summary)
    write_json(paths.METRICS / "graph_report.json", summary)
    if cases:
        write_json(paths.WEB_FIXTURES / "routing_parity.json", {"cases": cases})
    return 0


if __name__ == "__main__":
    sys.exit(main())
