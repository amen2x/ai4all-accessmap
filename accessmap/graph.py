"""Pedestrian graph from OpenStreetMap, with elevation-derived grades.

Walkable ways are pedestrian paths (sidewalk, crossing, footway, path, steps) and
streets that may be walked along (residential and similar, unless ``sidewalk=no`` or
``sidewalk=separate``, where the sidewalks are mapped as their own ways). Ways are split
at endpoints, at OSM nodes shared by two or more walkable ways, and at nodes that carry
kerb or barrier information, so those attributes sit on graph nodes. Only the largest
connected component is kept.

The output follows the ``accessmap-graph/1`` contract consumed by ``web/src/lib``.
Grades are estimates from a coarse elevation model and are labelled as such.
"""

from __future__ import annotations

import math
from collections import Counter
from dataclasses import dataclass, field
from typing import Any

from accessmap import schema as S
from accessmap.coverage import haversine_m
from accessmap.sources import osm

FORMAT = "accessmap-graph/1"
COORD_SCALE = 1_000_000

KINDS = ["sidewalk", "crossing", "footway", "path", "steps", "street_sidewalk", "street_unknown"]
EDGE_KERB = ["none", "step_free", "raised", "kerb_type_unknown", "undocumented"]
NODE_KERB = ["none", "step_free", "raised", "unknown_type"]
WALK_ROADS = {
    "residential",
    "living_street",
    "unclassified",
    "service",
    "tertiary",
    "secondary",
    "primary",
}
BLOCKING_BARRIERS = {"stile", "turnstile", "kissing_gate", "full-height_turnstile"}
SAMPLE_STEP_M = 10.0
SHORT_EDGE_M = 20.0


def road_sidewalk(tags: dict[str, str]) -> str | None:
    """Normalised sidewalk tagging of a road.

    >>> road_sidewalk({"sidewalk": "both"}), road_sidewalk({"sidewalk:left": "separate"}), road_sidewalk({"sidewalk:both": "no"})
    ('both', 'separate', 'no')
    >>> road_sidewalk({}) is None, road_sidewalk({"sidewalk:right": "yes", "sidewalk:left": "no"})
    (True, 'right')
    """
    sw = tags.get("sidewalk")
    if sw:
        return sw
    both = tags.get("sidewalk:both")
    left, right = tags.get("sidewalk:left", both), tags.get("sidewalk:right", both)
    sides = [v for v in (left, right) if v]
    if not sides:
        return None
    if "separate" in sides:
        return "separate"
    if all(v == "no" for v in sides):
        return "no"
    if left not in (None, "no") and right not in (None, "no"):
        return "both"
    return "left" if left not in (None, "no") else "right"


def walk_kind(tags: dict[str, str]) -> str | None:
    """Graph kind of a way, or None if it is not part of the walking graph.

    >>> [walk_kind(t) for t in [{"highway": "footway", "footway": "sidewalk"}, {"highway": "residential", "sidewalk": "both"},
    ...  {"highway": "residential"}, {"highway": "residential", "sidewalk": "separate"}, {"highway": "primary", "sidewalk": "no"},
    ...  {"highway": "service", "foot": "no"}, {"highway": "motorway"}]]
    ['sidewalk', 'street_sidewalk', 'street_unknown', None, None, None, None]
    """
    k = osm.path_kind(tags)
    if k:
        return k
    hw = (tags.get("highway") or "").removesuffix("_link")
    private = tags.get("access") in ("private", "no") and tags.get("foot") not in (
        "yes",
        "designated",
        "permissive",
    )
    if hw not in WALK_ROADS or tags.get("foot") == "no" or private:
        return None
    if tags.get("area") == "yes":
        return None
    sw = road_sidewalk(tags)
    if sw in ("separate", "no"):
        return None
    return "street_sidewalk" if sw in ("both", "left", "right", "yes") else "street_unknown"


def node_kerb(tags: dict[str, str] | None) -> str:
    v = S.kerb_value(tags or {})
    if v is None:
        return "none"
    flag = S.KERB_STEP_FREE.get(v)
    return "step_free" if flag is True else "raised" if flag is False else "unknown_type"


def node_barrier(tags: dict[str, str] | None) -> int:
    t = tags or {}
    b = t.get("barrier")
    if not b or b == "kerb":
        return 0
    return int(t.get("wheelchair") == "no" or b in BLOCKING_BARRIERS)


@dataclass
class Way:
    osm: str
    kind: str
    tags: dict[str, str]
    nodes: list[int]
    coords: list[tuple[float, float]]


@dataclass
class Edge:
    a: int  # OSM node id
    b: int
    coords: list[tuple[float, float]]
    way: Way
    length_m: float = 0.0
    rise_m: float | None = None
    samples: list[float] = field(default_factory=list)


def walkable_ways(elements: list[dict[str, Any]]) -> tuple[list[Way], dict[int, dict[str, str]]]:
    """Walkable ways (null-geometry gaps split into separate pieces) and tags of all tagged nodes."""
    node_tags: dict[int, dict[str, str]] = {}
    ways: list[Way] = []
    seen: set[tuple[str, int]] = set()
    for el in elements:
        key = (el["type"], el["id"])
        if key in seen:
            continue
        seen.add(key)
        if el["type"] == "node" and el.get("tags"):
            node_tags[el["id"]] = el["tags"]
        if el["type"] != "way" or "geometry" not in el or "nodes" not in el:
            continue
        tags = el.get("tags") or {}
        kind = walk_kind(tags)
        if not kind:
            continue
        piece_n: list[int] = []
        piece_c: list[tuple[float, float]] = []
        for nid, g in zip(el["nodes"], el["geometry"], strict=False):
            if g is None:
                if len(piece_n) >= 2:
                    ways.append(Way(f"w{el['id']}", kind, tags, piece_n, piece_c))
                piece_n, piece_c = [], []
                continue
            piece_n.append(nid)
            piece_c.append((g["lon"], g["lat"]))
        if len(piece_n) >= 2:
            ways.append(Way(f"w{el['id']}", kind, tags, piece_n, piece_c))
    return ways, node_tags


def split_ways(ways: list[Way], node_tags: dict[int, dict[str, str]]) -> list[Edge]:
    """Split ways at endpoints, shared nodes and kerb/barrier nodes."""
    use = Counter(n for w in ways for n in set(w.nodes))
    split = (
        {w.nodes[0] for w in ways}
        | {w.nodes[-1] for w in ways}
        | {n for n, c in use.items() if c >= 2}
    )
    split |= {
        n
        for n, t in node_tags.items()
        if S.kerb_value(t) or (t.get("barrier") and t.get("barrier") != "kerb")
    }
    edges: list[Edge] = []
    for w in ways:
        start = 0
        for i in range(1, len(w.nodes)):
            if w.nodes[i] in split or i == len(w.nodes) - 1:
                if w.nodes[i] != w.nodes[start]:
                    edges.append(Edge(w.nodes[start], w.nodes[i], w.coords[start : i + 1], w))
                start = i
    return edges


def line_length_m(coords) -> float:
    return sum(haversine_m(coords[i], coords[i + 1]) for i in range(len(coords) - 1))


def largest_component(edges: list[Edge]) -> tuple[list[Edge], dict[str, Any]]:
    parent: dict[int, int] = {}

    def find(x: int) -> int:
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in edges:
        ra, rb = find(e.a), find(e.b)
        if ra != rb:
            parent[ra] = rb
    length_by_root: Counter[int] = Counter()
    for e in edges:
        length_by_root[find(e.a)] += e.length_m or line_length_m(e.coords)
    if not length_by_root:
        return [], {"components": 0, "largest_share": None}
    root, best = length_by_root.most_common(1)[0]
    total = sum(length_by_root.values())
    kept = [e for e in edges if find(e.a) == root]
    return kept, {"components": len(length_by_root), "largest_share": round(best / total, 4)}


def sample_along(coords, step_m: float = SAMPLE_STEP_M) -> list[tuple[float, float, float]]:
    """Points every ~step_m along a line (including both ends) as (lon, lat, distance_m)."""
    out = [(coords[0][0], coords[0][1], 0.0)]
    acc = 0.0
    for i in range(len(coords) - 1):
        a, b = coords[i], coords[i + 1]
        seg = haversine_m(a, b)
        if seg == 0:
            continue
        n = max(1, math.ceil(seg / step_m))
        for k in range(1, n + 1):
            t = k / n
            out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), acc + t * seg))
        acc += seg
    return out


def crossing_kerb(way: Way, node_tags: dict[int, dict[str, str]]) -> str:
    vals = []
    v = S.kerb_value(way.tags)
    if v:
        vals.append(v)
    for n in way.nodes:
        kv = S.kerb_value(node_tags.get(n) or {})
        if kv:
            vals.append(kv)
    return osm.kerb_status(vals)


def build(
    elements: list[dict[str, Any]], bbox: tuple[float, float, float, float], dem=None
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Build the graph JSON (contract ``accessmap-graph/1``) and build statistics."""
    w, s, e_, n = bbox
    ways, node_tags = walkable_ways(elements)
    edges = split_ways(ways, node_tags)
    edges = [ed for ed in edges if any(w <= x <= e_ and s <= y <= n for x, y in ed.coords)]
    for ed in edges:
        ed.length_m = line_length_m(ed.coords)
    edges = [ed for ed in edges if ed.length_m > 0]
    edges, comp = largest_component(edges)

    # Elevation: sample along every edge; way-level grade for smoothing short edges.
    way_grade: dict[int, float | None] = {}
    if dem is not None:
        for wy in {id(ed.way): ed.way for ed in edges}.values():
            length = line_length_m(wy.coords)
            ea, eb = dem.sample(*wy.coords[0]), dem.sample(*wy.coords[-1])
            way_grade[id(wy)] = (
                (eb - ea) / length if ea is not None and eb is not None and length > 0 else None
            )
        for ed in edges:
            pts = sample_along(ed.coords)
            vals = [dem.sample(x, y) for x, y, _ in pts]
            if any(v is None for v in vals):
                continue
            ed.samples = vals  # type: ignore[assignment]
            if ed.length_m < SHORT_EDGE_M and way_grade.get(id(ed.way)) is not None:
                ed.rise_m = way_grade[id(ed.way)] * ed.length_m  # type: ignore[operator]
            else:
                ed.rise_m = vals[-1] - vals[0]

    node_ids = sorted({ed.a for ed in edges} | {ed.b for ed in edges})
    index = {nid: i for i, nid in enumerate(node_ids)}
    pos: dict[int, tuple[float, float]] = {}
    for ed in edges:
        pos.setdefault(ed.a, ed.coords[0])
        pos.setdefault(ed.b, ed.coords[-1])

    def q(v: float) -> int:
        return int(round(v * COORD_SCALE))

    elev_dm = []
    for nid in node_ids:
        el = dem.sample(*pos[nid]) if dem is not None else None
        elev_dm.append(None if el is None else int(round(el * 10)))

    lines = []
    for ed in edges:
        prev = (0, 0)
        flat: list[int] = []
        for lon, lat in ed.coords:
            qq = (q(lon), q(lat))
            if flat and qq == prev:
                continue
            flat += [qq[0] - prev[0], qq[1] - prev[1]]
            prev = qq
        lines.append(flat)

    def width_cm(tags):
        m = S.parse_length_m(tags.get("width") or tags.get("est_width"))
        return None if m is None else int(round(m * 100))

    def ramp(ed: Edge) -> int:
        if ed.way.kind != "steps":
            return -1
        r = ed.way.tags.get("ramp:wheelchair")
        return 1 if r == "yes" else 0 if r == "no" else -1

    out = {
        "format": FORMAT,
        "coord_scale": COORD_SCALE,
        "vocab": {
            "kind": KINDS,
            "surface_class": S.SURFACE_CLASSES,
            "edge_kerb": EDGE_KERB,
            "node_kerb": NODE_KERB,
        },
        "nodes": {
            "lon": [q(pos[nid][0]) for nid in node_ids],
            "lat": [q(pos[nid][1]) for nid in node_ids],
            "elev_dm": elev_dm,
            "kerb": [NODE_KERB.index(node_kerb(node_tags.get(nid))) for nid in node_ids],
            "barrier": [node_barrier(node_tags.get(nid)) for nid in node_ids],
        },
        "edges": {
            "a": [index[ed.a] for ed in edges],
            "b": [index[ed.b] for ed in edges],
            "length_dm": [max(1, int(round(ed.length_m * 10))) for ed in edges],
            "kind": [KINDS.index(ed.way.kind) for ed in edges],
            "rise_dm": [None if ed.rise_m is None else int(round(ed.rise_m * 10)) for ed in edges],
            "surface_class": [
                S.SURFACE_CLASSES.index(sc)
                if (sc := S.surface_class(ed.way.tags.get("surface")))
                else -1
                for ed in edges
            ],
            "width_cm": [width_cm(ed.way.tags) for ed in edges],
            "kerb": [
                EDGE_KERB.index(crossing_kerb(ed.way, node_tags))
                if ed.way.kind == "crossing"
                else 0
                for ed in edges
            ],
            "ramp": [ramp(ed) for ed in edges],
            "name": [ed.way.tags.get("name") for ed in edges],
            "osm": [ed.way.osm for ed in edges],
        },
        "lines": lines,
    }
    stats = {
        "components_before": comp["components"],
        "largest_component_share": comp["largest_share"],
        "samples": {i: ed.samples for i, ed in enumerate(edges) if ed.samples},
    }
    return out, stats
