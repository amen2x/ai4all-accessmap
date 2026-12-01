"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import Link from "next/link";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";

import { ElevationProfile } from "@/components/journey/elevation-profile";
import { createBaseMap, prefersReducedMotion } from "@/lib/basemap";
import { loadGraph, PROFILES, routeCoords, routeMetrics, shortestPath, snapAllowed, type Graph, type Profile, type Route, type RouteMetrics } from "@/lib/routing";

/**
 * "Same trip, different needs": one real trip in Seattle, recomputed in the
 * browser for different ways of getting around. Every number is computed live
 * from the pedestrian graph; nothing is pre-written.
 */

const TRIP = {
  region: "seattle-capitol-hill",
  a: { name: "Student Center, First Hill", lon: -122.318192, lat: 47.608382 },
  b: { name: "Thomas Street Mini Park", lon: -122.326257, lat: 47.621033 },
};

const NEEDS: Array<{ profile: Profile; label: string; who: string }> = [
  { profile: "shortest", label: "I just walk", who: "Shortest route; steps and slopes don't matter." },
  { profile: "step_free", label: "I can't use steps", who: "Wheelchair, walker, stroller or suitcase: no stairs, no documented raised kerbs." },
  { profile: "gentle", label: "Hills wear me out", who: "Avoids climbing, even if the route gets longer." },
  { profile: "documented", label: "I only trust what's documented", who: "Only crossings recorded as step-free; nothing unknown." },
];

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
const mins = (m: number) => `${Math.max(1, Math.round(m / 1.2 / 60))} min`;

function useInView<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}

export function JourneyDemo() {
  const [wrapRef, inView] = useInView<HTMLDivElement>();
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [g, setG] = useState<Graph | null>(null);
  const [error, setError] = useState(false);
  const [need, setNeed] = useState<Profile>("shortest");
  const [hover, setHover] = useState<[number, number] | null>(null);

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    loadGraph(TRIP.region)
      .then((x) => !cancelled && setG(x))
      .catch(() => !cancelled && setError(true));
    let handle: MlMap | null = null;
    createBaseMap(
      mapEl.current!,
      { bounds: [[TRIP.b.lon - 0.004, TRIP.a.lat - 0.002], [TRIP.a.lon + 0.004, TRIP.b.lat + 0.002]], interactive: false, attributionControl: false },
      (map) => {
        mapRef.current = map;
        for (const id of ["ghost", "route", "ends", "hover"]) if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: EMPTY });
        if (!map.getLayer("ghost"))
          map.addLayer({ id: "ghost", type: "line", source: "ghost", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#14201c", "line-width": 3, "line-opacity": 0.18, "line-dasharray": [1, 1.5] } });
        if (!map.getLayer("route-casing"))
          map.addLayer({ id: "route-casing", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 10 } });
        if (!map.getLayer("route"))
          map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 5.5 } });
        if (!map.getLayer("ends"))
          map.addLayer({ id: "ends", type: "circle", source: "ends", paint: { "circle-radius": ["match", ["get", "id"], "a", 7, 9], "circle-color": ["match", ["get", "id"], "a", "#14201c", "#ffffff"], "circle-stroke-color": "#14201c", "circle-stroke-width": 3 } });
        if (!map.getLayer("hover"))
          map.addLayer({ id: "hover", type: "circle", source: "hover", paint: { "circle-radius": 8, "circle-color": "#ffc83d", "circle-stroke-color": "#14201c", "circle-stroke-width": 2.5 } });
        setReady(true);
      },
      () => {},
    ).then(({ map }) => {
      if (cancelled) map.remove();
      else handle = map;
    });
    return () => {
      cancelled = true;
      handle?.remove();
      mapRef.current = null;
    };
  }, [inView]);

  const results = useMemo(() => {
    if (!g) return null;
    const out = {} as Record<Profile, { route: Route | null; m: RouteMetrics | null; coords: number[][] }>;
    for (const n of NEEDS) {
      const o = snapAllowed(g, TRIP.a.lon, TRIP.a.lat, n.profile);
      const t = snapAllowed(g, TRIP.b.lon, TRIP.b.lat, n.profile);
      const route = o >= 0 && t >= 0 ? shortestPath(g, o, t, n.profile) : null;
      out[n.profile] = { route, m: route ? routeMetrics(g, route) : null, coords: route ? routeCoords(g, route) : [] };
    }
    return out;
  }, [g]);

  // Draw the selected route progressively; the shortest walk stays as a faint reference.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || !results) return;
    const color = PROFILES.find((p) => p.id === need)!.color;
    const coords = results[need].coords;
    (map.getSource("ghost") as GeoJSONSource).setData(
      need === "shortest" || !results.shortest.coords.length ? EMPTY : { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: results.shortest.coords } }] },
    );
    (map.getSource("ends") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { id: "a" }, geometry: { type: "Point", coordinates: [TRIP.a.lon, TRIP.a.lat] } },
        { type: "Feature", properties: { id: "b" }, geometry: { type: "Point", coordinates: [TRIP.b.lon, TRIP.b.lat] } },
      ],
    });
    const src = map.getSource("route") as GeoJSONSource;
    if (coords.length < 2) {
      src.setData(EMPTY);
      return;
    }
    const set = (n: number) => src.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: { color }, geometry: { type: "LineString", coordinates: coords.slice(0, Math.max(2, n)) } }] });
    if (prefersReducedMotion()) {
      set(coords.length);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1400);
      set(Math.ceil(coords.length * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [ready, results, need]);

  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource("hover") as GeoJSONSource | undefined)?.setData(
      hover ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: hover } }] } : EMPTY,
    );
  }, [ready, hover]);

  const cur = results?.[need];
  const base = results?.shortest.m;
  const sentence = (() => {
    if (!results || !base) return null;
    if (!cur?.m)
      return "There is no complete path for this need using only documented step-free crossings: somewhere on every way, a crossing's kerbs have never been recorded. The gaps in the data decide this trip.";
    if (need === "shortest") return `The shortest walk is ${fmtM(base.length_m)}. It climbs ${Math.round(base.climb_m)} m and uses ${base.steps_count} stair segment${base.steps_count === 1 ? "" : "s"}${base.raised_kerbs ? ` and ${base.raised_kerbs} crossings with a raised kerb` : ""}.`;
    const extra = cur.m.length_m - base.length_m;
    const avoided: string[] = [];
    if (base.steps_count > cur.m.steps_count) avoided.push(`${base.steps_count - cur.m.steps_count} stair segment${base.steps_count - cur.m.steps_count === 1 ? "" : "s"}`);
    if (base.raised_kerbs > cur.m.raised_kerbs) avoided.push(`${base.raised_kerbs - cur.m.raised_kerbs} raised kerb${base.raised_kerbs - cur.m.raised_kerbs === 1 ? "" : "s"}`);
    if (base.climb_m - cur.m.climb_m >= 3) avoided.push(`${Math.round(base.climb_m - cur.m.climb_m)} m of climbing`);
    return `${extra > 5 ? `${fmtM(extra)} longer than the shortest walk` : "As short as the shortest walk"}${avoided.length ? `, to avoid ${avoided.join(", ")}` : ""}.`;
  })();

  return (
    <div ref={wrapRef} className="grid items-start gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <div role="radiogroup" aria-label="How do you get around?" className="grid gap-2 sm:grid-cols-2">
          {NEEDS.map((n) => {
            const p = PROFILES.find((x) => x.id === n.profile)!;
            return (
              <button
                key={n.profile}
                type="button"
                role="radio"
                aria-checked={need === n.profile}
                onClick={() => setNeed(n.profile)}
                className="rounded-xl border-2 border-rule bg-surface p-3 text-left transition-colors hover:border-ink-3 aria-checked:border-ink aria-checked:bg-paper"
              >
                <span className="flex items-center gap-2 font-bold">
                  <span className="h-2 w-6 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                  {n.label}
                </span>
                <span className="mt-1 block text-sm text-ink-3">{n.who}</span>
              </button>
            );
          })}
        </div>
        <div aria-live="polite" className="min-h-[7rem] rounded-xl bg-ink p-5 text-white">
          {cur?.m ? (
            <p className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <span className="text-3xl font-bold tabular-nums">{fmtM(cur.m.length_m)}</span>
              <span className="text-white/80">{mins(cur.m.length_m)} walk or roll</span>
              <span className="text-white/80">↑ {Math.round(cur.m.climb_m)} m climbing</span>
              <span className="text-white/80">{cur.m.steps_count ? `${cur.m.steps_count} stair segment${cur.m.steps_count === 1 ? "" : "s"}` : "no stairs"}</span>
            </p>
          ) : results ? (
            <p className="text-2xl font-bold">No documented route</p>
          ) : (
            <p className="text-white/70">{error ? "The demo could not load the sidewalk network." : "Loading real sidewalk data…"}</p>
          )}
          {sentence && <p className="mt-2 text-white/85">{sentence}</p>}
        </div>
        <p className="text-sm text-ink-3">
          From the {TRIP.a.name} to {TRIP.b.name}, Seattle, on OpenStreetMap sidewalks with elevation estimates. A comparison of what is documented,
          not directions.{" "}
          <Link href="/journey" className="font-bold text-brand underline underline-offset-2">
            Try your own trip
          </Link>
        </p>
      </div>
      <div className="space-y-3">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-rule bg-sunken">
          <div ref={mapEl} className="absolute inset-0 h-full w-full" aria-hidden="true" />
          <span className="pointer-events-none absolute right-2 bottom-1 text-[10px] text-ink-3">© OpenStreetMap contributors · OpenFreeMap</span>
          <p className="sr-only">Map of the selected route from {TRIP.a.name} (black dot) to {TRIP.b.name} (white dot). The route figures are listed beside the map.</p>
          {need !== "shortest" && cur?.m && (
            <span className="absolute bottom-2 left-2 rounded bg-white/90 px-2 py-1 text-xs text-ink-2 shadow-sm">Dotted: the shortest walk</span>
          )}
        </div>
        {g && cur?.route && <ElevationProfile g={g} route={cur.route} color={PROFILES.find((p) => p.id === need)!.color} label={NEEDS.find((n) => n.profile === need)!.label} onPoint={(pt) => setHover(pt ? [pt.lon, pt.lat] : null)} />}
      </div>
    </div>
  );
}
