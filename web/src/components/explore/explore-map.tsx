"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, LayerSpecification, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { useSheetInset } from "@/components/app-shell";
import { createBaseMap } from "@/lib/basemap";
import { DEFAULT_CRITERIA } from "@/lib/criteria";
import {
  C,
  coverageFill,
  crossingColor,
  kerbColor,
  pathColor,
  pathDashed,
  placeColor,
  psColor,
  rampColor,
  sidewalkColor,
  steepRamp,
  EVIDENCE_COLORS,
  type LayerKey,
  type PathColorMode,
} from "@/lib/explore-layers";
import type { DecodedLayer } from "@/lib/layers";
import { toGeoJson } from "@/lib/layers";
import { statusExpression } from "@/lib/map-style";
import type { RegionMeta } from "@/lib/regions";

export type LoadedLayers = Partial<Record<string, DecodedLayer>>;

export interface ExploreMapProps {
  regions: RegionMeta[];
  region: RegionMeta | null;
  data: LoadedLayers;
  pmrGeoJson: GeoJSON.FeatureCollection | null;
  enabled: Set<LayerKey>;
  pathColorMode: PathColorMode;
  selection: { layer: LayerKey; index: number } | null;
  circles: Array<{ id: "a" | "b" | "live"; center: [number, number]; radiusM: number }>;
  /** "inspect" selects features; "place" sets the analysis centre on click. */
  clickMode: "inspect" | "place";
  onSelect: (sel: { layer: LayerKey; index: number } | null) => void;
  onPlace: (lonLat: [number, number]) => void;
  onRegionClick: (id: string) => void;
  onMoveEnd: (center: [number, number], zoom: number) => void;
  flyTo: { center: [number, number]; zoom?: number; bounds?: [[number, number], [number, number]]; key: number } | null;
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

/** MapLibre layer id → (explorer layer key, source file). */
const INTERACTIVE: Record<string, LayerKey> = {
  "x-paths": "paths",
  "x-paths-dash": "paths",
  "x-sidewalks": "sidewalks",
  "x-sidewalks-dash": "sidewalks",
  "x-pmr": "pmr",
  "x-pmr-dash": "pmr",
  "x-crossings": "crossings",
  "x-kerbs": "kerbs",
  "x-barriers": "barriers",
  "x-places": "places",
  "x-entrances": "entrances",
  "x-evidence": "evidence",
  "x-weak": "weak",
  "x-ps": "ps",
  "x-ramps": "ramps",
  "x-ps-streets": "psStreets",
  "x-coverage": "coverage",
  "x-survey": "survey",
  "x-disagree": "disagree",
};

const SOURCE_OF: Record<LayerKey, string> = {
  weak: "weak_links",
  evidence: "evidence",
  entrances: "osm_points",
  disagree: "disagreements",
  survey: "survey_targets",
  coverage: "coverage",
  paths: "osm_paths",
  crossings: "osm_points",
  kerbs: "osm_points",
  barriers: "osm_points",
  places: "osm_points",
  ps: "ps_labels",
  psStreets: "ps_streets",
  ramps: "ramps",
  sidewalks: "sidewalks",
  pmr: "pmr",
};

const lw = (base: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 13, base * 0.4, 16, base, 19, base * 2.6];
const radius = (base: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 13, base * 0.45, 16, base, 19, base * 2];
/** Zoom interpolation must be top-level in MapLibre, so data-driven sizes multiply inside each stop. */
const zoomScaled = (perZoom: [number, number, number], value: ExpressionSpecification): ExpressionSpecification => [
  "interpolate", ["linear"], ["zoom"], 13, ["*", perZoom[0], value], 16, ["*", perZoom[1], value], 19, ["*", perZoom[2], value],
];
const PS_SIZE: ExpressionSpecification = ["case", ["in", ["get", "label_type"], ["literal", ["NoCurbRamp", "Obstacle", "SurfaceProblem", "NoSidewalk"]]], ["+", 0.8, ["*", 0.25, ["coalesce", ["get", "severity"], 1]]], 1];
const PATH_KIND_WIDTH: ExpressionSpecification = ["match", ["get", "kind"], "sidewalk", 2.4, "crossing", 2.4, 1.6];

function circlePolygon(center: [number, number], radiusM: number): GeoJSON.Feature {
  const [lon, lat] = center;
  const pts: number[][] = [];
  const dLat = radiusM / 111_320;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  for (let i = 0; i <= 64; i++) {
    const t = (i / 64) * 2 * Math.PI;
    pts.push([lon + dLon * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}

function regionOutlines(regions: RegionMeta[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: regions.map((r) => {
      const [w, s, e, n] = r.bbox;
      return {
        type: "Feature",
        properties: { id: r.id, name: `${r.city}: ${r.name}` },
        geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
      };
    }),
  };
}

const PMR_STATUS = statusExpression(DEFAULT_CRITERIA);

export function layerSpecs(): LayerSpecification[] {
  const kindFilter = (k: string): ExpressionSpecification => ["==", ["get", "kind"], k];
  return [
    { id: "x-region-fill", type: "fill", source: "regions", paint: { "fill-color": C.brand, "fill-opacity": 0.04 } },
    { id: "x-region-line", type: "line", source: "regions", paint: { "line-color": C.brand, "line-width": 1.5, "line-dasharray": [3, 2] } },
    { id: "x-coverage", type: "fill", source: "coverage", paint: { "fill-color": coverageFill, "fill-opacity": 0.72 } },
    { id: "x-coverage-line", type: "line", source: "coverage", paint: { "line-color": "#ffffff", "line-width": 0.8, "line-opacity": 0.9 } },
    { id: "x-ps-streets", type: "line", source: "ps_streets", paint: { "line-color": C.violet, "line-width": lw(7), "line-opacity": 0.28 } },
    { id: "x-sidewalks", type: "line", source: "sidewalks", filter: ["!=", ["get", "condition"], null], paint: { "line-color": sidewalkColor, "line-width": lw(3) } },
    { id: "x-sidewalks-dash", type: "line", source: "sidewalks", filter: ["==", ["get", "condition"], null], paint: { "line-color": C.unknown, "line-width": lw(2.5), "line-dasharray": [2, 1.5] } },
    { id: "x-pmr", type: "line", source: "pmr", filter: ["!=", PMR_STATUS, "unknown"], paint: { "line-color": ["match", PMR_STATUS, "meets", C.good, C.bad], "line-width": lw(2.6) } },
    { id: "x-pmr-dash", type: "line", source: "pmr", filter: ["==", PMR_STATUS, "unknown"], paint: { "line-color": C.unknown, "line-width": lw(2.2), "line-dasharray": [2, 1.5] } },
    { id: "x-paths", type: "line", source: "osm_paths", paint: { "line-color": C.ink2, "line-width": lw(2.2) } },
    { id: "x-paths-dash", type: "line", source: "osm_paths", paint: { "line-color": C.unknown, "line-width": lw(2.2), "line-dasharray": [1.6, 1.4] } },
    { id: "x-ramps", type: "circle", source: "ramps", paint: { "circle-radius": radius(4), "circle-color": rampColor, "circle-stroke-color": ["case", ["==", ["get", "presence"], "missing"], C.paper, C.bad], "circle-stroke-width": ["case", ["in", ["get", "condition"], ["literal", ["poor", "very_poor", "non_compliant"]]], 2, steepRamp, 2, ["==", ["get", "presence"], "missing"], 1.2, 0] } },
    { id: "x-kerbs", type: "circle", source: "osm_points", filter: kindFilter("kerb"), paint: { "circle-radius": radius(3), "circle-color": kerbColor, "circle-stroke-color": C.paper, "circle-stroke-width": 0.8 } },
    { id: "x-crossings", type: "circle", source: "osm_points", filter: kindFilter("crossing"), paint: { "circle-radius": radius(5), "circle-color": ["case", ["==", ["get", "kerb_status"], "undocumented"], C.paper, crossingColor], "circle-stroke-color": ["case", ["==", ["get", "kerb_status"], "undocumented"], C.unknown, C.paper], "circle-stroke-width": ["case", ["==", ["get", "kerb_status"], "undocumented"], 1.8, 1.2] } },
    { id: "x-barriers", type: "circle", source: "osm_points", filter: kindFilter("barrier"), paint: { "circle-radius": radius(3.5), "circle-color": ["case", ["==", ["get", "wheelchair"], "no"], C.bad, C.ink], "circle-stroke-color": C.paper, "circle-stroke-width": 1 } },
    { id: "x-places", type: "circle", source: "osm_points", filter: ["all", kindFilter("place"), ["!=", ["get", "name"], null]], paint: { "circle-radius": radius(3.6), "circle-color": ["case", ["any", ["==", ["get", "wheelchair"], null], ["==", ["get", "wheelchair"], "limited"]], C.paper, placeColor], "circle-stroke-color": placeColor, "circle-stroke-width": ["case", ["==", ["get", "wheelchair"], null], 1.2, 1.8] } },
    { id: "x-entrances", type: "circle", source: "osm_points", filter: kindFilter("entrance"), paint: { "circle-radius": radius(4.2), "circle-color": ["match", ["to-string", ["get", "step_free"]], "true", C.good, "false", C.bad, C.paper], "circle-stroke-color": ["match", ["to-string", ["get", "step_free"]], "true", C.paper, "false", C.paper, C.unknown], "circle-stroke-width": 1.6 } },
    { id: "x-ps", type: "circle", source: "ps_labels", filter: ["!=", ["get", "validation"], "disputed"], paint: { "circle-radius": zoomScaled([1.44, 3.2, 6.4], PS_SIZE), "circle-color": ["case", ["==", ["get", "validation"], "unvalidated"], C.paper, psColor], "circle-stroke-color": ["case", ["==", ["get", "validation"], "unvalidated"], psColor, C.paper], "circle-stroke-width": 1.4 } },
    { id: "x-survey", type: "circle", source: "survey_targets", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "trips_through"], 1, 6, 20, 11, 80, 18], "circle-color": C.violet, "circle-opacity": 0.85, "circle-stroke-color": C.paper, "circle-stroke-width": 2 } },
    { id: "x-evidence", type: "circle", source: "evidence", paint: { "circle-radius": radius(4.6), "circle-color": ["match", ["get", "status"], "agreeing", EVIDENCE_COLORS.agreeing, "single", EVIDENCE_COLORS.single, "conflicting", EVIDENCE_COLORS.conflicting, "outdated", EVIDENCE_COLORS.outdated, C.paper], "circle-stroke-color": ["match", ["get", "status"], "unknown", EVIDENCE_COLORS.unknown, C.paper], "circle-stroke-width": ["match", ["get", "status"], "unknown", 1.8, 1] } },
    { id: "x-weak", type: "circle", source: "weak_links", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, ["interpolate", ["linear"], ["get", "metres"], 0, 3, 2000, 7], 17, ["interpolate", ["linear"], ["get", "metres"], 0, 6, 2000, 14]], "circle-color": ["match", ["get", "role"], "fix", C.bad, C.ink], "circle-opacity": 0.9, "circle-stroke-color": C.paper, "circle-stroke-width": 1.5 } },
    { id: "x-disagree", type: "circle", source: "disagreements", paint: { "circle-radius": radius(6), "circle-color": C.paper, "circle-stroke-color": C.ink, "circle-stroke-width": 2.6 } },
    { id: "x-circle-fill", type: "fill", source: "circles", filter: ["!=", ["get", "id"], "live"], paint: { "fill-color": ["match", ["get", "id"], "a", C.brand, C.violet], "fill-opacity": 0.07 } },
    { id: "x-circle-line", type: "line", source: "circles", paint: { "line-color": ["match", ["get", "id"], "a", C.brand, "live", C.ink3, C.violet], "line-width": ["match", ["get", "id"], "live", 1.2, 2], "line-dasharray": [2, 1] } },
    { id: "x-sel-line", type: "line", source: "selection", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#ffc83d", "line-width": lw(7), "line-opacity": 0.95 } },
    { id: "x-sel-line-core", type: "line", source: "selection", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": C.ink, "line-width": lw(2) } },
    { id: "x-sel-point", type: "circle", source: "selection", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": radius(9), "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": C.ink, "circle-stroke-width": 2.5 } },
  ];
}

const VISIBILITY: Record<string, LayerKey | "always"> = {
  "x-region-fill": "always",
  "x-region-line": "always",
  "x-coverage": "coverage",
  "x-coverage-line": "coverage",
  "x-ps-streets": "psStreets",
  "x-sidewalks": "sidewalks",
  "x-sidewalks-dash": "sidewalks",
  "x-pmr": "pmr",
  "x-pmr-dash": "pmr",
  "x-paths": "paths",
  "x-paths-dash": "paths",
  "x-ramps": "ramps",
  "x-kerbs": "kerbs",
  "x-crossings": "crossings",
  "x-barriers": "barriers",
  "x-places": "places",
  "x-entrances": "entrances",
  "x-evidence": "evidence",
  "x-weak": "weak",
  "x-ps": "ps",
  "x-survey": "survey",
  "x-disagree": "disagree",
};

const SOURCES = ["regions", "weak_links", "evidence", "disagreements", "survey_targets", "coverage", "ps_streets", "sidewalks", "pmr", "osm_paths", "ramps", "osm_points", "ps_labels", "circles", "selection"];

export function ExploreMap(props: ExploreMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const latest = useRef(props);
  const geo = useRef<Record<string, GeoJSON.FeatureCollection>>({});
  const [ready, setReady] = useState(false);
  const sheetInset = useSheetInset();
  useEffect(() => {
    // Keep the camera's focus above the mobile bottom sheet.
    mapRef.current?.setPadding({ top: 0, left: 0, right: 0, bottom: Math.min(sheetInset, (mapRef.current?.getContainer().clientHeight ?? 0) * 0.7) });
  }, [ready, sheetInset]);
  const [basemapFailed, setBasemapFailed] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let handle: MlMap | null = null;
    const p = latest.current;
    const start = p.region ? { bounds: [[p.region.bbox[0], p.region.bbox[1]], [p.region.bbox[2], p.region.bbox[3]]] as [[number, number], [number, number]] } : { center: [-40, 45] as [number, number], zoom: 2 };
    createBaseMap(
      container.current!,
      { ...start, maxZoom: 20, minZoom: 1.5 },
      (map) => {
        mapRef.current = map;
        for (const id of SOURCES) if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: geo.current[id] ?? EMPTY });
        for (const spec of layerSpecs()) if (!map.getLayer(spec.id)) map.addLayer(spec);
        setReady(true);
      },
      () => setBasemapFailed(true),
    ).then(({ map }) => {
      if (cancelled) {
        map.remove();
        return;
      }
      handle = map;
      mapRef.current = map;
      // Development-only handle for browser-automation checks of the camera.
      if (process.env.NODE_ENV !== "production") (window as unknown as { __amMap?: MlMap }).__amMap = map;
      map.on("click", (e: MapMouseEvent) => {
        const cur = latest.current;
        if (cur.clickMode === "place") {
          cur.onPlace([e.lngLat.lng, e.lngLat.lat]);
          return;
        }
        const pad = 6;
        const box: [[number, number], [number, number]] = [
          [e.point.x - pad, e.point.y - pad],
          [e.point.x + pad, e.point.y + pad],
        ];
        const ids = Object.keys(INTERACTIVE).filter((id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none");
        const hits = map.queryRenderedFeatures(box, { layers: ids });
        // Points before lines before areas.
        const order = (id: string) => (id.startsWith("x-coverage") ? 3 : id.includes("paths") || id.includes("sidewalks") || id.includes("pmr") || id.includes("streets") ? 2 : 1);
        hits.sort((a, b) => order(a.layer.id) - order(b.layer.id));
        const hit = hits[0];
        if (hit) {
          cur.onSelect({ layer: INTERACTIVE[hit.layer.id], index: Number(hit.properties?._i ?? hit.id) });
          return;
        }
        const regionHit = map.queryRenderedFeatures(e.point, { layers: ["x-region-fill"] })[0];
        if (regionHit && regionHit.properties?.id !== cur.region?.id) cur.onRegionClick(String(regionHit.properties?.id));
        else cur.onSelect(null);
      });
      map.on("moveend", () => {
        const c = map.getCenter();
        latest.current.onMoveEnd([c.lng, c.lat], map.getZoom());
      });
      for (const id of Object.keys(INTERACTIVE)) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }
    });
    return () => {
      cancelled = true;
      handle?.remove();
      mapRef.current = null;
    };
  }, []);

  const setData = (id: string, data: GeoJSON.FeatureCollection) => {
    geo.current[id] = data;
    (mapRef.current?.getSource(id) as GeoJSONSource | undefined)?.setData(data);
  };

  // Region outlines.
  useEffect(() => {
    if (ready) setData("regions", regionOutlines(props.regions));
  }, [ready, props.regions]);

  // Region buttons: HTML markers (keyboard-accessible) that make the study areas findable at
  // world and city zoom; hidden once zoomed in close enough to see the outlines.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    let cancelled = false;
    const markers: Array<{ remove: () => void }> = [];
    import("maplibre-gl").then((ml) => {
      if (cancelled) return;
      const mk = (label: string, aria: string, at: [number, number], onClick: () => void, anchor: "center" | "top" | "bottom" = "center") => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "rounded-full border-2 border-white bg-ink px-3 py-1 text-xs font-bold text-white shadow-lg hover:bg-brand-strong";
        el.textContent = label;
        el.setAttribute("aria-label", aria);
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          onClick();
        });
        markers.push(new ml.Marker({ element: el, anchor }).setLngLat(at).addTo(map));
        return el;
      };
      // One button per city when zoomed out (cities with several areas would overlap)...
      const cities = new Map<string, RegionMeta[]>();
      for (const r of props.regions) cities.set(r.city, [...(cities.get(r.city) ?? []), r]);
      const cityEls0 = [...cities.entries()].map(([city, rs]) => {
        const at: [number, number] = [rs.reduce((a, r) => a + r.center[0], 0) / rs.length, rs.reduce((a, r) => a + r.center[1], 0) / rs.length];
        return { city, at, rs };
      });
      // Nearby cities (e.g. New York and Washington) would overlap at world zoom: put the
      // northern label above its point and the southern one below.
      const near = (p: [number, number], q: [number, number]) => Math.abs(p[0] - q[0]) < 10 && Math.abs(p[1] - q[1]) < 8;
      const cityEls = cityEls0.map(({ city, at, rs }) => {
        const others = cityEls0.filter((c) => c.city !== city && near(c.at, at));
        const anchor = !others.length ? "center" : others.some((c) => c.at[1] < at[1]) ? "bottom" : "top";
        return mk(city, `Open ${city}`, at, () => latest.current.onRegionClick(rs[0].id), anchor);
      });
      // ...and one per study area at city zoom.
      const regionEls = props.regions.map((r) => mk(r.name, `Open ${r.city}: ${r.name}`, r.center, () => latest.current.onRegionClick(r.id)));
      const sync = () => {
        const z = map.getZoom();
        for (const el of cityEls) el.style.display = z < 7.5 ? "" : "none";
        for (const el of regionEls) el.style.display = z >= 7.5 && z < 12.5 ? "" : "none";
      };
      sync();
      map.on("zoom", sync);
      markers.push({ remove: () => map.off("zoom", sync) });
    });
    return () => {
      cancelled = true;
      for (const m of markers) m.remove();
    };
  }, [ready, props.regions]);

  // Region data.
  useEffect(() => {
    if (!ready) return;
    const d = props.data;
    setData("coverage", d.coverage ? toGeoJsonCached(d.coverage) : EMPTY);
    for (const id of ["osm_paths", "osm_points", "ps_labels", "ps_streets", "ramps", "sidewalks", "survey_targets", "disagreements", "evidence", "weak_links"]) {
      const layer = d[id];
      setData(id, layer ? toGeoJsonCached(layer) : EMPTY);
    }
  }, [ready, props.data]);

  useEffect(() => {
    if (ready) setData("pmr", props.pmrGeoJson ?? EMPTY);
  }, [ready, props.pmrGeoJson]);

  // Visibility and path colouring.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const [id, key] of Object.entries(VISIBILITY)) {
      const on = key === "always" || props.enabled.has(key);
      map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    }
    const mode = props.pathColorMode;
    const dashed = pathDashed(mode);
    map.setFilter("x-paths", ["!", dashed] as FilterSpecification);
    map.setFilter("x-paths-dash", dashed as FilterSpecification);
    map.setPaintProperty("x-paths", "line-color", pathColor(mode));
    map.setPaintProperty("x-paths-dash", "line-color", mode === "kind" ? C.bad : C.unknown);
    map.setPaintProperty("x-paths", "line-width", mode === "kind" ? zoomScaled([0.4, 1, 2.6], PATH_KIND_WIDTH) : lw(2.6));
  }, [ready, props.enabled, props.pathColorMode]);

  // Selection highlight.
  useEffect(() => {
    if (!ready) return;
    const sel = props.selection;
    const src = sel ? (sel.layer === "pmr" ? props.pmrGeoJson : props.data[SOURCE_OF[sel.layer]] ? toGeoJsonCached(props.data[SOURCE_OF[sel.layer]]!) : null) : null;
    const f = sel && src ? src.features[sel.index] : null;
    setData("selection", f ? { type: "FeatureCollection", features: [f.geometry.type === "Polygon" ? { ...f, geometry: { type: "LineString", coordinates: (f.geometry as GeoJSON.Polygon).coordinates[0] } } : f] } : EMPTY);
  }, [ready, props.selection, props.data, props.pmrGeoJson]);

  // Analysis circles.
  useEffect(() => {
    if (!ready) return;
    setData("circles", {
      type: "FeatureCollection",
      features: props.circles.map((c) => ({ ...circlePolygon(c.center, c.radiusM), properties: { id: c.id } })),
    });
  }, [ready, props.circles]);

  // Camera.
  useEffect(() => {
    const map = mapRef.current;
    const t = props.flyTo;
    if (!ready || !map || !t) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (t.bounds) map.fitBounds(t.bounds, { padding: 40, duration: reduce ? 0 : 900 });
    else map.flyTo({ center: t.center, zoom: t.zoom ?? 17, duration: reduce ? 0 : 900 });
  }, [ready, props.flyTo]);

  // Click mode cursor.
  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = props.clickMode === "place" ? "crosshair" : "";
  }, [props.clickMode, ready]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" role="region" aria-label="Map of accessibility infrastructure. Use the panel to search, choose layers and analyse an area." />
      {basemapFailed && (
        <p className="absolute bottom-10 left-3 rounded-md bg-surface/95 px-3 py-2 text-xs text-ink-2 shadow">
          Basemap unavailable; data layers are still shown.
        </p>
      )}
    </div>
  );
}

const geoCache = new WeakMap<DecodedLayer, GeoJSON.FeatureCollection>();
function toGeoJsonCached(layer: DecodedLayer): GeoJSON.FeatureCollection {
  let g = geoCache.get(layer);
  if (!g) {
    g = toGeoJson(layer, layer.layer === "coverage");
    geoCache.set(layer, g);
  }
  return g;
}
