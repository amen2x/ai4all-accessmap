"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { Skeleton } from "@/components/ui";
import { destinationById } from "@/lib/destinations";
import { paretoPaths, paretoRoute, type ParetoResult } from "@/lib/pareto";
import { displayFront } from "@/lib/pareto-display";
import { loadGraph, PROFILES, routeCoords, routeMetrics, shortestPath, snapAllowed, type Graph, type Profile, type Route, type RouteMetrics } from "@/lib/routing";

import { ElevationProfile } from "./elevation-profile";
import { GRADE_BINS, JourneyMap, type JourneyRouteLine } from "./journey-map";
import { describePath, TradeoffsChart } from "./tradeoffs";

interface Preset {
  id: string;
  region: string;
  label: string;
  a: { name: string; lon: number; lat: number };
  b: { name: string; lon: number; lat: number };
}

const d = (id: string) => {
  const x = destinationById(id)!;
  return { name: x.name, lon: x.lon, lat: x.lat };
};

/** Real places (OSM gazetteer). */
const PRESETS: Preset[] = [
  { id: "sea-student-park", region: "seattle-capitol-hill", label: "First Hill Student Center → Thomas Street Mini Park", a: { name: "Student Center", lon: -122.318192, lat: 47.608382 }, b: { name: "Thomas Street Mini Park", lon: -122.326257, lat: 47.621033 } },
  { id: "sea-clinic-toollibrary", region: "seattle-capitol-hill", label: "First Hill clinic → Capitol Hill Tool Library", a: { name: "MTI Physical Therapy", lon: -122.316488, lat: 47.606479 }, b: { name: "Capitol Hill Tool Library", lon: -122.326112, lat: 47.614645 } },
  { id: "sea-library-hospital", region: "seattle-capitol-hill", label: "Capitol Hill library → First Hill hospital", a: d("capitol-hill-library"), b: d("swedish-first-hill") },
  { id: "sea-college-hospital", region: "seattle-capitol-hill", label: "Seattle Central College → First Hill hospital", a: d("seattle-central-college"), b: d("swedish-first-hill") },
  { id: "dc-metro-convention", region: "washington-dc-downtown", label: "Metro Center → Convention Center", a: d("metro-center"), b: d("convention-center") },
  { id: "dc-library-shaw", region: "washington-dc-downtown", label: "MLK Library → Shaw Library", a: d("mlk-library"), b: { name: "Watha T. Daniel-Shaw Library", lon: -77.02248, lat: 38.91237 } },
  { id: "nyc-museum-library", region: "nyc-lower-east-side", label: "Tenement Museum → Chatham Square Library", a: d("tenement-museum"), b: d("chatham-square-library") },
  { id: "ams-uva-metro", region: "amsterdam-centrum", label: "University library → Nieuwmarkt metro", a: d("uva-library"), b: d("nieuwmarkt-metro") },
  { id: "ams-metro-rembrandt", region: "amsterdam-centrum", label: "Nieuwmarkt metro → Rembrandthuis", a: d("nieuwmarkt-metro"), b: d("rembrandthuis") },
];

const REGION_NAME: Record<string, string> = {
  "seattle-capitol-hill": "Seattle · Capitol Hill",
  "washington-dc-downtown": "Washington, DC · Downtown",
  "amsterdam-centrum": "Amsterdam · Nieuwmarkt",
  "amsterdam-osdorp": "Amsterdam · Osdorp",
  "nyc-lower-east-side": "New York · Lower East Side",
};
const OFFSET: Record<Profile, number> = { shortest: -4.5, gentle: -1.5, step_free: 1.5, documented: 4.5 };

interface State {
  region: string;
  a: [number, number];
  b: [number, number];
  aName: string | null;
  bName: string | null;
  sel: Profile;
  hills: boolean;
  terrain: boolean;
}

const pt = (v: string | null): [number, number] | null => {
  if (!v) return null;
  const [x, y] = v.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
};

/** Place names passed in the URL are plain text, length-limited. */
const label = (v: string | null) => (v ? v.replace(/[<>]/g, "").slice(0, 80) : null);

function initialState(): State {
  const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const preset = PRESETS.find((p) => p.id === q.get("preset")) ?? PRESETS[0];
  const region = q.get("region") && REGION_NAME[q.get("region")!] ? q.get("region")! : preset.region;
  const a = pt(q.get("a"));
  const b = pt(q.get("b"));
  const usePreset = !(a && b) || region !== preset.region ? PRESETS.find((p) => p.region === region) ?? preset : preset;
  const sel = (PROFILES.find((p) => p.id === q.get("p"))?.id ?? "step_free") as Profile;
  return {
    region,
    a: a && b ? a : [usePreset.a.lon, usePreset.a.lat],
    b: a && b ? b : [usePreset.b.lon, usePreset.b.lat],
    aName: a && b ? label(q.get("an")) : usePreset.a.name,
    bName: a && b ? label(q.get("bn")) : usePreset.b.name,
    sel,
    hills: q.get("hills") === "1",
    terrain: q.get("three") === "1",
  };
}

const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);
const fmtMin = (m: number) => `${Math.max(1, Math.round(m / 1.2 / 60))} min`;

export function JourneyApp() {
  const [s, setS] = useState<State | null>(null);
  const [graph, setGraph] = useState<{ region: string; g: Graph } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clickMode, setClickMode] = useState<"a" | "b" | null>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  /** Selected non-dominated path, tied to the trip it was chosen for. */
  const [alt, setAlt] = useState<{ key: string; i: number } | null>(null);

  // URL state is read on the client only (static page).
  useEffect(() => {
    queueMicrotask(() => setS(initialState()));
  }, []);

  useEffect(() => {
    if (!s) return;
    const q = new URLSearchParams({ region: s.region, a: `${s.a[0].toFixed(5)},${s.a[1].toFixed(5)}`, b: `${s.b[0].toFixed(5)},${s.b[1].toFixed(5)}`, p: s.sel });
    if (s.aName) q.set("an", s.aName);
    if (s.bName) q.set("bn", s.bName);
    if (s.hills) q.set("hills", "1");
    if (s.terrain) q.set("three", "1");
    window.history.replaceState(null, "", `/journey?${q.toString().replace(/%2C/g, ",")}`);
  }, [s]);

  const region = s?.region;
  useEffect(() => {
    if (!region) return;
    let cancelled = false;
    loadGraph(region)
      .then((g) => !cancelled && setGraph({ region, g }))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [region]);

  const g = graph && s && graph.region === s.region ? graph.g : null;

  const results = useMemo(() => {
    if (!g || !s) return null;
    const out: Array<{ profile: Profile; route: Route | null; metrics: RouteMetrics | null }> = [];
    for (const p of PROFILES) {
      const o = snapAllowed(g, s.a[0], s.a[1], p.id);
      const t = snapAllowed(g, s.b[0], s.b[1], p.id);
      const route = o >= 0 && t >= 0 ? shortestPath(g, o, t, p.id) : null;
      out.push({ profile: p.id, route, metrics: route ? routeMetrics(g, route) : null });
    }
    return out;
  }, [g, s]);

  // Pareto front over all walkable ways (barriers and unknowns are counted, not forbidden).
  const tripKey = s ? `${s.region}|${s.a.join()}|${s.b.join()}` : "";
  const front = useMemo<(ParetoResult & { shown: number[] }) | null>(() => {
    if (!g || !s) return null;
    const o = snapAllowed(g, s.a[0], s.a[1], "shortest");
    const t = snapAllowed(g, s.b[0], s.b[1], "shortest");
    if (o < 0 || t < 0 || o === t) return null;
    const res = paretoPaths(g, o, t, { maxSettled: 300_000 });
    return { ...res, shown: displayFront(res.paths) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- depends on the trip only, not on the selected profile
  }, [g, tripKey]);

  if (!s) return <Skeleton className="h-[calc(100dvh-3.5rem)] rounded-none" />;

  const set = (patch: Partial<State>) => setS((x) => (x ? { ...x, ...patch } : x));
  const shortest = results?.find((r) => r.profile === "shortest")?.metrics ?? null;
  const altIdx = alt && alt.key === tripKey && front && alt.i < front.paths.length ? alt.i : null;
  const altPath = altIdx !== null ? front!.paths[altIdx] : null;
  const selected = results?.find((r) => r.profile === s.sel);
  const lines: JourneyRouteLine[] =
    g && results
      ? results
          .filter((r) => r.route)
          .map((r) => ({ id: r.profile, color: PROFILES.find((p) => p.id === r.profile)!.color, offset: OFFSET[r.profile], coords: routeCoords(g, r.route!), selected: !altPath && r.profile === s.sel }))
      : [];
  if (g && altPath) lines.push({ id: "alt", color: "#14201c", offset: 0, coords: routeCoords(g, paretoRoute(altPath)), selected: true });
  const profileRoute = altPath ? paretoRoute(altPath) : selected?.route;
  const profileLabel = altPath ? "Chosen trade-off" : PROFILES.find((p) => p.id === s.sel)!.label;
  const profileColor = altPath ? "#14201c" : PROFILES.find((p) => p.id === s.sel)!.color;

  const fitKey = `${s.region}|${s.a.join()}|${s.b.join()}`;
  const stepFree = results?.find((r) => r.profile === "step_free")?.metrics;
  const documented = results?.find((r) => r.profile === "documented");

  return (
    <AppShell
      label="Journey controls and results"
      mode="journey"
      region={s.region}
      panel={
        <>
          <div className="space-y-5 p-4">
            <header className="space-y-1">
              <p className="text-sm font-bold tracking-wide text-brand uppercase">Same destination, different journey</p>
              <h1 className="text-2xl leading-tight font-bold">Which way would you go?</h1>
              <p className="text-sm text-ink-2">
                Four ways to weigh the same trip on real sidewalks. These are comparisons of what is documented, not directions: conditions on the
                ground may differ, and unknown kerbs are only estimated as a cost.
              </p>
            </header>
  
            <section aria-labelledby="trip-h" className="space-y-2">
              <h2 id="trip-h" className="sr-only">
                Trip
              </h2>
              <label className="block text-sm">
                <span className="font-bold">Example trip</span>
                <select
                  className="mt-1 w-full rounded-md border border-rule-strong bg-surface px-2 py-2"
                  value={PRESETS.find((p) => p.region === s.region && p.a.lon === s.a[0] && p.b.lon === s.b[0])?.id ?? ""}
                  onChange={(e) => {
                    const p = PRESETS.find((x) => x.id === e.target.value);
                    if (p) set({ region: p.region, a: [p.a.lon, p.a.lat], b: [p.b.lon, p.b.lat], aName: p.a.name, bName: p.b.name });
                  }}
                >
                  <option value="">Custom trip</option>
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {(REGION_NAME[p.region] ?? p.region).split(" · ")[0]}: {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <button
                  type="button"
                  aria-pressed={clickMode === "a"}
                  onClick={() => setClickMode((m) => (m === "a" ? null : "a"))}
                  className="flex items-center gap-2 rounded-md border border-rule-strong bg-surface px-3 py-2 text-left aria-pressed:border-ink aria-pressed:bg-sunken"
                >
                  <span className="h-3 w-3 shrink-0 rounded-full bg-ink" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs text-ink-3">{clickMode === "a" ? "Click the map…" : "Start"}</span>
                    <span className="block truncate font-bold">{s.aName ?? "Point on map"}</span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={clickMode === "b"}
                  onClick={() => setClickMode((m) => (m === "b" ? null : "b"))}
                  className="flex items-center gap-2 rounded-md border border-rule-strong bg-surface px-3 py-2 text-left aria-pressed:border-ink aria-pressed:bg-sunken"
                >
                  <span className="h-3 w-3 shrink-0 rounded-full border-[3px] border-ink bg-white" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-xs text-ink-3">{clickMode === "b" ? "Click the map…" : "Destination"}</span>
                    <span className="block truncate font-bold">{s.bName ?? "Point on map"}</span>
                  </span>
                </button>
              </div>
              <button type="button" className="text-sm text-ink-3 underline" onClick={() => set({ a: s.b, b: s.a, aName: s.bName, bName: s.aName })}>
                Swap start and destination
              </button>
            </section>
  
            <section aria-labelledby="routes-h" className="space-y-2">
              <h2 id="routes-h" className="text-sm font-bold tracking-wide text-ink-3 uppercase">
                Compare
              </h2>
              {error && <p className="text-sm text-fails">The pedestrian network could not load ({error}).</p>}
              {!results && !error && <Skeleton className="h-64" />}
              {results && (
                <div className="space-y-2" role="radiogroup" aria-label="Highlight a journey">
                  {results.map((r) => {
                    const p = PROFILES.find((x) => x.id === r.profile)!;
                    const m = r.metrics;
                    const extra = m && shortest ? m.length_m - shortest.length_m : 0;
                    const on = !altPath && s.sel === r.profile;
                    return (
                      <div key={r.profile}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => {
                            set({ sel: r.profile });
                            setAlt(null);
                          }}
                          className="w-full rounded-xl border bg-surface p-3 text-left transition-shadow aria-checked:shadow-[0_0_0_2px_var(--color-ink)]"
                          style={{ borderColor: on ? p.color : undefined }}
                        >
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 w-6 rounded-full" style={{ background: p.color }} aria-hidden="true" />
                            <span className="font-bold">{p.label}</span>
                            {m && (
                              <span className="ml-auto font-mono text-sm tabular-nums">
                                {fmtM(m.length_m)} <span className="text-ink-3">· {fmtMin(m.length_m)}</span>
                              </span>
                            )}
                          </span>
                          {m ? (
                            <span className="mt-2 grid grid-cols-3 gap-x-2 gap-y-1 text-xs text-ink-2">
                              <span>
                                <span className="block font-mono text-sm text-ink tabular-nums">{extra > 1 ? `+${fmtM(extra)}` : "—"}</span>vs shortest
                              </span>
                              <span>
                                <span className="block font-mono text-sm text-ink tabular-nums">↑ {Math.round(m.climb_m)} m</span>climbing
                              </span>
                              <span>
                                <span className="block font-mono text-sm text-ink tabular-nums">{m.max_grade === null ? "–" : `${Math.round(m.max_grade * 100)}%`}</span>
                                steepest
                              </span>
                              <span className={m.steps_count ? "text-fails" : ""}>
                                <span className="block font-mono text-sm tabular-nums">{m.steps_count}</span>stair segments
                              </span>
                              <span className={m.raised_kerbs ? "text-fails" : ""}>
                                <span className="block font-mono text-sm tabular-nums">{m.raised_kerbs}</span>raised kerbs
                              </span>
                              <span>
                                <span className="block font-mono text-sm text-ink tabular-nums">{m.unknown_crossings}</span>unknown crossings
                              </span>
                            </span>
                          ) : (
                            <span className="mt-1 block text-sm text-ink-2">
                              No complete path exists under this profile. {r.profile === "documented" ? "Somewhere between here and there, every way includes a crossing whose kerbs nobody has recorded, or a street without mapped sidewalks." : "The documented barriers cut every way through."}
                            </span>
                          )}
                          <span className="mt-1.5 block text-xs text-ink-3">{p.description}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {results && shortest && stepFree && (
                <p className="rounded-md bg-sunken p-3 text-sm text-ink-2" aria-live="polite">
                  {stepFree.length_m - shortest.length_m > 5
                    ? `Avoiding steps and raised kerbs adds ${fmtM(stepFree.length_m - shortest.length_m)} (${Math.round(((stepFree.length_m - shortest.length_m) / shortest.length_m) * 100)}%) to this trip.`
                    : "Here the step-free journey is as short as the shortest one."}{" "}
                  {documented && !documented.route
                    ? "No route can be made from documented step-free infrastructure alone: the gaps in the data decide the journey."
                    : documented?.metrics
                      ? `Using only documented step-free crossings, it is ${fmtM(documented.metrics.length_m)}.`
                      : ""}
                </p>
              )}
            </section>
  
            {front && front.shown.length > 1 && (
              <section aria-labelledby="trade-h" className="space-y-2">
                <h2 id="trade-h" className="text-sm font-bold tracking-wide text-ink-3 uppercase">
                  Every trade-off · {front.shown.length} paths
                </h2>
                <p className="text-sm text-ink-2">
                  Among the paths found, none is matched or beaten by another on all four counts at once: distance, climbing, documented steps or
                  raised kerbs, and crossings nobody has recorded. Which one is best depends on who is walking. Pick one to see it.
                </p>
                <TradeoffsChart paths={front.paths} shown={front.shown} selected={altIdx} onSelect={(i) => setAlt(i === null ? null : { key: tripKey, i })} />
                {altPath && (
                  <p className="text-sm text-ink-2" aria-live="polite">
                    Showing: {describePath(altPath)}.
                  </p>
                )}
                <p className="text-xs text-ink-3">
                  Approximate: only paths up to 1.5× the shortest are searched and at most 8 options are kept per junction, so some trade-offs are
                  missed and a path shown here can be beaten by one the search did not keep. Paths within 10 m (or 1%) of distance and 1 m of climb
                  of a path with no more barriers or unknowns are merged into it.{" "}
                  <Link href="/methodology#paths" className="underline">
                    How this is computed
                  </Link>
                </p>
              </section>
            )}

            {front && front.shown.length === 1 && (
              <p className="rounded-md bg-sunken p-3 text-sm text-ink-2">
                <strong>No trade-off on this trip:</strong> among the paths searched, one is at least as good as the others on distance, climbing,
                documented barriers and unknowns alike.
              </p>
            )}

            {g && profileRoute && (
              <section aria-labelledby="elev-h" className="space-y-2">
                <h2 id="elev-h" className="text-sm font-bold tracking-wide text-ink-3 uppercase">
                  Elevation · {profileLabel}
                </h2>
                <ElevationProfile g={g} route={profileRoute} color={profileColor} label={profileLabel} onPoint={(pt) => setHover(pt ? [pt.lon, pt.lat] : null)} />
              </section>
            )}
  
            <section aria-labelledby="hills-h" className="space-y-2">
              <h2 id="hills-h" className="text-sm font-bold tracking-wide text-ink-3 uppercase">
                See the hills
              </h2>
              <div className="flex flex-wrap gap-2">
                <label className="flex items-center gap-2 rounded-md border border-rule-strong bg-surface px-3 py-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[#0b4f57]" checked={s.hills} onChange={(e) => set({ hills: e.target.checked })} />
                  Colour sidewalks by slope
                </label>
                <label className="flex items-center gap-2 rounded-md border border-rule-strong bg-surface px-3 py-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-[#0b4f57]" checked={s.terrain} onChange={(e) => set({ terrain: e.target.checked })} />
                  3D terrain
                </label>
              </div>
              {s.hills && (
                <ul className="space-y-1 text-xs text-ink-2">
                  {GRADE_BINS.map((b) => (
                    <li key={b.label} className="flex items-center gap-2">
                      <span className="h-1.5 w-6 rounded-full" style={{ background: b.color }} aria-hidden="true" />
                      {b.label}
                    </li>
                  ))}
                  <li className="pt-1 text-ink-3">
                    {g?.file.source.elevation.note ?? "Estimated from an elevation model."} US guidance for ramps allows at most 8.33%.
                  </li>
                </ul>
              )}
            </section>
  
            <p className="border-t border-rule pt-3 text-xs text-ink-3">
              Paths use OpenStreetMap sidewalks and crossings (© OpenStreetMap contributors) with kerb and step information; elevation from{" "}
              {g?.file.source.elevation.attribution ?? "public elevation models"}; 3D terrain view from AWS Terrain Tiles. Not a navigation aid. Walking times assume 1.2 m/s.{" "}
              <Link href="/methodology" className="underline">
                Method
              </Link>
            </p>
          </div>
        </>
      }
      map={
        <div className="relative h-full w-full">
          <JourneyMap
            g={g}
            routes={lines}
            a={s.a}
            b={s.b}
            hills={s.hills}
            terrain={s.terrain}
            clickMode={clickMode}
            fitKey={fitKey}
            hover={hover}
            onPick={(which, p) => {
              set(which === "a" ? { a: p, aName: null } : { b: p, bName: null });
              setClickMode(null);
            }}
          />
          {!g && !error && (
            <p role="status" className="absolute top-3 left-3 rounded-md bg-surface/95 px-3 py-1.5 text-sm shadow">
              Loading the pedestrian network…
            </p>
          )}
          {clickMode && (
            <p role="status" className="absolute inset-x-0 top-3 mx-auto w-fit rounded-md bg-ink px-3 py-1.5 text-sm text-white shadow">
              Click the map to set the {clickMode === "a" ? "start" : "destination"}
            </p>
          )}
        </div>
      }
    />
  );
}
