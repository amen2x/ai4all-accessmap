"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

import type { AreaAnalysis } from "@/lib/analysis";
import type { LayerKey } from "@/lib/explore-layers";
import type { ExploreState } from "@/lib/explore-state";
import type { RegionMeta } from "@/lib/regions";

import findings from "../../../public/data/findings.json";
import evidenceSummary from "../../../public/data/evidence.json";
import networkSummary from "../../../public/data/network.json";
import surveySummary from "../../../public/data/survey.json";

/**
 * A short, user-paced guided tour through real places. Every number shown is
 * computed live from the loaded region data or read from generated files.
 */
export interface TourContext {
  region: RegionMeta | null;
  analysis: AreaAnalysis | null;
}

export interface TourStep {
  title: string;
  patch: Partial<ExploreState>;
  camera: { center: [number, number]; zoom?: number; bounds?: [[number, number], [number, number]] };
  body: (ctx: TourContext) => ReactNode;
}

const SEA = "seattle-capitol-hill";
const SCC: [number, number] = [-122.32172, 47.61616];
const L = (...k: LayerKey[]) => k;

type Pair = { id: string; kappa: number | null };
const seaPairs = ((findings.x1 as Record<string, { pairs?: Pair[] }>)[SEA]?.pairs ?? []) as Pair[];
const kappa = (id: string) => seaPairs.find((p) => p.id === id)?.kappa ?? null;
const agreeWord = (k: number | null) => (k === null ? "–" : k >= 0.6 ? "agree well" : k >= 0.4 ? "agree moderately" : k >= 0.2 ? "agree only fairly" : "barely agree");

const n = (x: number | undefined) => (x ?? 0).toLocaleString("en-US");
const km = (m: number | undefined) => (m === undefined ? "–" : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

const seaEvidence = (evidenceSummary.regions as Record<string, { locations: number; counts: Record<string, number> }>)[SEA];
const seaNetwork = (
  networkSummary.regions as Array<{ region: string; step_free: { components: number; largest_share: number; top_bridge_cut_m: number | null } }>
).find((r) => r.region === SEA)?.step_free;

export const TOUR: TourStep[] = [
  {
    title: "A street map, plus what is actually known",
    patch: { region: SEA, layers: L("paths", "crossings"), at: null, vs: null, sel: null, dest: null },
    camera: { center: [-122.3205, 47.6155], zoom: 15.8 },
    body: ({ region }) => {
      const k = (region?.counts.osm.crossing_kerb_status ?? {}) as Record<string, number>;
      return (
        <>
          This is Capitol Hill in Seattle. Every dot is a pedestrian crossing. <strong className="text-meets">Blue</strong>: the kerbs are documented
          as step-free. <strong className="text-fails">Orange</strong>: a raised kerb is documented. <strong>Hollow</strong>: nobody has recorded
          it. Here that is {n(k.undocumented)} of {n((k.step_free ?? 0) + (k.raised ?? 0) + (k.undocumented ?? 0) + (k.kerb_type_unknown ?? 0))}{" "}
          crossings.
        </>
      );
    },
  },
  {
    title: "The last 300 metres to a college",
    patch: { region: SEA, layers: L("paths", "crossings", "barriers", "entrances"), at: SCC, radius: 300, vs: null, sel: null, dest: "seattle-central-college" },
    camera: { center: SCC, zoom: 16.2 },
    body: ({ analysis: a }) =>
      a ? (
        <>
          Within 300 m of Seattle Central College: {n(a.crossings.total)} crossings, of which {n(a.crossings.kerbStatus.step_free)} are documented
          step-free, {n(a.crossings.kerbStatus.raised)} have a raised kerb and{" "}
          {n((a.crossings.kerbStatus.undocumented ?? 0) + (a.crossings.kerbStatus.kerb_type_unknown ?? 0))} are unknown. {n(a.steps.count)} stairways (OSM step
          segments) are mapped.{" "}
          {a.entrances.length
            ? `Of the ${a.entrances.length} entrances mapped near the centre, ${a.entrances.filter((e) => e.stepFree === true).length} are documented as step-free.`
            : "No entrances are mapped near the centre, so whether the door is step-free is unknown."}
        </>
      ) : (
        <>Loading the area around Seattle Central College…</>
      ),
  },
  {
    title: "Three sources, one corner: how sure are we?",
    patch: { region: SEA, layers: L("paths", "evidence"), at: null, sel: null, dest: null },
    camera: { center: [-122.3209, 47.6152], zoom: 16.8 },
    body: () => {
      const c = seaEvidence?.counts ?? {};
      return (
        <>
          Volunteer mappers, people labelling street photos (Project Sidewalk) and the city&apos;s own inventory all describe these corners. Of{" "}
          {n(seaEvidence?.locations)} corners here, {n(c.agreeing)} have sources that agree, {n(c.single)} rest on one source, {n(c.conflicting)}{" "}
          conflict and {n(c.outdated)} rely on old records; {n(c.unknown)} crossings have nothing recorded. Matched corner by corner, OpenStreetMap
          and Project Sidewalk {agreeWord(kappa("osm_vs_ps"))}. Fixed rules decide each status, with no invented confidence. Click a corner to see
          every source and its date.
        </>
      );
    },
  },
  {
    title: "Mapping the unknown",
    patch: { region: SEA, layers: L("coverage", "survey"), at: null, sel: null, dest: null },
    camera: { center: [-122.3175, 47.6175], zoom: 14.2 },
    body: () => {
      const sv = (surveySummary.regions as Record<string, { baseline_resolved_share: number; resolved_share_after_10: number | null; trips_routed: number }>)[SEA];
      return (
        <>
          Hexagons show how much of each area is documented. Purple circles go further: across {n(sv?.trips_routed)} sample trips between real
          places, only {Math.round((sv?.baseline_resolved_share ?? 0) * 100)}% avoid everything unknown. Checking the ten places marked here would
          raise that to {Math.round((sv?.resolved_share_after_10 ?? 0) * 100)}%. That is a simulation: surveying makes a place known, not
          accessible.{" "}
          <Link href="/survey?region=seattle-capitol-hill" className="font-bold text-brand underline underline-offset-2">
            Try a survey budget
          </Link>
          .
        </>
      );
    },
  },
  {
    title: "New York measured every ramp",
    patch: { region: "nyc-lower-east-side", layers: L("paths", "ramps"), at: [-73.99003, 40.71878], radius: 300, vs: null, sel: null, dest: "tenement-museum" },
    camera: { center: [-73.99003, 40.71878], zoom: 16.4 },
    body: ({ analysis: a }) =>
      a?.ramps && a.ramps.measured ? (
        <>
          Around the Tenement Museum, New York&apos;s transportation department measured {n(a.ramps.measured)} curb ramps from street imagery.{" "}
          {n(a.ramps.steep)} are steeper than the 8.33% guideline (ringed in orange) and {n(a.ramps.noWarning)} have no detectable warning surface.
          Click a ramp to see its slope, width and the lip at the gutter. The city stresses these are measurements, not compliance findings.
        </>
      ) : (
        <>Loading New York&apos;s ramp survey…</>
      ),
  },
  {
    title: "Same destination, different journey",
    patch: { region: SEA, layers: L("paths", "crossings"), at: null, sel: null, dest: null },
    camera: { center: [-122.3205, 47.6125], zoom: 15 },
    body: () => (
      <>
        The shortest walk, the gentlest climb and a route without steps can be three different paths, and some routes only exist if you trust
        unknown kerbs. The journey page also shows every trade-off between distance, climbing, barriers and unknowns.{" "}
        <Link href="/journey" className="font-bold text-brand underline underline-offset-2">
          Compare journeys on real sidewalks
        </Link>
        .
      </>
    ),
  },
  {
    title: "Where the step-free network hangs by a thread",
    patch: { region: SEA, layers: L("paths", "weak"), at: null, vs: null, sel: null, dest: null },
    camera: { center: [-122.3215, 47.6175], zoom: 14.4 },
    body: () => (
      <>
        Leave out steps and documented raised kerbs, and Capitol Hill&apos;s walkable network falls into {n(seaNetwork?.components)} pieces; the
        largest holds {Math.round((seaNetwork?.largest_share ?? 0) * 100)}% of it. Black dots are single links that hold the rest together: losing
        the most critical one would cut off {km(seaNetwork?.top_bridge_cut_m ?? undefined)}. Click a dot for details. Orange dots are steps or kerbs that cut the most
        network off. This is what OpenStreetMap documents, not a ground survey.
      </>
    ),
  },
  {
    title: "Your turn",
    patch: { layers: L("paths", "crossings"), at: null, sel: null, dest: null },
    camera: { center: [-122.3205, 47.6155], zoom: 15 },
    body: () => (
      <>
        Search a street or place, click anything on the map for details, or drop an area to analyse. Outside the five curated neighbourhoods,
        search any city and load what OpenStreetMap documents there.
      </>
    ),
  },
];

export function TourCard({
  step,
  ctx,
  onStep,
  onExit,
}: {
  step: number;
  ctx: TourContext;
  onStep: (i: number) => void;
  onExit: () => void;
}) {
  const s = TOUR[step];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  if (!s) return null;
  const last = step === TOUR.length - 1;
  return (
    <section
      aria-label="Guided tour"
      className="absolute inset-x-2 top-2 z-20 max-h-[34%] overflow-y-auto rounded-xl border border-ink/10 bg-surface/97 p-4 shadow-[0_12px_40px_-12px_rgba(20,32,28,0.45)] backdrop-blur lg:inset-x-auto lg:top-auto lg:bottom-8 lg:left-4 lg:max-h-none lg:w-[25rem]"
    >
      <div className="flex items-center gap-2 text-xs text-ink-3">
        <span className="font-bold tracking-wide text-brand uppercase">Tour</span>
        <span aria-hidden="true" className="flex gap-1">
          {TOUR.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === step ? "w-5 bg-brand" : "w-1.5 bg-rule-strong"}`} />
          ))}
        </span>
        <span className="sr-only">
          Step {step + 1} of {TOUR.length}
        </span>
        <button type="button" onClick={onExit} className="ml-auto rounded px-2 py-1 hover:bg-sunken">
          Exit tour
        </button>
      </div>
      <h2 ref={heading} tabIndex={-1} className="mt-2 text-lg leading-snug font-bold outline-none">
        {s.title}
      </h2>
      <p className="mt-1.5 text-[0.95rem] leading-relaxed text-ink-2" aria-live="polite">
        {s.body(ctx)}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStep(step - 1)}
          disabled={step === 0}
          className="rounded-full border border-rule-strong px-4 py-2 text-sm font-bold disabled:opacity-40"
        >
          Back
        </button>
        <button type="button" onClick={() => (last ? onExit() : onStep(step + 1))} className="ml-auto rounded-full bg-ink px-5 py-2 text-sm font-bold text-white hover:bg-brand-strong">
          {last ? "Start exploring" : "Next"}
        </button>
      </div>
    </section>
  );
}
