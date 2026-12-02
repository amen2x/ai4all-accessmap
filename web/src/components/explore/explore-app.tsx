"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Skeleton } from "@/components/ui";
import { analyzeArea, compareShares, type RegionLayers } from "@/lib/analysis";
import { decodeSegments, loadJson, type SegmentsFile, type SegmentStore } from "@/lib/data";
import {
  BARRIER_LEGEND,
  SURVEY_LEGEND,
  DISAGREE_LEGEND,
  ENTRANCE_LEGEND,
  EVIDENCE_LEGEND,
  WEAK_LEGEND,
  COVERAGE_LEGEND,
  CROSSING_LEGEND,
  KERB_LEGEND,
  LAYERS,
  PATH_COLOR_MODES,
  pathLegend,
  PLACE_LEGEND,
  PMR_LEGEND,
  PS_LEGEND,
  RAMP_LEGEND,
  SIDEWALK_LEGEND,
  type LayerKey,
  type LegendItem,
} from "@/lib/explore-layers";
import { DEFAULT_EXPLORE, parseExploreState, RADII, serializeExploreState, type ExploreState } from "@/lib/explore-state";
import { loadLayer, type DecodedLayer } from "@/lib/layers";
import { distanceM } from "@/lib/analysis";
import { fetchLive, LIVE_RADIUS_M, toLiveLayers } from "@/lib/osm-live";
import { bboxBounds, layerUrl, loadRegionsIndex, regionContaining, type RegionMeta, type RegionsIndex } from "@/lib/regions";

import { buildGeoJson } from "@/components/explorer/segment-map";

import { AppShell } from "@/components/app-shell";

import { AreaReport } from "./area-report";
import { TOUR, TourCard } from "./tour";
import { DESTINATIONS, destinationById } from "@/lib/destinations";
import { ExploreMap, type LoadedLayers } from "./explore-map";
import { FeatureDetail } from "./feature-detail";
import { Legend } from "./legend";
import { SearchBox, type PickedLocation } from "./search-box";

const LEGENDS: Partial<Record<LayerKey, LegendItem[]>> = {
  survey: SURVEY_LEGEND,
  disagree: DISAGREE_LEGEND,
  entrances: ENTRANCE_LEGEND,
  evidence: EVIDENCE_LEGEND,
  weak: WEAK_LEGEND,
  coverage: COVERAGE_LEGEND,
  crossings: CROSSING_LEGEND,
  kerbs: KERB_LEGEND,
  barriers: BARRIER_LEGEND,
  places: PLACE_LEGEND,
  ps: PS_LEGEND,
  ramps: RAMP_LEGEND,
  sidewalks: SIDEWALK_LEGEND,
  pmr: PMR_LEGEND,
};

const DATA_FILES = ["osm_paths", "osm_points", "ps_labels", "ps_streets", "ramps", "sidewalks", "coverage", "survey_targets", "disagreements", "evidence", "weak_links"] as const;

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; index: RegionsIndex };

export function ExploreApp() {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loadRegionsIndex()
      .then((index) => !cancelled && setLoad({ status: "ready", index }))
      .catch((e: Error) => !cancelled && setLoad({ status: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (load.status === "loading")
    return (
      <div className="grid h-[calc(100dvh-3.5rem)] lg:grid-cols-[400px_1fr]">
        <div className="space-y-3 p-4">
          <Skeleton className="h-11" />
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-full rounded-none" />
      </div>
    );
  if (load.status === "error")
    return (
      <div className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">The explorer could not load its region index.</h1>
        <p className="mt-2 text-ink-2">{load.message}</p>
        <button type="button" className="mt-4 rounded-md bg-brand px-4 py-2 font-bold text-white" onClick={() => setAttempt((a) => a + 1)}>
          Try again
        </button>
      </div>
    );
  return <ExploreReady index={load.index} />;
}

function useRegionData(region: RegionMeta | null, wantPmr: boolean) {
  const [data, setData] = useState<{ regionId: string | null; layers: LoadedLayers; status: "idle" | "loading" | "ready" | "error" }>({ regionId: null, layers: {}, status: "idle" });
  const [pmr, setPmr] = useState<SegmentStore | null>(null);
  useEffect(() => {
    if (!region) return;
    let cancelled = false;
    queueMicrotask(() => !cancelled && setData({ regionId: region.id, layers: {}, status: "loading" }));
    const files = DATA_FILES.filter((f) => region.files.includes(f));
    Promise.all(files.map((f) => loadLayer(layerUrl(region.id, f)).then((l) => [f, l] as const)))
      .then((pairs) => {
        if (cancelled) return;
        const layers: LoadedLayers = {};
        for (const [f, l] of pairs) if (l) layers[f] = l;
        setData({ regionId: region.id, layers, status: "ready" });
      })
      .catch(() => !cancelled && setData({ regionId: region.id, layers: {}, status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [region]);
  const needPmr = wantPmr && region?.sources.includes("pmr");
  useEffect(() => {
    if (!needPmr || pmr) return;
    let cancelled = false;
    loadJson<SegmentsFile>("/data/amsterdam/segments.json").then((f) => !cancelled && setPmr(decodeSegments(f)));
    return () => {
      cancelled = true;
    };
  }, [needPmr, pmr]);
  const pmrGeoJson = useMemo(() => (pmr ? buildGeoJson(pmr) : undefined), [pmr]);
  return { layers: data.layers, status: data.status, pmr, pmrGeoJson: needPmr ? (pmrGeoJson ?? null) : null };
}

const LIVE_LAYERS = new Set<LayerKey>(["paths", "crossings", "kerbs", "barriers", "places"]);

type LiveState = { key: string | null; layers: LoadedLayers; status: "idle" | "loading" | "ready" | "error"; message?: string };
const LIVE_IDLE: LiveState = { key: null, layers: {}, status: "idle" };

function useLiveData(center: [number, number] | null): LiveState {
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

function ExploreReady({ index }: { index: RegionsIndex }) {
  // Only rendered on the client after the index loads, so reading the URL here is safe.
  const [ui, setUi] = useState<ExploreState>(() => (typeof window === "undefined" ? DEFAULT_EXPLORE : parseExploreState(window.location.search)));
  const [clickMode, setClickMode] = useState<"inspect" | "a" | "b">("inspect");
  const [notice, setNotice] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ lon: number; lat: number; label: string } | null>(null);
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; zoom?: number; bounds?: [[number, number], [number, number]]; key: number } | null>(null);
  const viewCenter = useRef<[number, number] | null>(null);

  const region = useMemo(() => index.regions.find((r) => r.id === ui.region) ?? null, [index, ui.region]);
  const enabled = useMemo(() => new Set(ui.layers), [ui.layers]);
  const regionData = useRegionData(region, enabled.has("pmr"));
  const liveCenter = !region ? ui.live : null;
  const live = useLiveData(liveCenter);
  const layers = region ? regionData.layers : live.layers;
  const status = region ? regionData.status : live.status;
  const { pmr, pmrGeoJson } = regionData;
  const inLive = (p: [number, number]) => !!liveCenter && distanceM(liveCenter[0], liveCenter[1], p[0], p[1]) <= LIVE_RADIUS_M;

  useEffect(() => {
    const qs = serializeExploreState(ui);
    if (qs !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${qs}`);
  }, [ui]);

  // Initial camera: the selected region or analysis point from the URL.
  // A shared link with a selected feature (and no analysis circle) opens zoomed to that feature.
  const flewToSel = useRef(false);
  useEffect(() => {
    if (flewToSel.current || !ui.sel || ui.at || status !== "ready") return;
    flewToSel.current = true;
    const file = LAYERS.find((l) => l.key === ui.sel!.layer)?.file;
    const c = file ? layers[file]?.coords[ui.sel.index] : undefined;
    if (c) queueMicrotask(() => setFlyTo({ center: [c[0], c[1]], zoom: 18, key: Date.now() }));
  }, [ui.sel, ui.at, status, layers]);

  const didInit = useRef(false);
  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;
    if (ui.tour !== null) {
      const st = TOUR[ui.tour] ?? TOUR[0];
      queueMicrotask(() => {
        setUi((s) => ({ ...s, ...st.patch, live: null, tour: Math.min(ui.tour!, TOUR.length - 1) }));
        setFlyTo({ ...st.camera, key: Date.now() });
      });
    } else if (ui.at) queueMicrotask(() => setFlyTo({ center: ui.at!, zoom: 16, key: Date.now() }));
  }, [ui.at, ui.tour]);

  const update = (patch: Partial<ExploreState>) => setUi((s) => ({ ...s, ...patch }));
  const goToStep = (i: number) => {
    const st = TOUR[i];
    if (!st) return;
    update({ ...st.patch, live: null, tour: i });
    setFlyTo({ ...st.camera, key: Date.now() });
    setClickMode("inspect");
    setNotice(null);
    setOffer(null);
  };
  const preset = ui.dest ? destinationById(ui.dest) : undefined;
  const dest = preset ?? (ui.destName && ui.at && region ? { id: "search", name: ui.destName, regionId: region.id, lon: ui.at[0], lat: ui.at[1] } : undefined);

  const selectRegion = (id: string | null) => {
    const r = index.regions.find((x) => x.id === id) ?? null;
    update({ region: r?.id ?? null, sel: null, at: null, vs: null, live: null });
    setNotice(null);
    setOffer(null);
    if (r) setFlyTo({ center: r.center, bounds: bboxBounds(r.bbox), key: Date.now() });
  };

  const onPick = (p: PickedLocation) => {
    const r = regionContaining(index, p.lon, p.lat);
    setFlyTo({ center: [p.lon, p.lat], zoom: p.zoom ?? 17, key: Date.now() });
    if (r) {
      update({ region: r.id, at: [p.lon, p.lat], vs: null, sel: null, live: null, dest: null, destName: p.kind === "poi" || p.kind === "address" ? p.label : null });
      setNotice(null);
      setOffer(null);
    } else if (inLive([p.lon, p.lat])) {
      update({ at: [p.lon, p.lat], vs: null, sel: null });
    } else {
      update({ region: null, at: null, vs: null, sel: null, live: null });
      setOffer({ lon: p.lon, lat: p.lat, label: p.label });
      setNotice(
        `${p.label} is outside AccessMap's curated regions, where OpenStreetMap is cross-checked against crowd audits and city records. You can still load what OpenStreetMap documents around it.`,
      );
    }
  };

  const analysisLayers: RegionLayers = layers as RegionLayers;
  const analysisA = useMemo(() => (ui.at && status === "ready" ? analyzeArea(analysisLayers, ui.at[0], ui.at[1], ui.radius) : null), [ui.at, ui.radius, status, analysisLayers]);
  const analysisB = useMemo(() => (ui.vs && status === "ready" ? analyzeArea(analysisLayers, ui.vs[0], ui.vs[1], ui.radius) : null), [ui.vs, ui.radius, status, analysisLayers]);

  const circles = useMemo(() => {
    const out: Array<{ id: "a" | "b" | "live"; center: [number, number]; radiusM: number }> = [];
    if (liveCenter) out.push({ id: "live", center: liveCenter, radiusM: LIVE_RADIUS_M });
    if (ui.at) out.push({ id: "a", center: ui.at, radiusM: ui.radius });
    if (ui.vs) out.push({ id: "b", center: ui.vs, radiusM: ui.radius });
    return out;
  }, [ui.at, ui.vs, ui.radius, liveCenter]);

  const toggleLayer = (k: LayerKey) => update({ layers: enabled.has(k) ? ui.layers.filter((x) => x !== k) : [...ui.layers, k] });
  const available = (k: LayerKey) => {
    if (!region) return liveCenter ? LIVE_LAYERS.has(k) : k !== "pmr";
    const file = LAYERS.find((l) => l.key === k)!.file;
    return file === "pmr" ? region.sources.includes("pmr") : region.files.includes(file);
  };

  const selData = ui.sel ? (ui.sel.layer === "pmr" ? null : (layers[LAYERS.find((l) => l.key === ui.sel!.layer)!.file] ?? null)) : null;

  const analyseCentre = () => {
    const c = viewCenter.current ?? region?.center;
    if (!c) return;
    const r = regionContaining(index, c[0], c[1]);
    if (r) update({ region: r.id, at: c, vs: null, live: null, dest: null, destName: null });
    else if (inLive(c)) update({ at: c, vs: null });
    else setNotice("The map centre is outside the curated regions and the live area. Pan into a region, or search a place to load live data.");
  };

  return (
    <>
      <AppShell
        label="Explorer controls"
        mode="explore"
        region={ui.region}
        panel={
          <>
            <div className="space-y-5 p-4">
              <div>
                <h1 className="sr-only">Explore accessibility infrastructure</h1>
                <SearchBox regions={index.regions} activeRegion={ui.region} onPick={onPick} initialQuery={ui.q} />
              </div>
    
              {notice && (
                <div role="status" className="rounded-md border border-rule-strong bg-sunken p-3 text-sm text-ink-2">
                  <p>{notice}</p>
                  {offer && (
                    <button
                      type="button"
                      className="mt-2 rounded-md bg-brand px-3 py-2 text-sm font-bold text-white hover:bg-brand-strong"
                      onClick={() => {
                        const p: [number, number] = [offer.lon, offer.lat];
                        update({ region: null, live: p, at: p, vs: null, sel: null, radius: Math.min(ui.radius, 500) });
                        setNotice(null);
                        setOffer(null);
                      }}
                    >
                      Load live OpenStreetMap data ({LIVE_RADIUS_M} m)
                    </button>
                  )}
                </div>
              )}
    
              {/* The answer first: feature details and the area summary come before setup controls. */}
              {ui.sel && (
                <FeatureDetail
                  layer={ui.sel.layer}
                  index={ui.sel.index}
                  data={selData}
                  pmrSegment={ui.sel.layer === "pmr" && pmr ? (pmr.segments[ui.sel.index] ?? null) : null}
                  onClose={() => update({ sel: null })}
                />
              )}
    
              {status === "loading" && ui.at && <Skeleton className="h-48" />}
              {dest && analysisA && !analysisB && (() => {
                const stop = nearestTransit(layers.osm_points, dest.lon, dest.lat);
                const other = DESTINATIONS.find((x) => x.regionId === dest.regionId && x.id !== dest.id);
                const from = stop ?? (other ? { name: other.name, lon: other.lon, lat: other.lat, distanceM: null } : null);
                if (!from) return null;
                const q = new URLSearchParams({ region: dest.regionId, a: `${from.lon},${from.lat}`, b: `${dest.lon},${dest.lat}`, an: from.name, bn: dest.name });
                return (
                  <Link href={`/journey?${q.toString()}`} className="flex items-center justify-between rounded-lg border border-ink bg-surface px-4 py-3 font-bold hover:bg-sunken">
                    <span>
                      Compare journeys to {dest.name}
                      <span className="block text-xs font-normal text-ink-3">
                        from {stop ? `the nearest transit stop, ${from.name}${stop.distanceM ? ` (${Math.round(stop.distanceM)} m away)` : ""}` : from.name}: shortest, gentlest, step-free
                      </span>
                    </span>
                    <span aria-hidden="true">→</span>
                  </Link>
                );
              })()}
              {analysisA && !analysisB && (
                <AreaReport
                  a={analysisA}
                  title={dest ? `The last ${ui.radius} m to ${dest.name}` : "Area summary"}
                  onFocus={(it) => {
                    update({ sel: { layer: it.layer, index: it.index } });
                    setFlyTo({ center: [it.lon, it.lat], zoom: 18.5, key: Date.now() });
                  }}
                />
              )}
              {analysisA && analysisB && <Comparison a={analysisA} b={analysisB} />}
    
              {liveCenter && !region && <LiveSection center={liveCenter} status={live.status} message={live.message} counts={layers} />}
    
              {!liveCenter && <RegionSection index={index} region={region} onSelect={selectRegion} status={status} />}
    
              {(region || liveCenter) && (
                <section aria-labelledby="tools-h" className="space-y-2">
                  <h2 id="tools-h" className="text-sm font-bold uppercase tracking-wide text-ink-3">
                    Analyse an area
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={clickMode === "a"}
                      onClick={() => setClickMode((m) => (m === "a" ? "inspect" : "a"))}
                      className="rounded-md border border-rule-strong px-3 py-2 text-sm font-bold aria-pressed:border-brand aria-pressed:bg-brand-soft"
                    >
                      {clickMode === "a" ? "Click the map…" : ui.at ? "Move area" : "Pick on map"}
                    </button>
                    <button type="button" onClick={analyseCentre} className="rounded-md border border-rule-strong px-3 py-2 text-sm">
                      Use map centre
                    </button>
                    <label className="ml-auto flex items-center gap-1.5 text-sm">
                      Radius
                      <select className="rounded-md border border-rule-strong bg-surface px-2 py-1.5" value={ui.radius} onChange={(e) => update({ radius: Number(e.target.value) })}>
                        {RADII.filter((r) => !liveCenter || r <= 500).map((r) => (
                          <option key={r} value={r}>
                            {r} m
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {ui.at && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        aria-pressed={clickMode === "b"}
                        onClick={() => setClickMode((m) => (m === "b" ? "inspect" : "b"))}
                        className="rounded-md border border-rule-strong px-3 py-2 text-sm aria-pressed:border-[#6b5b95] aria-pressed:bg-[#efeaf7]"
                      >
                        {clickMode === "b" ? "Click a second spot…" : ui.vs ? "Move comparison" : "Compare with another spot"}
                      </button>
                      <button type="button" onClick={() => update({ at: null, vs: null })} className="rounded-md px-3 py-2 text-sm text-ink-3 underline">
                        Clear
                      </button>
                    </div>
                  )}
                  {!ui.at && <p className="text-xs text-ink-3">Summarises what every source documents within the radius, and what is unknown.</p>}
                </section>
              )}
    
    
              <LayerSection ui={ui} enabled={enabled} available={available} toggle={toggleLayer} setPathColor={(m) => update({ pathColor: m })} />
    
              <p className="border-t border-rule pt-3 text-xs text-ink-3">
                AccessMap shows what sources document. It is not a navigation aid and does not certify that any place is accessible. Unknown means no source records it.
              </p>
            </div>
          </>
        }
        map={
          <div className="relative h-full w-full">
            <ExploreMap
              regions={index.regions}
              region={region}
              data={layers}
              pmrGeoJson={pmrGeoJson}
              enabled={enabled}
              pathColorMode={ui.pathColor}
              selection={ui.sel}
              circles={circles}
              clickMode={clickMode === "inspect" ? "inspect" : "place"}
              onSelect={(sel) => update({ sel })}
              onPlace={(p) => {
                const r = regionContaining(index, p[0], p[1]);
                if (!r && inLive(p)) {
                  if (clickMode === "a") update({ at: p });
                  else if (clickMode === "b") update({ vs: p });
                  setClickMode("inspect");
                  return;
                }
                if (!r) {
                  setNotice(liveCenter ? `That spot is outside the ${LIVE_RADIUS_M} m live area.` : "That spot is outside the curated regions.");
                  return;
                }
                if (clickMode === "a") update({ region: r.id, at: p, vs: r.id === ui.region ? ui.vs : null, dest: null, destName: null });
                else if (clickMode === "b") {
                  if (r.id !== ui.region) setNotice("Comparisons use one region's data; pick a spot in the same region.");
                  else update({ vs: p });
                }
                setClickMode("inspect");
              }}
              onRegionClick={(id) => selectRegion(id)}
              onMoveEnd={(c) => (viewCenter.current = c)}
              flyTo={flyTo ?? (region && !ui.at ? { center: region.center, bounds: bboxBounds(region.bbox), key: 0 } : null)}
            />
            {status === "loading" && (
              <p role="status" className="absolute left-3 top-3 rounded-md bg-surface/95 px-3 py-1.5 text-sm shadow">
                {region ? `Loading ${region.city} data…` : "Loading OpenStreetMap data…"}
              </p>
            )}
            {status === "error" && (
              <p role="alert" className="absolute left-3 top-3 rounded-md bg-fails-soft px-3 py-1.5 text-sm text-fails shadow">
                Some layers failed to load. Reload to retry.
              </p>
            )}
            {ui.tour !== null && <TourCard step={ui.tour} ctx={{ region, analysis: analysisA }} onStep={goToStep} onExit={() => update({ tour: null })} />}
            {clickMode !== "inspect" && (
              <p role="status" className="absolute inset-x-0 top-3 mx-auto w-fit rounded-md bg-ink px-3 py-1.5 text-sm text-white shadow">
                Click the map to place {clickMode === "a" ? "the area" : "the comparison area"} · Esc to cancel
              </p>
            )}
          </div>
        }
      />
      <EscapeHandler active={clickMode !== "inspect"} onEscape={() => setClickMode("inspect")} />
    </>
  );
}

function EscapeHandler({ active, onEscape }: { active: boolean; onEscape: () => void }) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onEscape();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [active, onEscape]);
  return null;
}

function RegionSection({ index, region, onSelect, status }: { index: RegionsIndex; region: RegionMeta | null; onSelect: (id: string | null) => void; status: string }) {
  return (
    <section aria-labelledby="region-h" className="space-y-2">
      <div className="flex items-center gap-2">
        <h2 id="region-h" className="text-sm font-bold uppercase tracking-wide text-ink-3">
          Region
        </h2>
        <select
          aria-labelledby="region-h"
          className="ml-auto max-w-[70%] rounded-md border border-rule-strong bg-surface px-2 py-1.5 text-sm"
          value={region?.id ?? ""}
          onChange={(e) => onSelect(e.target.value || null)}
        >
          <option value="">Choose a region…</option>
          {index.regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.city}: {r.name}
            </option>
          ))}
        </select>
      </div>
      {region ? (
        <div className="rounded-lg border border-rule bg-surface p-3 text-sm">
          <p className="text-ink-2">{region.notes}</p>
          <ul className="mt-2 space-y-1 text-xs text-ink-3">
            {region.sources.map((s) => (
              <li key={s}>
                <a className="font-bold text-ink-2 underline-offset-2 hover:underline" href={index.sources[s].url} target="_blank" rel="noreferrer">
                  {index.sources[s].name}
                </a>{" "}
                · {index.sources[s].licence}
              </li>
            ))}
          </ul>
          {region.coverage.osm_index !== null && (
            <p className="mt-2 text-xs text-ink-3">
              OSM documentation index for the region: <span className="font-bold text-ink">{Math.round(region.coverage.osm_index * 100)}%</span> ·{" "}
              {Math.round((region.coverage.crossings_kerb / Math.max(1, region.coverage.crossings)) * 100)}% of crossings have kerb information
              {status === "ready" ? "" : "…"}
            </p>
          )}
        </div>
      ) : (
        <ul className="grid gap-2">
          {index.regions.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onSelect(r.id)} className="w-full rounded-lg border border-rule bg-surface p-3 text-left hover:border-brand">
                <span className="block font-bold">
                  {r.city} <span className="font-normal text-ink-3">· {r.name}</span>
                </span>
                <span className="mt-0.5 block text-xs text-ink-3">
                  {r.sources.length} sources · {Math.round((r.coverage.crossings_kerb / Math.max(1, r.coverage.crossings)) * 100)}% of {r.coverage.crossings.toLocaleString("en-US")} crossings
                  have kerb information in OSM
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LayerSection({
  ui,
  enabled,
  available,
  toggle,
  setPathColor,
}: {
  ui: ExploreState;
  enabled: Set<LayerKey>;
  available: (k: LayerKey) => boolean;
  toggle: (k: LayerKey) => void;
  setPathColor: (m: ExploreState["pathColor"]) => void;
}) {
  const groups = [...new Set(LAYERS.map((l) => l.group))];
  return (
    <section aria-labelledby="layers-h" className="space-y-3">
      <h2 id="layers-h" className="text-sm font-bold uppercase tracking-wide text-ink-3">
        Layers
      </h2>
      {groups.map((g) => {
        const items = LAYERS.filter((l) => l.group === g && available(l.key));
        if (!items.length) return null;
        return (
          <fieldset key={g} className="space-y-2">
            <legend className="text-xs font-bold text-ink-2">{g}</legend>
            {items.map((l) => {
              const on = enabled.has(l.key);
              const legend = l.key === "paths" ? pathLegend(ui.pathColor) : LEGENDS[l.key];
              return (
                <div key={l.key} className="border-t border-rule py-2.5 first-of-type:border-t-0">
                  <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0b4f57]" checked={on} onChange={() => toggle(l.key)} />
                    <span>
                      <span className="font-bold">{l.label}</span>
                      <span className="block text-xs text-ink-3">{l.description}</span>
                    </span>
                  </label>
                  {on && l.key === "paths" && (
                    <div role="radiogroup" aria-label="Colour paths by" className="mt-2 flex flex-wrap gap-1">
                      {PATH_COLOR_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          role="radio"
                          aria-checked={ui.pathColor === m.id}
                          onClick={() => setPathColor(m.id)}
                          className="rounded-full border border-rule-strong px-2.5 py-0.5 text-xs aria-checked:border-brand aria-checked:bg-brand aria-checked:text-white"
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {on && legend && <Legend items={legend} />}
                </div>
              );
            })}
          </fieldset>
        );
      })}
    </section>
  );
}

function Comparison({ a, b }: { a: ReturnType<typeof analyzeArea>; b: ReturnType<typeof analyzeArea> }) {
  const rows = compareShares(a, b);
  const fmt = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
  const k = (x: ReturnType<typeof analyzeArea>, key: string) => x.crossings.kerbStatus[key] ?? 0;
  const facts: Array<[string, (x: ReturnType<typeof analyzeArea>) => string]> = [
    ["Crossings mapped", (x) => String(x.crossings.total)],
    ["…step-free documented", (x) => String(k(x, "step_free"))],
    ["…raised kerb documented", (x) => String(k(x, "raised"))],
    ["Stairways mapped", (x) => String(x.steps.count)],
    ["Point barriers", (x) => String(x.barriers.count)],
    ...(a.ps ? ([["Problems labelled (Project Sidewalk)", (x: ReturnType<typeof analyzeArea>) => String(["NoCurbRamp", "Obstacle", "SurfaceProblem", "NoSidewalk"].reduce((s, t) => s + (x.ps?.labels[t] ?? 0), 0))]] as Array<[string, (x: ReturnType<typeof analyzeArea>) => string]>) : []),
    ...(a.ramps ? ([["Corners without a ramp (city)", (x: ReturnType<typeof analyzeArea>) => String(x.ramps?.presence.missing ?? 0)]] as Array<[string, (x: ReturnType<typeof analyzeArea>) => string]>) : []),
  ];
  return (
    <section aria-labelledby="cmp-h" className="space-y-2">
      <h3 id="cmp-h" className="text-sm font-bold uppercase tracking-wide text-ink-3">
        Comparison ({a.radiusM} m radius)
      </h3>
      <div className="overflow-x-auto rounded-lg border border-rule bg-surface" tabIndex={0}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-rule text-left text-xs text-ink-3">
              <th scope="col" className="px-3 py-2 font-normal">
                Measure
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold text-brand">
                Area A
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold text-[#6b5b95]">
                Area B
              </th>
            </tr>
          </thead>
          <tbody>
            {facts.map(([label, f]) => (
              <tr key={label} className="border-b border-rule/60">
                <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink-2">
                  {label}
                </th>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums">{f(a)}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums">{f(b)}</td>
              </tr>
            ))}
            {rows.map((r) => (
              <tr key={r.key} className="border-b border-rule/60 last:border-0">
                <th scope="row" className="px-3 py-1.5 text-left font-normal text-ink-2">
                  {r.label}
                </th>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums">{fmt(r.a)}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums">{fmt(r.b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-ink-3">More documentation is not better infrastructure: these are counts of what sources record, including recorded barriers.</p>
      <details className="rounded-md border border-rule bg-surface p-3">
        <summary className="cursor-pointer text-sm font-bold">Full summaries</summary>
        <div className="mt-3 space-y-6">
          <AreaReport a={a} title="Area A" />
          <AreaReport a={b} title="Area B" />
        </div>
      </details>
    </section>
  );
}

function LiveSection({ center, status, message, counts }: { center: [number, number]; status: string; message?: string; counts: LoadedLayers }) {
  const pts = counts.osm_points?.props ?? [];
  const crossings = pts.filter((p) => p.kind === "crossing").length;
  return (
    <section aria-labelledby="live-h" className="rounded-lg border border-rule bg-surface p-3 text-sm">
      <h2 id="live-h" className="font-bold">
        Live OpenStreetMap data
      </h2>
      <p className="mt-1 text-xs text-ink-3">
        {LIVE_RADIUS_M} m around {center[1].toFixed(5)}, {center[0].toFixed(5)} · fetched from the Overpass API · © OpenStreetMap contributors (ODbL)
      </p>
      {status === "loading" && <p className="mt-2 text-ink-2">Querying OpenStreetMap… this can take up to a minute when servers are busy.</p>}
      {status === "error" && <p className="mt-2 text-fails">OpenStreetMap servers did not respond ({message}). Wait a moment and search again.</p>}
      {status === "ready" && (
        <p className="mt-2 text-ink-2">
          {(counts.osm_paths?.props.length ?? 0).toLocaleString("en-US")} paths, {crossings.toLocaleString("en-US")} crossings and{" "}
          {(pts.length - crossings).toLocaleString("en-US")} other features. Only OpenStreetMap is available here: there are no crowd audits or city
          records to cross-check it against.
        </p>
      )}
    </section>
  );
}

const TRANSIT = /^(public_transport=(station|platform|stop_position)|railway=(station|subway_entrance|halt|tram_stop)|highway=bus_stop)$/;

const STATION = /^(public_transport=station|railway=(station|subway_entrance|halt))$/;

/**
 * The transit stop someone would most likely arrive from: the nearest rail or subway station
 * within 800 m if there is one, otherwise the nearest stop 80-600 m away (closer stops are
 * effectively at the door). Names from OSM; null when none is mapped.
 */
function nearestTransit(points: DecodedLayer | undefined, lon: number, lat: number): { name: string; lon: number; lat: number; distanceM: number } | null {
  if (!points) return null;
  const pick = (re: RegExp, lo: number, hi: number) => {
    let best: { name: string; lon: number; lat: number; distanceM: number } | null = null;
    points.props.forEach((p, i) => {
      if (p.kind !== "place" || !p.name || typeof p.category !== "string" || !re.test(p.category)) return;
      const c = points.coords[i];
      const d = distanceM(lon, lat, c[0], c[1]);
      if (d < lo || d > hi) return;
      if (!best || d < best.distanceM) best = { name: p.name as string, lon: c[0], lat: c[1], distanceM: d };
    });
    return best as { name: string; lon: number; lat: number; distanceM: number } | null;
  };
  return pick(STATION, 50, 800) ?? pick(TRANSIT, 80, 600);
}
