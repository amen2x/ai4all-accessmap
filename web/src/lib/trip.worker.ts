/// <reference lib="webworker" />
/**
 * Trip planning off the main thread. The worker keeps each region's graph (fetched once) and
 * answers {id, region, a, b, prefs} with a fast partial {id, result, partial: true}, then
 * {id, result}, or {id, error}.
 */
import { loadGraph } from "./routing";
import { planTrip } from "./trip";
import type { MobilityPrefs } from "./preferences";

export type WorkerRequest = TripRequest | { warm: string };

export interface TripRequest {
  id: number;
  region: string;
  a: [number, number];
  b: [number, number];
  prefs: MobilityPrefs;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
ctx.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  if ("warm" in e.data) {
    loadGraph(e.data.warm).catch(() => {});
    return;
  }
  const { id, region, a, b, prefs } = e.data;
  try {
    const g = await loadGraph(region);
    // Fast searches first so paths appear at once; the slower trade-off search completes the list.
    ctx.postMessage({ id, result: planTrip(g, a, b, prefs, { front: false }), partial: true });
    ctx.postMessage({ id, result: planTrip(g, a, b, prefs) });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
