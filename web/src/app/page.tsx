import Image from "next/image";
import Link from "next/link";

import { fmtInt } from "@/components/ui";

import index from "../../public/data/regions/index.json";

type Region = (typeof index.regions)[number];
const kerbShare = (r: Region) => r.coverage.crossings_kerb / Math.max(1, r.coverage.crossings);
const pct = (x: number) => `${Math.round(x * 100)}%`;

const SOURCE_SHORT: Record<string, string> = {
  osm: "OpenStreetMap",
  project_sidewalk: "Project Sidewalk audits",
  sdot: "Seattle city inventory",
  dcgis: "DC city inventory",
  pmr: "Amsterdam municipal survey",
};

const QUESTIONS = [
  {
    q: "Is there a curb ramp at this corner?",
    a: "Crossings combine every kerb record nearby: kerb tags in OpenStreetMap, the city's own ramp inventory, and volunteers' labels from street-level imagery. Each answer names its source, and says when no source knows.",
  },
  {
    q: "What could get in the way around here?",
    a: "Search an address or drop a circle on the map to list documented steps, barriers, raised kerbs, missing ramps and reported surface problems within 150–800 m, next to how much of the area is documented at all.",
  },
  {
    q: "How much does the map actually know?",
    a: "Coverage maps show, per hexagon, how much of the mapped infrastructure carries accessibility details. Gaps are shown as gaps, never as inaccessible or accessible.",
  },
];

export default function Home() {
  const regions = index.regions;
  const totalCrossings = regions.reduce((s, r) => s + r.coverage.crossings, 0);
  const totalLabels = regions.reduce((s, r) => s + (r.coverage.ps_labels ?? 0), 0);
  const totalRamps = regions.reduce((s, r) => s + (r.coverage.inv_ramps ?? 0), 0);
  const lowest = [...regions].sort((a, b) => kerbShare(a) - kerbShare(b))[0];
  const highest = [...regions].sort((a, b) => kerbShare(b) - kerbShare(a))[0];

  return (
    <>
      <section className="border-b border-rule">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:py-16">
          <div className="space-y-6">
            <p className="eyebrow">Open accessibility data · cross-checked · unknowns shown</p>
            <h1 className="text-4xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.3rem]">
              Know what&apos;s documented about a sidewalk before you go.
            </h1>
            <p className="prose-am text-lg">
              AccessMap brings curb ramps, crossings, surfaces, barriers and reported problems from open maps, city records and crowd audits onto one
              map, and checks the sources against each other. Every value says where it came from. Where nobody has recorded anything, AccessMap says
              so instead of guessing.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/explore" className="rounded-md bg-ink px-5 py-3 font-bold text-white hover:bg-brand-strong">
                Open the explorer
              </Link>
              <Link href="/coverage" className="rounded-md border-2 border-ink px-5 py-3 font-bold text-ink hover:bg-surface">
                See what&apos;s missing
              </Link>
            </div>
            <dl className="grid max-w-lg grid-cols-3 gap-4 border-t border-rule pt-5">
              <div>
                <dt className="text-xs text-ink-3">Crossings mapped</dt>
                <dd className="text-2xl font-bold tabular-nums">{fmtInt(totalCrossings)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">Crowd-audit labels</dt>
                <dd className="text-2xl font-bold tabular-nums">{fmtInt(totalLabels)}</dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">City curb-ramp records</dt>
                <dd className="text-2xl font-bold tabular-nums">{fmtInt(totalRamps)}</dd>
              </div>
            </dl>
          </div>
          <figure className="space-y-2">
            <div className="overflow-hidden rounded-lg border border-rule bg-surface">
              <Image
                src="/images/explore-seattle.jpg"
                alt="AccessMap explorer in Seattle's Capitol Hill: crossings coloured by kerb evidence (blue step-free, orange raised kerb, hollow grey no information), with an area summary panel listing crossings, steps and barriers within 300 metres."
                width={1600}
                height={944}
                priority
                className="h-auto w-full"
              />
            </div>
            <figcaption className="text-sm text-ink-3">Capitol Hill, Seattle: kerb evidence at every mapped crossing, and an area summary.</figcaption>
          </figure>
        </div>
      </section>

      <section className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight">Questions AccessMap helps answer</h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {QUESTIONS.map((x) => (
            <div key={x.q} className="space-y-2 border-t-2 border-ink pt-4">
              <h3 className="text-lg font-bold">{x.q}</h3>
              <p className="text-ink-2">{x.a}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-rule bg-surface">
        <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
          <div className="flex flex-wrap items-end gap-4">
            <h2 className="text-2xl font-bold tracking-tight">Regions</h2>
            <p className="text-ink-3">
              Small areas where several independent sources overlap, so they can be checked against each other.
            </p>
          </div>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {regions.map((r) => (
              <li key={r.id}>
                <Link href={`/explore?region=${r.id}`} className="block h-full rounded-lg border border-rule bg-paper p-4 hover:border-brand">
                  <span className="block text-lg font-bold">{r.city}</span>
                  <span className="block text-sm text-ink-3">{r.name}</span>
                  <span className="mt-3 block text-3xl font-bold tabular-nums text-brand">{pct(kerbShare(r))}</span>
                  <span className="block text-xs text-ink-3">of {fmtInt(r.coverage.crossings)} crossings have kerb information in OpenStreetMap</span>
                  <span className="mt-3 block text-xs text-ink-2">{r.sources.map((s) => SOURCE_SHORT[s] ?? s).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-5 max-w-3xl text-sm text-ink-2">
            Documentation varies enormously: {pct(kerbShare(highest))} of crossings in {highest.city} {highest.name} carry kerb information, against{" "}
            {pct(kerbShare(lowest))} in {lowest.city} {lowest.name}. A map that hides this gap would present guesses as facts.
          </p>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1280px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
          <p className="text-ink-2">
            A Python pipeline pulls each source through its public API, normalises it into one schema with an explicit evidence type (documented,
            measured, city record, crowd audit, derived, estimated) and builds compact map layers and a coverage grid. Sources stay in separate files
            under their own licences. The web app runs entirely in the browser: search, area analysis and comparison need no server.
          </p>
          <Link href="/methodology" className="inline-block font-bold text-brand underline underline-offset-2">
            Methodology, data sources and experiments
          </Link>
        </div>
        <div className="space-y-3">
          <h2 className="text-2xl font-bold tracking-tight">Where it started</h2>
          <p className="text-ink-2">
            AccessMap began as an AI4ALL Ignite research project (Group 13A, Summer 2026) on two datasets: Amsterdam&apos;s measured sidewalk network
            and crowd-labelled US addresses. Version 2 re-tested those results and found that the models mostly re-learned labelling rules and geography,
            which motivated this multi-source approach. The original tools remain available.
          </p>
          <Link href="/methodology#archive" className="inline-block font-bold text-brand underline underline-offset-2">
            Research archive
          </Link>
        </div>
      </section>
    </>
  );
}
