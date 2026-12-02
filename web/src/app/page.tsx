import Link from "next/link";

import { JourneyDemoLazy, RevealMapLazy as RevealMap } from "@/components/home/reveal-map-lazy";
import { DESTINATIONS, destinationHref } from "@/lib/destinations";

import index from "../../public/data/regions/index.json";

type Region = (typeof index.regions)[number];
const kerbShare = (r: Region) => r.coverage.crossings_kerb / Math.max(1, r.coverage.crossings);
const pct = (x: number) => `${Math.round(x * 100)}%`;

const HERO_REGION = "seattle-capitol-hill";

export default function Home() {
  const regions = index.regions;
  const hero = regions.find((r) => r.id === HERO_REGION)!;
  const ks = hero.counts.osm.crossing_kerb_status as Record<string, number>;
  const heroCounts = { stepFree: ks.step_free ?? 0, raised: ks.raised ?? 0, unknown: (ks.undocumented ?? 0) + (ks.kerb_type_unknown ?? 0) };
  const sorted = [...regions].sort((a, b) => kerbShare(b) - kerbShare(a));
  const most = sorted[0];
  const least = sorted[sorted.length - 1];

  return (
    <>
      {/* 1 · The problem, in one interaction */}
      <section className="relative overflow-hidden border-b border-rule">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 pt-10 pb-12 sm:px-6 lg:grid-cols-[0.95fr_1.15fr] lg:pt-16 lg:pb-16">
          <div className="space-y-6">
            <h1 className="text-[2.6rem] leading-[1.02] font-bold tracking-[-0.02em] text-ink sm:text-6xl lg:text-[4.1rem]">
              A map shows you the street.
              <span className="block text-brand">It doesn&apos;t show you the step.</span>
            </h1>
            <p className="max-w-[34rem] text-lg leading-relaxed text-ink-2 sm:text-xl">
              For anyone who uses a wheelchair, a walker or a stroller, one raised curb or a short flight of stairs can turn a five-minute walk into a
              detour, or a dead end. Most maps can&apos;t tell you where those are. AccessMap shows what is known about the sidewalks around you,
              and is honest about what isn&apos;t.
            </p>
            <form action="/explore" method="get" role="search" className="max-w-[34rem]">
              <label htmlFor="home-search" className="mb-1.5 block text-sm font-bold text-ink-2">
                Look up a real place
              </label>
              <div className="flex gap-2">
                <input
                  id="home-search"
                  name="q"
                  type="search"
                  required
                  placeholder="Try “Seattle Central College” or “library”"
                  className="h-12 min-w-0 flex-1 rounded-full border border-rule-strong bg-surface px-5 text-base placeholder:text-ink-3"
                />
                <button type="submit" className="h-12 rounded-full bg-brand px-6 font-bold text-white hover:bg-brand-strong">
                  Explore
                </button>
              </div>
              <p className="mt-1.5 text-xs text-ink-3">Neighbourhoods in Seattle, New York, Washington DC and Amsterdam, or any coordinates.</p>
            </form>
            <div className="flex flex-wrap gap-3">
              <Link href="/explore?tour=1" className="inline-flex items-center gap-2 rounded-full bg-ink px-6 py-3.5 font-bold text-white hover:bg-brand-strong">
                <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
                  <path d="M6 4l10 6-10 6z" fill="currentColor" />
                </svg>
                Take the 90-second tour
              </Link>
              <Link href="/journey" className="rounded-full border-2 border-ink px-6 py-3 font-bold text-ink hover:bg-surface">
                Compare journeys
              </Link>
            </div>
          </div>
          <RevealMap regionId={HERO_REGION} center={[-122.3205, 47.6155]} zoom={15.6} counts={heroCounts} areaName={`${hero.city}'s ${hero.name}`} />
        </div>
      </section>

      {/* 2 · Try it: same trip, different needs */}
      <section aria-labelledby="demo-h" className="border-b border-rule">
        <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-6">
          <p className="text-sm font-bold tracking-wide text-brand uppercase">Try it</p>
          <h2 id="demo-h" className="mt-1 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
            Same trip. Different needs. Different route.
          </h2>
          <p className="mt-2 max-w-2xl text-lg text-ink-2">Choose how you get around and watch the route change on real Seattle sidewalks.</p>
          <div className="mt-8">
            <JourneyDemoLazy />
          </div>
        </div>
      </section>

      {/* 3 · The last 300 metres */}
      <section className="border-b border-rule bg-surface">
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">The last 300 metres</h2>
            <p className="max-w-2xl text-ink-2">
              Pick a real destination and see what is documented on the way in: crossings, kerbs, steps, reported problems, and the gaps where nobody
              has looked.
            </p>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {DESTINATIONS.map((d) => (
              <li key={d.id}>
                <Link href={destinationHref(d)} className="group flex h-full items-start gap-3 rounded-xl border border-rule bg-paper p-4 transition-colors hover:border-brand hover:bg-brand-soft/40">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand text-white" aria-hidden="true">
                    <svg viewBox="0 0 20 20" className="h-4 w-4">
                      <path d="M10 2a6 6 0 016 6c0 4.4-6 10-6 10S4 12.4 4 8a6 6 0 016-6zm0 3.5A2.5 2.5 0 1010 10.5 2.5 2.5 0 0010 5.5z" fill="currentColor" />
                    </svg>
                  </span>
                  <span>
                    <span className="block font-bold group-hover:text-brand-strong">{d.name}</span>
                    <span className="block text-sm text-ink-3">
                      {d.kind} · {d.city}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4 · Signature experiences */}
      <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6">
        <h2 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">Questions a normal map can&apos;t answer</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          <Link href="/journey" className="group flex flex-col rounded-2xl border border-rule bg-surface p-6 hover:border-ink">
            <span className="text-sm font-bold tracking-wide text-brand uppercase">Same destination, different journey</span>
            <span className="mt-2 text-xl font-bold">Which way would you go?</span>
            <span className="mt-2 flex-1 text-ink-2">
              The shortest walk, the gentlest climb and the route without steps are often three different paths. Compare them on real sidewalks,
              with every unknown kerb counted.
            </span>
            <span className="mt-4 font-bold text-ink group-hover:underline">Compare journeys →</span>
          </Link>
          <Link href="/journey?hills=1" className="group flex flex-col rounded-2xl border border-rule bg-surface p-6 hover:border-ink">
            <span className="text-sm font-bold tracking-wide text-brand uppercase">See the hills</span>
            <span className="mt-2 text-xl font-bold">Where does the ground rise?</span>
            <span className="mt-2 flex-1 text-ink-2">
              Seattle&apos;s Capitol Hill is steep. Sidewalks are coloured by estimated slope from an elevation model, with a 3D terrain view and an
              elevation profile for every journey.
            </span>
            <span className="mt-4 font-bold text-ink group-hover:underline">See the hills →</span>
          </Link>
          <Link href="/coverage" className="group flex flex-col rounded-2xl border border-rule bg-surface p-6 hover:border-ink">
            <span className="text-sm font-bold tracking-wide text-brand uppercase">Mapping the unknown</span>
            <span className="mt-2 text-xl font-bold">How much does the map know?</span>
            <span className="mt-2 flex-1 text-ink-2">
              Kerb information exists for {pct(kerbShare(most))} of crossings in {most.city}&apos;s {most.name}, but only {pct(kerbShare(least))} in{" "}
              {least.city}&apos;s {least.name}. See where the gaps are, and where a survey would help most.
            </span>
            <span className="mt-4 font-bold text-ink group-hover:underline">Explore the gaps →</span>
          </Link>
          <Link href="/divide" className="group flex flex-col rounded-2xl border border-rule bg-surface p-6 hover:border-ink">
            <span className="text-sm font-bold tracking-wide text-brand uppercase">The accessibility divide</span>
            <span className="mt-2 text-xl font-bold">Is every neighbourhood the same?</span>
            <span className="mt-2 flex-1 text-ink-2">
              Seattle keeps its own record of nearly 5,000 km of sidewalk. Compare its 13 neighbourhood districts on condition, missing ramps and
              narrow sidewalks, with honest error bars.
            </span>
            <span className="mt-4 font-bold text-ink group-hover:underline">Compare neighbourhoods →</span>
          </Link>
        </div>
      </section>

      {/* 5 · Why trust it */}
      <section className="border-y border-rule bg-ink text-white">
        <div className="mx-auto grid max-w-[1280px] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="space-y-4">
            <h2 className="text-3xl font-bold tracking-tight">Built to say &ldquo;we don&apos;t know&rdquo;</h2>
            <p className="text-lg text-white/80">
              Every detail on the map comes from a named source: volunteer mappers, city inspectors, or people checking street-level photos. When the
              sources disagree, AccessMap shows both. When none of them has looked, it says so, instead of guessing.
            </p>
            <Link href="/methodology" className="inline-block font-bold text-[#9fd4cf] underline underline-offset-4">
              How it works
            </Link>
          </div>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-white/15 sm:grid-cols-4">
            {[
              [String(regions.length), `neighbourhoods in ${new Set(regions.map((r) => r.city)).size} cities`],
              [regions.reduce((s, r) => s + r.coverage.crossings, 0).toLocaleString("en-US"), "crossings mapped"],
              [regions.reduce((s, r) => s + (r.coverage.ps_labels ?? 0), 0).toLocaleString("en-US"), "crowd-audit labels"],
              [regions.reduce((s, r) => s + (r.coverage.inv_ramps ?? 0), 0).toLocaleString("en-US"), "city curb-ramp records"],
            ].map(([v, l]) => (
              <div key={l} className="bg-ink p-5">
                <dt className="sr-only">{l}</dt>
                <dd className="text-3xl font-bold tabular-nums">{v}</dd>
                <dd className="mt-1 text-sm text-white/70">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* 6 · Story */}
      <section className="mx-auto grid max-w-[1280px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-2xl font-bold tracking-tight">Where AccessMap came from</h2>
          <p className="text-ink-2">
            AccessMap began in Summer 2026 as a collaborative research project in the AI4ALL Ignite program. Group 13A (Zheng Zhang, Zaina Nadeem,
            Laxmi Pesara, Ashton Moraes and Amen Bush) built machine-learning models on Amsterdam&apos;s sidewalk survey and crowd-labelled US
            addresses, and published them as a research app.
          </p>
          <p className="text-ink-2">
            The current version is an independent continuation by Amen Bush. It re-tested the original models, then rebuilt AccessMap as a product
            around several independent data sources, cross-checks between them, journey comparison and an honest account of what is unknown.
          </p>
          <Link href="/about" className="inline-block font-bold text-brand underline underline-offset-2">
            Credits and what changed
          </Link>
        </div>
        <div className="space-y-3">
          <h2 className="text-2xl font-bold tracking-tight">For the curious</h2>
          <ul className="space-y-2 text-ink-2">
            <li>
              <Link className="font-bold text-ink underline underline-offset-2" href="/explore">
                Explorer
              </Link>{" "}
              Every layer, area analysis, comparison, live data for any city.
            </li>
            <li>
              <Link className="font-bold text-ink underline underline-offset-2" href="/methodology#findings">
                Experiments
              </Link>{" "}
              How far sources agree, and why predicting problems in an unseen city failed.
            </li>
            <li>
              <Link className="font-bold text-ink underline underline-offset-2" href="/methodology#archive">
                Research archive
              </Link>{" "}
              The original AI4ALL tools and their re-evaluation.
            </li>
          </ul>
        </div>
      </section>
    </>
  );
}
