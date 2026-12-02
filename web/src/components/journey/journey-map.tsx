"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { ExpressionSpecification, GeoJSONSource, LayerSpecification, Map as MlMap, MapMouseEvent } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

import { useSheetInset } from "@/components/app-shell";
import { createBaseMap, prefersReducedMotion } from "@/lib/basemap";
import { edgeGrade, type Graph } from "@/lib/routing";

/** Sequential slope palette (flat → steep), distinct from the status colours. */
export const GRADE_BINS: Array<{ max: number; label: string; color: string }> = [
  { max: 0.02, label: "Under 2%", color: "#cfd8c4" },
  { max: 0.05, label: "2–5%", color: "#e9cf6b" },
  { max: 0.08, label: "5–8% (ramp-steep)", color: "#e5953d" },
  { max: 0.12, label: "8–12%", color: "#c8502c" },
  { max: Infinity, label: "Over 12%", color: "#7d1f45" },
];

export const TERRAIN_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

export interface JourneyRouteLine {
  id: string;
  color: string;
  offset: number;
  coords: number[][];
  selected: boolean;
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function edgesGeoJson(g: Graph): GeoJSON.FeatureCollection {
  const s = g.file.coord_scale;
  return {
    type: "FeatureCollection",
    features: g.file.lines.map((flat, e) => {
      const coords: number[][] = [];
      let x = 0;
      let y = 0;
      for (let j = 0; j < flat.length; j += 2) {
        x += flat[j];
        y += flat[j + 1];
        coords.push([x / s, y / s]);
      }
      const gr = edgeGrade(g, e);
      return { type: "Feature", id: e, geometry: { type: "LineString", coordinates: coords }, properties: { grade: gr ?? -1, steps: g.kind[e] === "steps" ? 1 : 0 } };
    }),
  };
}

const gradeColor: ExpressionSpecification = [
  "case",
  ["<", ["get", "grade"], 0],
  "#b9b2a2",
  ["step", ["get", "grade"], GRADE_BINS[0].color, 0.02, GRADE_BINS[1].color, 0.05, GRADE_BINS[2].color, 0.08, GRADE_BINS[3].color, 0.12, GRADE_BINS[4].color],
];

const LAYERS: LayerSpecification[] = [
  { id: "j-edges", type: "line", source: "edges", paint: { "line-color": "#8c938f", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.5, 17, 1.6], "line-opacity": 0.55 } },
  { id: "j-route-casing", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 4, 17, 9], "line-offset": ["get", "offset"], "line-opacity": ["case", ["get", "selected"], 1, 0.75] } },
  { id: "j-route", type: "line", source: "routes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 13, ["case", ["get", "selected"], 3, 1.6], 17, ["case", ["get", "selected"], 6.5, 3.5]], "line-offset": ["get", "offset"], "line-opacity": ["case", ["get", "selected"], 1, 0.6] } },
  { id: "j-ends", type: "circle", source: "ends", paint: { "circle-radius": ["match", ["get", "id"], "a", 8, 10], "circle-color": ["match", ["get", "id"], "a", "#14201c", "#ffffff"], "circle-stroke-color": "#14201c", "circle-stroke-width": 3 } },
];

export function JourneyMap({
  g,
  routes,
  a,
  b,
  hills,
  terrain,
  clickMode,
  onPick,
  fitKey,
  hover = null,
}: {
  g: Graph | null;
  routes: JourneyRouteLine[];
  a: [number, number] | null;
  b: [number, number] | null;
  hills: boolean;
  terrain: boolean;
  clickMode: "a" | "b" | null;
  onPick: (which: "a" | "b", p: [number, number]) => void;
  fitKey: string;
  hover?: [number, number] | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const sheetInset = useSheetInset();
  useEffect(() => {
    // Keep the camera's focus above the mobile bottom sheet.
    mapRef.current?.setPadding({ top: 0, left: 0, right: 0, bottom: Math.min(sheetInset, (mapRef.current?.getContainer().clientHeight ?? 0) * 0.7) });
  }, [ready, sheetInset]);
  const fitted = useRef("");
  const latest = useRef({ clickMode, onPick });
  useEffect(() => {
    latest.current = { clickMode, onPick };
  });

  useEffect(() => {
    let cancelled = false;
    let handle: MlMap | null = null;
    createBaseMap(
      container.current!,
      { center: a ?? [-122.32, 47.615], zoom: 14.5, maxZoom: 19, maxPitch: 75 },
      (map) => {
        mapRef.current = map;
        for (const id of ["edges", "routes", "ends", "hover"]) if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
        if (!map.getSource("dem")) map.addSource("dem", { type: "raster-dem", tiles: [TERRAIN_TILES], tileSize: 256, encoding: "terrarium", maxzoom: 15, attribution: "Terrain: AWS Open Data Terrain Tiles (Mapzen/Tilezen; USGS 3DEP, SRTM and others)" });
        if (!map.getSource("dem-hs")) map.addSource("dem-hs", { type: "raster-dem", tiles: [TERRAIN_TILES], tileSize: 256, encoding: "terrarium", maxzoom: 15 });
        if (!map.getLayer("j-hillshade"))
          map.addLayer({ id: "j-hillshade", type: "hillshade", source: "dem-hs", layout: { visibility: "none" }, paint: { "hillshade-exaggeration": 0.55, "hillshade-shadow-color": "#4b4436", "hillshade-highlight-color": "#ffffff" } });
        for (const spec of LAYERS) if (!map.getLayer(spec.id)) map.addLayer(spec);
        if (!map.getLayer("j-hover"))
          map.addLayer({ id: "j-hover", type: "circle", source: "hover", paint: { "circle-radius": 8, "circle-color": "#ffc83d", "circle-stroke-color": "#14201c", "circle-stroke-width": 2.5 } });
        setReady(true);
      },
      () => {},
    ).then(({ map }) => {
      if (cancelled) {
        map.remove();
        return;
      }
      handle = map;
      mapRef.current = map;
      map.on("click", (e: MapMouseEvent) => {
        const m = latest.current.clickMode;
        if (m) latest.current.onPick(m, [e.lngLat.lng, e.lngLat.lat]);
      });
    });
    return () => {
      cancelled = true;
      handle?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create once
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("edges") as GeoJSONSource).setData(g ? edgesGeoJson(g) : EMPTY);
  }, [ready, g]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    map.setLayoutProperty("j-hillshade", "visibility", hills ? "visible" : "none");
    map.setPaintProperty("j-edges", "line-color", hills ? gradeColor : "#8c938f");
    map.setPaintProperty("j-edges", "line-opacity", hills ? 0.95 : 0.55);
    map.setPaintProperty("j-edges", "line-width", hills ? ["interpolate", ["linear"], ["zoom"], 13, 1.2, 17, 3.4] : ["interpolate", ["linear"], ["zoom"], 13, 0.5, 17, 1.6]);
  }, [ready, hills]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const ordered = [...routes].sort((x, y) => Number(x.selected) - Number(y.selected));
    (map.getSource("routes") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: ordered.map((r) => ({ type: "Feature", geometry: { type: "LineString", coordinates: r.coords }, properties: { id: r.id, color: r.color, offset: r.offset, selected: r.selected } })),
    });
    const ends: GeoJSON.Feature[] = [];
    if (a) ends.push({ type: "Feature", geometry: { type: "Point", coordinates: a }, properties: { id: "a", label: "Start" } });
    if (b) ends.push({ type: "Feature", geometry: { type: "Point", coordinates: b }, properties: { id: "b", label: "Destination" } });
    (map.getSource("ends") as GeoJSONSource).setData({ type: "FeatureCollection", features: ends });
    // Fit once per trip, to the start, destination and every computed route.
    if (a && b && routes.length && fitted.current !== fitKey) {
      fitted.current = fitKey;
      const pts = [a, b, ...routes.flatMap((r) => r.coords)];
      const lons = pts.map((p) => p[0]);
      const lats = pts.map((p) => p[1]);
      map.fitBounds(
        [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        { padding: 60, duration: prefersReducedMotion() ? 0 : 800, maxZoom: 17 },
      );
    }
  }, [ready, routes, a, b, fitKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const reduce = prefersReducedMotion();
    if (terrain) {
      map.setTerrain({ source: "dem", exaggeration: 1.6 });
      map.easeTo({ pitch: 62, bearing: -20, duration: reduce ? 0 : 1200 });
    } else {
      map.setTerrain(null);
      // Only animate back when tilted; an unconditional ease would cancel the initial fit.
      if (map.getPitch() !== 0 || map.getBearing() !== 0) map.easeTo({ pitch: 0, bearing: 0, duration: reduce ? 0 : 800 });
    }
  }, [ready, terrain]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("hover") as GeoJSONSource | undefined)?.setData(
      hover ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: hover } }] } : EMPTY,
    );
  }, [ready, hover]);

  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = clickMode ? "crosshair" : "";
  }, [clickMode, ready]);

  return <div ref={container} className="h-full w-full" role="region" aria-label="Map of compared journeys. Use the panel to choose start, destination and profiles." />;
}
