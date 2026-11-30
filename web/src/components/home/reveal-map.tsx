"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { useEffect, useId, useRef, useState } from "react";

import { createBaseMap, prefersReducedMotion } from "@/lib/basemap";
import { C, crossingColor } from "@/lib/explore-layers";
import { loadLayer, toGeoJson } from "@/lib/layers";
import { layerUrl } from "@/lib/regions";

/**
 * "Mapping the unknown": the same real streets twice. Left of the handle, what a
 * typical map draws (every street looks the same). Right of it, what sources
 * actually document about each crossing — including where nothing is known.
 */
export interface RevealMapProps {
  regionId: string;
  center: [number, number];
  zoom: number;
  counts: { stepFree: number; raised: number; unknown: number };
  areaName: string;
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export function RevealMap({ regionId, center, zoom, counts, areaName }: RevealMapProps) {
  const plainRef = useRef<HTMLDivElement>(null);
  const knownRef = useRef<HTMLDivElement>(null);
  const [split, setSplit] = useState(50);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const sliderId = useId();

  useEffect(() => {
    let cancelled = false;
    const maps: MlMap[] = [];
    let syncing = false;
    const data = Promise.all([loadLayer(layerUrl(regionId, "osm_paths")), loadLayer(layerUrl(regionId, "osm_points"))]);
    const opts = { center, zoom, interactive: false, attributionControl: false as const };

    const setup = async () => {
      const [plain, known] = await Promise.all([
        createBaseMap(plainRef.current!, opts, (m) => {
          if (!m.getSource("paths")) m.addSource("paths", { type: "geojson", data: EMPTY });
          if (!m.getLayer("paths"))
            m.addLayer({ id: "paths", type: "line", source: "paths", paint: { "line-color": "#9aa09c", "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.6, 17, 2.4] } });
        }, () => {}),
        createBaseMap(knownRef.current!, opts, (m) => {
          for (const id of ["paths", "points"]) if (!m.getSource(id)) m.addSource(id, { type: "geojson", data: EMPTY });
          if (!m.getLayer("paths"))
            m.addLayer({ id: "paths", type: "line", source: "paths", paint: { "line-color": C.ink3, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.5, 17, 1.8], "line-opacity": 0.7 } });
          if (!m.getLayer("steps"))
            m.addLayer({ id: "steps", type: "line", source: "paths", filter: ["==", ["get", "kind"], "steps"], paint: { "line-color": C.bad, "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.5, 17, 4], "line-dasharray": [1, 1] } });
          if (!m.getLayer("crossings"))
            m.addLayer({
              id: "crossings",
              type: "circle",
              source: "points",
              filter: ["==", ["get", "kind"], "crossing"],
              paint: {
                "circle-radius": ["interpolate", ["linear"], ["zoom"], 13, 2.4, 16, 5, 18, 8],
                "circle-color": ["case", ["==", ["get", "kerb_status"], "undocumented"], "#ffffff", crossingColor],
                "circle-stroke-color": ["case", ["==", ["get", "kerb_status"], "undocumented"], C.unknown, "#ffffff"],
                "circle-stroke-width": ["case", ["==", ["get", "kerb_status"], "undocumented"], 1.6, 1],
              },
            });
        }, () => {}),
      ]);
      if (cancelled) {
        plain.map.remove();
        known.map.remove();
        return;
      }
      maps.push(plain.map, known.map);
      // Keep both cameras identical.
      const sync = (from: MlMap, to: MlMap) => () => {
        if (syncing) return;
        syncing = true;
        to.jumpTo({ center: from.getCenter(), zoom: from.getZoom(), bearing: from.getBearing(), pitch: from.getPitch() });
        syncing = false;
      };
      plain.map.on("move", sync(plain.map, known.map));
      known.map.on("move", sync(known.map, plain.map));
      try {
        const [paths, points] = await data;
        if (cancelled || !paths || !points) return;
        const pathsGeo = toGeoJson(paths);
        const pointsGeo = toGeoJson(points);
        const apply = () => {
          (plain.map.getSource("paths") as GeoJSONSource | undefined)?.setData(pathsGeo);
          (known.map.getSource("paths") as GeoJSONSource | undefined)?.setData(pathsGeo);
          (known.map.getSource("points") as GeoJSONSource | undefined)?.setData(pointsGeo);
        };
        if (plain.map.isStyleLoaded() && known.map.isStyleLoaded()) apply();
        else Promise.all([plain.map.once("idle"), known.map.once("idle")]).then(apply);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    };
    setup();
    return () => {
      cancelled = true;
      for (const m of maps) m.remove();
    };
  }, [regionId, center, zoom]);

  // Gentle one-time sweep so first-time visitors notice the handle.
  useEffect(() => {
    if (status !== "ready" || prefersReducedMotion()) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1600);
      setSplit(50 + 22 * Math.sin(p * Math.PI * 2) * (1 - p));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    const timer = window.setTimeout(() => (raf = requestAnimationFrame(step)), 400);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [status]);

  const total = counts.stepFree + counts.raised + counts.unknown;
  return (
    <figure className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-rule bg-sunken shadow-[0_1px_0_rgba(0,0,0,0.04),0_12px_32px_-12px_rgba(20,32,28,0.25)] sm:aspect-[16/11]">
        <div ref={plainRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        <div ref={knownRef} className="absolute inset-0 h-full w-full" style={{ clipPath: `inset(0 0 0 ${split}%)` }} aria-hidden="true" />
        <div className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-ink" style={{ left: `${split}%` }}>
          <span className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-ink bg-white text-ink shadow">
            <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
              <path d="M7 5l-4 5 4 5M13 5l4 5-4 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
        <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-md bg-white/90 px-2 py-1 text-xs font-bold text-ink-2 shadow-sm">A typical map</span>
        <span className="pointer-events-none absolute top-3 right-3 z-10 rounded-md bg-ink px-2 py-1 text-xs font-bold text-white shadow-sm">What is documented</span>
        <span className="pointer-events-none absolute right-2 bottom-1 z-10 text-[10px] text-ink-3">© OpenStreetMap contributors · OpenFreeMap</span>
        {status === "loading" && <span className="absolute bottom-3 left-3 z-10 rounded bg-white/90 px-2 py-1 text-xs text-ink-3">Loading real map data…</span>}
        {status === "error" && <span className="absolute bottom-3 left-3 z-10 rounded bg-white/90 px-2 py-1 text-xs text-fails">Map data could not load.</span>}
        <label htmlFor={sliderId} className="sr-only">
          Compare a typical map with what is documented
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={100}
          value={Math.round(split)}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-valuetext={`${Math.round(split)}% typical map`}
          className="reveal-range absolute inset-x-0 bottom-0 z-20 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-ink-2">
        <span className="w-full text-xs text-ink-3">Drag across the map. Crossings in {areaName}:</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: C.good }} aria-hidden="true" /> Step-free kerbs documented ({counts.stepFree.toLocaleString("en-US")})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: C.bad }} aria-hidden="true" /> Raised kerb documented ({counts.raised.toLocaleString("en-US")})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 bg-white" style={{ borderColor: C.unknown }} aria-hidden="true" /> Nobody has recorded it (
          {counts.unknown.toLocaleString("en-US")})
        </span>
        <span className="sr-only">
          Of {total} crossings in this area, {counts.stepFree} are documented as step-free, {counts.raised} have a documented raised kerb, and{" "}
          {counts.unknown} have no kerb information.
        </span>
      </figcaption>
    </figure>
  );
}
