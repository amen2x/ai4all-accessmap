/**
 * Location search for the explorer.
 *
 * 1. Coordinates ("52.372, 4.900", "47°36'N 122°19'W") are parsed directly.
 * 2. A local gazetteer built from OpenStreetMap for the curated regions
 *    (places, streets, points of interest, addresses) is searched with the
 *    same hybrid trigram TF-IDF + BM25 + RRF engine validated in experiment R1.
 * 3. Anything else can be looked up worldwide with Nominatim, but only on an
 *    explicit request (Nominatim's usage policy forbids autocomplete), at most
 *    one request per second, with results cached for the session.
 */

import { BM25Index, normalize, reciprocalRankFusion, TrigramIndex, topK } from "./search";
import type { DecodedLayer } from "./layers";

export type GazKind = "place" | "street" | "poi" | "address";

export interface GazEntry {
  kind: GazKind;
  name: string;
  detail: string | null;
  lon: number;
  lat: number;
  regionId: string;
}

export type LocationMatch = "exact" | "strong" | "different_number" | "partial";

export interface LocationResult extends GazEntry {
  score: number;
  match: LocationMatch;
}

// ------------------------------------------------------------------ coordinates

const DMS = /(\d+(?:\.\d+)?)\s*°\s*(?:(\d+(?:\.\d+)?)\s*['′]\s*)?(?:(\d+(?:\.\d+)?)\s*["″]\s*)?([NSEW])/gi;

/**
 * Parse a coordinate pair. Accepts decimal "lat, lon" (or "lon, lat" when the
 * first value cannot be a latitude) and degree-minute-second with hemispheres.
 * Returns null for anything that is not unambiguously a coordinate.
 */
export function parseCoordinates(q: string): { lat: number; lon: number } | null {
  const s = q.trim();
  const dms = [...s.matchAll(DMS)];
  if (dms.length === 2) {
    let lat: number | null = null;
    let lon: number | null = null;
    for (const m of dms) {
      const v = Number(m[1]) + Number(m[2] ?? 0) / 60 + Number(m[3] ?? 0) / 3600;
      const h = m[4].toUpperCase();
      if (h === "N" || h === "S") lat = h === "S" ? -v : v;
      else lon = h === "W" ? -v : v;
    }
    return lat !== null && lon !== null && valid(lat, lon) ? { lat, lon } : null;
  }
  const m = s.match(/^\(?\s*([-+]?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*([-+]?\d{1,3}(?:\.\d+)?)\s*\)?$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  // Require a decimal point in at least one value so "12 34" is not a coordinate.
  if (!m[1].includes(".") && !m[2].includes(".")) return null;
  if (valid(a, b)) return { lat: a, lon: b };
  if (valid(b, a)) return { lat: b, lon: a };
  return null;
}

const valid = (lat: number, lon: number) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

// ------------------------------------------------------------------ gazetteer

export function gazetteerEntries(layer: DecodedLayer, regionId: string): GazEntry[] {
  return layer.props.map((p, i) => ({
    kind: p.kind as GazKind,
    name: p.name as string,
    detail: (p.detail as string | null) ?? null,
    lon: layer.coords[i][0],
    lat: layer.coords[i][1],
    regionId,
  }));
}

const KIND_PRIOR: Record<GazKind, number> = { place: 0.02, street: 0.015, poi: 0.01, address: 0 };
const numbers = (s: string): string[] => s.match(/\d+[a-z]?/g) ?? [];

/** Search text for an entry: name plus detail (postcode / category), normalised. */
/** Human words for an OSM category, so "library" or "subway" finds places by type. */
export function categoryWords(detail: string | null): string {
  if (!detail || !detail.includes("=")) return "";
  const [key, value] = detail.split("=");
  const extra: Record<string, string> = {
    subway_entrance: "subway metro station",
    station: "station transit",
    platform: "stop transit",
    bus_stop: "bus stop",
    hospital: "hospital medical",
    clinic: "clinic medical doctor",
    doctors: "doctor medical",
    pharmacy: "pharmacy drugstore",
    college: "college school",
    university: "university school",
    townhall: "town hall city hall",
    community_centre: "community centre center",
  };
  return `${value.replace(/_/g, " ")} ${extra[value] ?? ""} ${key === "public_transport" ? "transit" : ""}`.trim();
}

/** Search text for an entry: name plus postcode (addresses) or category words (places). */
const docText = (e: GazEntry) => `${e.name} ${e.kind === "address" && e.detail ? e.detail : e.kind === "poi" ? categoryWords(e.detail) : ""}`;

export class Gazetteer {
  private tri: TrigramIndex;
  private bm: BM25Index;
  private norm: string[];

  constructor(readonly entries: GazEntry[]) {
    const docs = entries.map(docText);
    this.tri = new TrigramIndex(docs);
    this.bm = new BM25Index(docs);
    this.norm = docs.map((d) => normalize(d));
  }

  search(query: string, k = 8): LocationResult[] {
    const qn = normalize(query);
    if (qn.length < 2) return [];
    const tri = this.tri.scores(query);
    const bm = this.bm.scores(query);
    const fused = reciprocalRankFusion([topK(tri, 60, 0), topK(bm, 60, 0)]);
    const qNums = numbers(qn);
    return [...fused.entries()]
      .map(([id, rrf]) => {
        const e = this.entries[id];
        const match = classify(qn, qNums, this.norm[id], e.kind, tri[id]);
        const penalty = match === "different_number" ? 0.02 : 0;
        return { ...e, score: rrf + KIND_PRIOR[e.kind] * tri[id] - penalty, match, id };
      })
      .sort((a, b) => b.score - a.score || a.id - b.id)
      .slice(0, k);
  }
}

function classify(qn: string, qNums: string[], dn: string, kind: GazKind, sim: number): LocationMatch {
  if (qn === dn.trim() || qn === normalize(dn)) return "exact";
  if (kind === "address" && qNums.length) {
    const dNums = numbers(dn);
    if (dNums.length && !qNums.some((n) => dNums.includes(n))) return "different_number";
  }
  return sim >= 0.6 ? "strong" : "partial";
}

export const KIND_LABEL: Record<GazKind, string> = {
  place: "Neighbourhood",
  street: "Street",
  poi: "Place",
  address: "Address",
};

// ------------------------------------------------------------------ Nominatim (explicit only)

export interface WorldResult {
  name: string;
  lat: number;
  lon: number;
  type: string;
  bbox: [number, number, number, number] | null; // w, s, e, n
}

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const worldCache = new Map<string, Promise<WorldResult[]>>();
let lastWorldCall = 0;

/** One request at a time, ≥1.1 s apart, cached per query. Call only on explicit user action. */
export function searchWorld(query: string): Promise<WorldResult[]> {
  const key = query.trim().toLowerCase();
  const hit = worldCache.get(key);
  if (hit) return hit;
  const wait = Math.max(0, lastWorldCall + 1100 - Date.now());
  const p = new Promise<void>((r) => setTimeout(r, wait))
    .then(() => {
      lastWorldCall = Date.now();
      const url = `${NOMINATIM}?${new URLSearchParams({ q: query, format: "jsonv2", limit: "5", addressdetails: "0" })}`;
      return fetch(url, { headers: { Accept: "application/json" } });
    })
    .then((r) => {
      if (!r.ok) throw new Error(`Nominatim HTTP ${r.status}`);
      return r.json() as Promise<Array<{ display_name: string; lat: string; lon: string; type: string; boundingbox?: string[] }>>;
    })
    .then((rows) =>
      rows.map((row) => ({
        name: row.display_name,
        lat: Number(row.lat),
        lon: Number(row.lon),
        type: row.type,
        bbox: row.boundingbox
          ? ([Number(row.boundingbox[2]), Number(row.boundingbox[0]), Number(row.boundingbox[3]), Number(row.boundingbox[1])] as [number, number, number, number])
          : null,
      })),
    );
  worldCache.set(key, p);
  p.catch(() => worldCache.delete(key));
  return p;
}
