"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { buildGeoJson } from "@/components/explorer/segment-map";
import type { LoadedLayers } from "@/components/explore/explore-map";
import { decodeSegments, loadJson, type SegmentsFile, type SegmentStore } from "@/lib/data";
import { loadLayer } from "@/lib/layers";
import { fetchLive, toLiveLayers } from "@/lib/osm-live";
import { layerUrl, type RegionMeta } from "@/lib/regions";

export const DATA_FILES = ["osm_paths", "osm_points", "ps_labels", "ps_streets", "ramps", "sidewalks", "coverage", "survey_targets", "disagreements", "evidence", "weak_links"] as const;

export type LoadStatus = "idle" | "loading" | "ready" | "error";

/** Files the map needs first; everything else is loaded only when something on screen needs it. */
const CORE = ["osm_paths", "osm_points"];

/**
 * Layer files of one region (cached by lib/layers), plus Amsterdam's measured network on
 * request. Only the core street data and the files in `wanted` (layers switched on, inputs of
 * an open place summary) are loaded; the region is "ready" once the core is in, and each other
 * file appears as it arrives. Files already loaded stay loaded while the region is shown.
 */
export function useRegionData(region: RegionMeta | null, wanted: readonly string[], wantPmr: boolean, paused = false) {
  const [data, setData] = useState<{ regionId: string | null; layers: LoadedLayers; status: LoadStatus }>({ regionId: null, layers: {}, status: "idle" });
  const [pmr, setPmr] = useState<SegmentStore | null>(null);
  const requested = useRef<{ regionId: string | null; files: Set<string> }>({ regionId: null, files: new Set() });
  const wantKey = [...new Set(wanted)].sort().join(",");
  useEffect(() => {
    // Paused: keep what is loaded, start nothing new (e.g. while a trip is being planned).
    if (!region || paused) return;
    let cancelled = false;
    if (requested.current.regionId !== region.id) {
      requested.current = { regionId: region.id, files: new Set() };
      queueMicrotask(() => !cancelled && setData({ regionId: region.id, layers: {}, status: "loading" }));
    }
    const req = requested.current.files;
    const add = (f: string, l: Awaited<ReturnType<typeof loadLayer>>) => {
      if (cancelled) return;
      setData((d) => {
        const base = d.regionId === region.id ? d : { regionId: region.id, layers: {} as LoadedLayers, status: "loading" as LoadStatus };
        const layers = l ? { ...base.layers, [f]: l } : base.layers;
        const coreIn = CORE.every((c) => !region.files.includes(c) || layers[c]);
        return { regionId: region.id, layers, status: coreIn ? "ready" : base.status };
      });
    };
    const fail = () => !cancelled && setData((d) => (d.regionId === region.id && d.status !== "ready" ? { ...d, status: "error" } : d));
    const core = CORE.filter((f) => region.files.includes(f) && !req.has(f));
    const extra = (wantKey ? wantKey.split(",") : []).filter((f) => (DATA_FILES as readonly string[]).includes(f) && region.files.includes(f) && !CORE.includes(f) && !req.has(f));
    for (const f of [...core, ...extra]) req.add(f);
    // Core first, so large optional layers never hold up the first paint.
    Promise.all(core.map((f) => loadLayer(layerUrl(region.id, f)).then((l) => add(f, l))))
      .then(() => Promise.all(extra.map((f) => loadLayer(layerUrl(region.id, f)).then((l) => add(f, l)))))
      .catch(() => {
        // Allow a retry of whatever failed on the next change.
        for (const f of [...core, ...extra]) req.delete(f);
        fail();
      });
    return () => {
      cancelled = true;
      // A cancelled request may not have delivered; let the next run ask again.
      for (const f of [...core, ...extra]) req.delete(f);
    };
  }, [region, wantKey, paused]);
  const needPmr = wantPmr && !!region?.sources.includes("pmr");
  useEffect(() => {
    if (!needPmr || pmr) return;
    let cancelled = false;
    loadJson<SegmentsFile>("/data/amsterdam/segments.json").then((f) => !cancelled && setPmr(decodeSegments(f)));
    return () => {
      cancelled = true;
    };
  }, [needPmr, pmr]);
  const pmrGeoJson = useMemo(() => (pmr ? buildGeoJson(pmr) : undefined), [pmr]);
  const current = region && data.regionId === region.id;
  return { layers: current ? data.layers : {}, status: current ? data.status : region ? "loading" : ("idle" as LoadStatus), pmr, pmrGeoJson: needPmr ? (pmrGeoJson ?? null) : null };
}

export type LiveState = { key: string | null; layers: LoadedLayers; status: LoadStatus; message?: string };
const LIVE_IDLE: LiveState = { key: null, layers: {}, status: "idle" };

/** OpenStreetMap around one point, fetched from Overpass only after the person asks for it. */
export function useLiveData(center: [number, number] | null): LiveState {
  const [state, setState] = useState<LiveState>(LIVE_IDLE);
  const lon = center?.[0];
  const lat = center?.[1];
  useEffect(() => {
    if (lon === undefined || lat === undefined) return;
    const key = `${lon},${lat}`;
    const ctrl = new AbortController();
    queueMicrotask(() => !ctrl.signal.aborted && setState({ key, layers: {}, status: "loading" }));
    fetchLive(lon, lat, ctrl.signal)
      .then((parsed) => !ctrl.signal.aborted && setState({ key, layers: toLiveLayers(parsed), status: "ready" }))
      .catch((e: Error) => !ctrl.signal.aborted && setState({ key, layers: {}, status: "error", message: e.message }));
    return () => ctrl.abort();
  }, [lon, lat]);
  return center ? state : LIVE_IDLE;
}
