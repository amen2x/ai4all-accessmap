"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { loadLayer } from "@/lib/layers";
import {
  Gazetteer,
  gazetteerEntries,
  KIND_LABEL,
  parseCoordinates,
  searchWorld,
  type GazEntry,
  type LocationResult,
  type WorldResult,
} from "@/lib/location-search";
import { layerUrl, type RegionMeta } from "@/lib/regions";

export interface PickedLocation {
  lon: number;
  lat: number;
  label: string;
  bbox?: [number, number, number, number] | null;
  zoom?: number;
  /** Gazetteer kind for local results (place, street, poi, address). */
  kind?: string;
}

type Status = "idle" | "loading" | "ready" | "error";

/** Loads every region's gazetteer once; indexes are built lazily and memoised. */
function useGazetteers(regions: RegionMeta[], activeRegion: string | null, enabled: boolean) {
  const [entries, setEntries] = useState<GazEntry[] | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [attempt, setAttempt] = useState(0);
  const started = useRef(-1);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    // Start once per attempt; status changes must not cancel the in-flight load. Wait for the
    // region list: starting with none would report "ready" with an empty gazetteer, and a query
    // handed over in the URL would then run against nothing.
    if (!enabled || !regions.length || started.current === attempt) return;
    started.current = attempt;
    queueMicrotask(() => mounted.current && setStatus("loading"));
    Promise.all(regions.map((r) => loadLayer(layerUrl(r.id, "gazetteer")).then((l) => (l ? gazetteerEntries(l, r.id) : []))))
      .then((lists) => {
        if (!mounted.current) return;
        setEntries(lists.flat());
        setStatus("ready");
      })
      .catch(() => mounted.current && setStatus("error"));
  }, [enabled, regions, attempt]);

  const named = useMemo(() => (entries ? new Gazetteer(entries.filter((e) => e.kind !== "address")) : null), [entries]);
  const addressCache = useRef(new Map<string, Gazetteer>());
  const addresses = (regionId: string | null): Gazetteer | null => {
    if (!entries) return null;
    const key = regionId ?? "*";
    let g = addressCache.current.get(key);
    if (!g) {
      g = new Gazetteer(entries.filter((e) => e.kind === "address" && (!regionId || e.regionId === regionId)));
      addressCache.current.set(key, g);
    }
    return g;
  };
  return { status, named, addresses, activeRegion, retry: () => setAttempt((a) => a + 1) };
}

const MATCH_NOTE: Record<string, string | null> = {
  exact: null,
  strong: null,
  partial: null,
  different_number: "different house number",
};

export function SearchBox({
  regions,
  activeRegion,
  onPick,
  initialQuery = null,
}: {
  regions: RegionMeta[];
  activeRegion: string | null;
  onPick: (p: PickedLocation) => void;
  /** A query handed over in the URL (e.g. from the home page); run once when the gazetteer is ready. */
  initialQuery?: string | null;
}) {
  const [q, setQ] = useState(initialQuery ?? "");
  const ranInitial = useRef(false);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [world, setWorld] = useState<{ query: string; status: Status; results: WorldResult[] } | null>(null);
  const gaz = useGazetteers(regions, activeRegion, focused || q.length > 0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const coord = parseCoordinates(q);
  const results: LocationResult[] = useMemo(() => {
    if (!gaz.named || q.trim().length < 2 || coord) return [];
    const named = gaz.named.search(q, 6);
    const addr = /\d/.test(q) ? (gaz.addresses(activeRegion)?.search(q, 6) ?? []) : [];
    return [...addr, ...named].sort((a, b) => b.score - a.score).slice(0, 8);
  }, [gaz, q, coord, activeRegion]);

  const regionName = (id: string) => {
    const r = regions.find((x) => x.id === id);
    return r ? `${r.city} · ${r.name}` : id;
  };

  const pickLocal = (r: LocationResult) => {
    onPick({ lon: r.lon, lat: r.lat, label: r.name, zoom: r.kind === "place" ? 16 : 17.5, kind: r.kind });
    setQ(r.name);
    setFocused(false);
    setWorld(null);
  };

  const runWorld = () => {
    const query = q.trim();
    if (query.length < 3) return;
    setWorld({ query, status: "loading", results: [] });
    searchWorld(query)
      .then((res) => setWorld({ query, status: "ready", results: res }))
      .catch(() => setWorld({ query, status: "error", results: [] }));
  };

  // Run a handed-over query once: go straight to a confident match, otherwise show the suggestions.
  useEffect(() => {
    if (ranInitial.current || !initialQuery || gaz.status !== "ready") return;
    ranInitial.current = true;
    queueMicrotask(() => {
      if (coord) onPick({ lon: coord.lon, lat: coord.lat, label: `${coord.lat.toFixed(5)}, ${coord.lon.toFixed(5)}` });
      else if (results[0] && results[0].match !== "partial") pickLocal(results[0]);
      else {
        setFocused(true);
        inputRef.current?.focus();
      }
    });
  });

  const submit = () => {
    if (coord) {
      onPick({ lon: coord.lon, lat: coord.lat, label: `${coord.lat.toFixed(5)}, ${coord.lon.toFixed(5)}` });
      setFocused(false);
      return;
    }
    if (active >= 0 && results[active]) return pickLocal(results[active]);
    if (results[0] && results[0].match !== "partial") return pickLocal(results[0]);
    runWorld();
  };

  const open = focused && q.trim().length >= 2 && (coord !== null || results.length > 0 || gaz.status === "loading");

  return (
    <div className="relative">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="explore-search" className="sr-only">
          Search a place, street, address or coordinates
        </label>
        <div className="flex gap-2">
          <input
            ref={inputRef}
            id="explore-search"
            type="search"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            placeholder="Search a street, place, address or lat, lon"
            className="h-11 min-w-0 flex-1 rounded-md border border-rule-strong bg-surface px-3 text-[0.95rem] placeholder:text-ink-3"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(-1);
              setWorld(null);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => window.setTimeout(() => setFocused(false), 150)}
            onKeyDown={(e) => {
              if (!open) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(results.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(-1, i - 1));
              } else if (e.key === "Escape") {
                setFocused(false);
              }
            }}
          />
          <button type="submit" className="h-11 rounded-md bg-brand px-4 text-sm font-bold text-white hover:bg-brand-strong">
            Go
          </button>
        </div>
      </form>

      {open && (
        <ul id={listId} role="listbox" aria-label="Suggestions" className="absolute inset-x-0 top-12 z-30 max-h-80 overflow-auto rounded-md border border-rule-strong bg-surface py-1 shadow-lg">
          {coord && (
            <li role="option" id={`${listId}-coord`} aria-selected={false} className="cursor-pointer px-3 py-2 text-sm hover:bg-sunken" onMouseDown={(e) => e.preventDefault()} onClick={submit}>
              <span className="font-bold">Go to coordinates</span> {coord.lat.toFixed(5)}, {coord.lon.toFixed(5)}
            </li>
          )}
          {gaz.status === "loading" && !coord && <li className="px-3 py-2 text-sm text-ink-3">Loading place names…</li>}
          {results.map((r, i) => (
            <li
              key={`${r.regionId}-${r.kind}-${r.name}-${i}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className="cursor-pointer px-3 py-2 text-sm aria-selected:bg-brand-soft hover:bg-sunken"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickLocal(r)}
            >
              <span className="font-bold">{r.name}</span>
              {MATCH_NOTE[r.match] && <span className="ml-2 rounded-sm bg-fails-soft px-1 text-xs text-fails">{MATCH_NOTE[r.match]}</span>}
              <span className="block text-xs text-ink-3">
                {KIND_LABEL[r.kind]}
                {r.detail && r.kind !== "address" ? ` · ${r.detail.replace(/^[a-z_]+=/, "").replace(/_/g, " ")}` : r.detail ? ` · ${r.detail}` : ""} · {regionName(r.regionId)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {q.trim().length >= 3 && !coord && (
        <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-3">
          <span>Suggestions cover AccessMap&apos;s regions.</span>
          <button type="button" onClick={runWorld} className="font-bold text-brand underline underline-offset-2 hover:text-brand-strong">
            Search worldwide
          </button>
        </div>
      )}

      {world && (
        <div className="mt-2 rounded-md border border-rule bg-surface p-2 text-sm" aria-live="polite">
          {world.status === "loading" && <p className="text-ink-3">Searching OpenStreetMap Nominatim…</p>}
          {world.status === "error" && <p className="text-fails">Worldwide search is unavailable right now. Try again in a moment.</p>}
          {world.status === "ready" && world.results.length === 0 && <p className="text-ink-3">No places found for “{world.query}”.</p>}
          {world.results.length > 0 && (
            <ul className="space-y-1">
              {world.results.map((r) => (
                <li key={`${r.lat},${r.lon},${r.name}`}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1 text-left hover:bg-sunken"
                    onClick={() => {
                      onPick({ lon: r.lon, lat: r.lat, label: r.name.split(",")[0], bbox: r.bbox });
                      setWorld(null);
                    }}
                  >
                    {r.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[0.7rem] text-ink-3">
            Worldwide search by{" "}
            <a className="underline" href="https://nominatim.org" target="_blank" rel="noreferrer">
              Nominatim
            </a>
            , © OpenStreetMap contributors (ODbL).
          </p>
        </div>
      )}
      {gaz.status === "error" && (
        <p className="mt-1 text-xs text-fails">
          Place names failed to load.{" "}
          <button type="button" className="underline" onClick={gaz.retry}>
            Retry
          </button>
        </p>
      )}
    </div>
  );
}
