/** URL state for /explore: shareable links to a region, layer set, selection and analysis. */

import { LAYERS, type LayerKey, type PathColorMode } from "./explore-layers";

export interface ExploreState {
  region: string | null;
  layers: LayerKey[];
  pathColor: PathColorMode;
  /** Selected feature: layer key + row index in that layer file. */
  sel: { layer: LayerKey; index: number } | null;
  /** Analysis circle centre (lon, lat) and radius in metres. */
  at: [number, number] | null;
  radius: number;
  /** Second circle for comparison. */
  vs: [number, number] | null;
  /** Live OpenStreetMap mode: centre of the fetched area (outside curated regions). */
  live: [number, number] | null;
  /** Destination id (lib/destinations) that the analysis circle is centred on. */
  dest: string | null;
  /** Name of a place picked from search, shown as the analysis destination. */
  destName: string | null;
  /** Guided tour step (0-based) or null. */
  tour: number | null;
  /** One-shot search query handed over from another page (not re-serialised). */
  q: string | null;
}

export const RADII = [150, 300, 500, 800] as const;

export const DEFAULT_EXPLORE: ExploreState = {
  region: null,
  layers: LAYERS.filter((l) => l.defaultOn).map((l) => l.key),
  pathColor: "kind",
  sel: null,
  at: null,
  radius: 300,
  vs: null,
  live: null,
  dest: null,
  destName: null,
  tour: null,
  q: null,
};

const LAYER_KEYS = new Set<string>(LAYERS.map((l) => l.key));
const COLOR_MODES = new Set<string>(["kind", "surface", "documented"]);

function point(v: string | null): [number, number] | null {
  if (!v) return null;
  const [a, b] = v.split(",").map(Number);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 180 && Math.abs(b) <= 90 ? [a, b] : null;
}

export function parseExploreState(search: string): ExploreState {
  const q = new URLSearchParams(search);
  const s: ExploreState = { ...DEFAULT_EXPLORE, layers: [...DEFAULT_EXPLORE.layers] };
  const region = q.get("region");
  if (region && /^[a-z0-9-]{1,60}$/.test(region)) s.region = region;
  const layers = q.get("layers");
  if (layers !== null) s.layers = layers.split(",").filter((k): k is LayerKey => LAYER_KEYS.has(k));
  const pc = q.get("paths");
  if (pc && COLOR_MODES.has(pc)) s.pathColor = pc as PathColorMode;
  const sel = q.get("sel");
  if (sel) {
    const [layer, idx] = sel.split(":");
    const index = Number(idx);
    if (LAYER_KEYS.has(layer) && Number.isInteger(index) && index >= 0) s.sel = { layer: layer as LayerKey, index };
  }
  s.at = point(q.get("at"));
  s.vs = s.at ? point(q.get("vs")) : null;
  s.live = s.region ? null : point(q.get("live"));
  const dest = q.get("dest");
  if (dest && /^[a-z0-9-]{1,60}$/.test(dest) && s.at) s.dest = dest;
  const dn = q.get("dn");
  if (dn && s.at) s.destName = dn.replace(/[<>]/g, "").slice(0, 80);
  const query = q.get("q");
  if (query) s.q = query.replace(/[<>]/g, "").slice(0, 120);
  const tour = q.get("tour");
  if (tour !== null) s.tour = Math.max(0, Math.min(20, (Number(tour) || 1) - 1));
  const r = Number(q.get("r"));
  if ((RADII as readonly number[]).includes(r)) s.radius = r;
  return s;
}

const fmt = (p: [number, number]) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;

export function serializeExploreState(s: ExploreState): string {
  const q = new URLSearchParams();
  if (s.region) q.set("region", s.region);
  const defaults = DEFAULT_EXPLORE.layers.join(",");
  const layers = [...s.layers].sort((a, b) => LAYERS.findIndex((l) => l.key === a) - LAYERS.findIndex((l) => l.key === b)).join(",");
  if (layers !== defaults) q.set("layers", layers);
  if (s.pathColor !== "kind") q.set("paths", s.pathColor);
  if (s.sel) q.set("sel", `${s.sel.layer}:${s.sel.index}`);
  if (s.at) q.set("at", fmt(s.at));
  if (s.at && s.vs) q.set("vs", fmt(s.vs));
  if (s.at && s.radius !== DEFAULT_EXPLORE.radius) q.set("r", String(s.radius));
  if (s.live && !s.region) q.set("live", fmt(s.live));
  if (s.dest && s.at) q.set("dest", s.dest);
  if (s.destName && s.at && !s.dest) q.set("dn", s.destName);
  if (s.tour !== null) q.set("tour", String(s.tour + 1));
  const str = q.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
  return str ? `?${str}` : "";
}
