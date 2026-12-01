"""Write the "sources disagree" layer for regions with a city ramp inventory.

Usage::

    python -m pipeline.build_disagreements

For each region with SDOT or DC GIS ramps, matches city records, OpenStreetMap
kerbs and Project Sidewalk ramp labels into corners (see
``accessmap/disagreement.py``) and writes ``regions/<id>/disagreements.json``
(a layer file), registering it in ``regions/index.json``.
"""

from __future__ import annotations

import json
import sys
from collections import Counter

from accessmap import agreement as A
from accessmap import disagreement as D
from accessmap import layers as L
from accessmap import paths, regions
from accessmap.sources import inventories as inv
from pipeline.build_web_data import write_json
from pipeline.run_source_experiments import (
    OSM_RAMP,
    PS_RAMP,
    _in,
    _items,
    osm_kerbs,
    ps_ramp_labels,
)

CLASSES = ["ramp", "no_ramp"]
FIELDS = [
    L.enum("city", CLASSES),
    L.enum("osm", CLASSES),
    L.enum("crowd", CLASSES),
    L.string("pattern"),
    L.string("city_assessed"),
    L.string("crowd_image_date"),
    L.string("crowd_validation"),
    L.string("osm_ref"),
]


def build(region: regions.Region) -> dict:
    inv_name = "sdot" if "sdot" in region.sources else "dcgis"
    ramps = inv.sdot_ramps(region) if inv_name == "sdot" else inv.dc_ramps(region)
    ramps = [r for r in ramps if _in(r["lon"], r["lat"], region.bbox)]
    kerbs = osm_kerbs(region)
    labs = ps_ramp_labels(region, agreed_only=False)
    lat0 = region.center[1]
    src = {
        "city": _items(
            "city",
            ramps,
            ["ramp" if r["presence"] == "present" else "no_ramp" for r in ramps],
            lat0,
        ),
        "osm": _items(
            "osm", kerbs, [OSM_RAMP.get(A.osm_kerb_class(k["kerb"])) for k in kerbs], lat0
        ),
        "crowd": _items("crowd", labs, [PS_RAMP[x["label_type"]] for x in labs], lat0),
    }
    corners = D.corners(src, radius=10.0)
    recs, patterns = [], Counter()
    for c in corners:
        verdict = D.classify(c, src)
        if verdict != "disagree":
            patterns["agree"] += 1
            continue
        lon = sum(src[n]["recs"][i]["lon"] for n, i in c.items()) / len(c)
        lat = sum(src[n]["recs"][i]["lat"] for n, i in c.items()) / len(c)
        stated = {n: src[n]["label"][i] for n, i in c.items()}
        says_barrier = sorted(n for n, lab in stated.items() if lab == "no_ramp")
        pattern = "+".join(says_barrier) + " say no ramp"
        patterns[pattern] += 1
        city = ramps[c["city"]] if "city" in c else None
        crowd = labs[c["crowd"]] if "crowd" in c else None
        kerb = kerbs[c["osm"]] if "osm" in c else None
        recs.append(
            {
                "lon": lon,
                "lat": lat,
                "city": stated.get("city"),
                "osm": stated.get("osm"),
                "crowd": stated.get("crowd"),
                "pattern": pattern,
                "city_assessed": city and city.get("assessed"),
                "crowd_image_date": crowd and crowd.get("image_date"),
                "crowd_validation": crowd
                and f"{crowd['validation']} ({crowd['agree']} agree, {crowd['disagree']} disagree)",
                "osm_ref": kerb and kerb.get("osm"),
            }
        )
    source = {
        "id": "accessmap",
        "name": "AccessMap cross-source comparison (city inventory, OpenStreetMap, Project Sidewalk)",
        "evidence": "derived",
        "method": "accessmap/disagreement.py",
        "inputs": [inv_name, "osm", "project_sidewalk"],
        "radius_m": 10,
    }
    write_json(
        paths.WEB_DATA / "regions" / region.id / "disagreements.json",
        L.encode_layer("disagreements", recs, FIELDS, "point", source),
    )
    return {
        "corners_compared": len(corners),
        "disagreements": len(recs),
        "patterns": dict(patterns),
    }


def main() -> int:
    index_path = paths.WEB_DATA / "regions" / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    for region in regions.REGIONS:
        if not ({"sdot", "dcgis"} & set(region.sources)):
            continue
        res = build(region)
        print(f"  {region.id}: {res}")
        for r in index["regions"]:
            if r["id"] == region.id:
                r["files"] = sorted({*r["files"], "disagreements"})
                r.setdefault("counts", {})["disagreements"] = res
    write_json(index_path, index)
    return 0


if __name__ == "__main__":
    sys.exit(main())
