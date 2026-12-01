/**
 * Shared MapLibre setup: dynamic import (keeps prerendering working), the
 * self-hosted worker, a quiet basemap, and a plain fallback style if the
 * basemap cannot be fetched (offline, blocked, rate-limited).
 */
import type { Map as MlMap, MapOptions, StyleSpecification } from "maplibre-gl";

export const BASEMAP_URL = "https://tiles.openfreemap.org/styles/positron";
export const FALLBACK_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: "bg", type: "background", paint: { "background-color": "#eeebe3" } }],
};

export type MapLibreModule = typeof import("maplibre-gl");

export interface BaseMapHandle {
  map: MlMap;
  maplibregl: MapLibreModule;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Hide basemap clutter so data layers read first. */
export function quietBasemap(map: MlMap): void {
  for (const layer of map.getStyle().layers) {
    if (/shield|poi|aeroway|housenum|transit/i.test(layer.id)) {
      map.setLayoutProperty(layer.id, "visibility", "none");
    } else if (layer.type === "line" && /road|highway|street|motorway|trunk|primary|secondary/i.test(layer.id)) {
      map.setPaintProperty(layer.id, "line-opacity", 0.55);
    }
  }
}

let stylePromise: Promise<StyleSpecification | null> | null = null;

/** Fetch the basemap style once per page; null if it is unreachable within 10 s. */
function loadBasemapStyle(): Promise<StyleSpecification | null> {
  if (!stylePromise) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 10000);
    stylePromise = fetch(BASEMAP_URL, { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : null))
      .catch(() => null)
      .finally(() => window.clearTimeout(timer));
    stylePromise.then((s) => {
      if (!s) stylePromise = null; // allow a retry on the next map
    });
  }
  return stylePromise;
}

/**
 * Create a map. `onStyle` runs after every style load (including the
 * fallback), so it must (re-)add sources and layers idempotently.
 */
export async function createBaseMap(
  container: HTMLElement,
  options: Omit<MapOptions, "container" | "style">,
  onStyle: (map: MlMap) => void,
  onBasemapFailed: () => void,
): Promise<BaseMapHandle> {
  const maplibregl = await import("maplibre-gl");
  // Served from public/vendor (see scripts/copy-maplibre-worker.mjs).
  maplibregl.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
  const style = await loadBasemapStyle();
  if (!style) onBasemapFailed();
  const map = new maplibregl.Map({
    container,
    style: style ?? FALLBACK_STYLE,
    attributionControl: { compact: true },
    fadeDuration: prefersReducedMotion() ? 0 : 300,
    ...options,
  });
  map.on("style.load", () => {
    quietBasemap(map);
    onStyle(map);
  });
  return { map, maplibregl };
}
