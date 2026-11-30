import Image from "next/image";
import Link from "next/link";

import { StatusIcon, fmtInt, fmtPct } from "@/components/ui";

import research from "../../public/data/research.json";
import summary from "../../public/data/summary.json";

const TOOLS = [
  {
    href: "/amsterdam",
    title: "Explore Amsterdam's sidewalk network",
    body: "Every measured segment in two districts on one map. Change the width and curb thresholds and watch 72,000 segments re-evaluate instantly; click any segment to see exactly why it passes, fails or lacks data.",
    data: `${fmtInt(summary.amsterdam.segments)} segments · City of Amsterdam`,
  },
  {
    href: "/check",
    title: "Check a single segment",
    body: "Enter a width category, crossing and curb height. See the criteria result, how often that profile occurs in the real data, and where the original machine-learning model agrees or quietly disagrees.",
    data: "Transparent rule + legacy model, side by side",
  },
  {
    href: "/addresses",
    title: "Search crowd-labelled US addresses",
    body: "Typo-tolerant search over addresses that crowd workers judged from street photos. It tells you when an address is not in the data, instead of returning the nearest string.",
    data: `${fmtInt(summary.us.labelled)} addresses · CrowdFlower Data for Everyone`,
  },
] as const;

export default function Home() {
  const v2 = summary.amsterdam.presets.accessmap_v2.status;
  const total = summary.amsterdam.segments;
  const h2 = research.housing.H2.results;
  const P1 = research.pmr.P1;

  return (
    <>
      <section className="border-b border-rule">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:py-16">
          <div className="space-y-6">
            <p className="eyebrow">Sidewalk accessibility · open data · tested claims</p>
            <h1 className="text-4xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-[3.4rem]">
              What sidewalk data can tell you about accessibility, and what it can&apos;t.
            </h1>
            <p className="prose-am text-lg">
              AccessMap turns two public datasets into tools anyone can explore: measured sidewalks in Amsterdam and
              crowd-judged addresses in the US. Every assumption is visible, every threshold is adjustable, and every model
              is tested against a baseline. When the data cannot answer a question, AccessMap says so.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/amsterdam" className="rounded-md bg-ink px-5 py-3 font-bold text-white hover:bg-brand-strong">
                Open the Amsterdam map
              </Link>
              <Link
                href="/research"
                className="rounded-md border-2 border-ink px-5 py-3 font-bold text-ink hover:bg-surface"
              >
                Read the findings
              </Link>
            </div>
          </div>

          <figure className="space-y-3">
            <div className="relative overflow-hidden rounded-lg border border-rule bg-surface">
              <Image
                src="/images/nieuwmarkt-v2.png"
                alt={`Map of the ${fmtInt(summary.amsterdam.by_district.nieuwmarkt)} sidewalk segments in Nieuwmarkt-Lastage, Amsterdam, coloured by the AccessMap criteria: most sidewalks in blue (meet the criteria), orange stretches and crossings that fail on width or curb height, and a few dashed grey crossings with no curb data.`}
                width={1200}
                height={1200}
                priority
                className="h-auto w-full"
              />
            </div>
            <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2">
              <span className="font-bold text-ink">Nieuwmarkt-Lastage, every segment.</span>
              <span className="inline-flex items-center gap-1.5">
                <StatusIcon status="meets" className="h-4 w-4 text-meets" /> {fmtPct((v2.meets ?? 0) / total, 0)} meet
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusIcon status="fails" className="h-4 w-4 text-fails" /> {fmtPct((v2.fails ?? 0) / total, 0)} fail
              </span>
              <span className="inline-flex items-center gap-1.5">
                <StatusIcon status="unknown" className="h-4 w-4 text-unknown" /> {fmtPct((v2.unknown ?? 0) / total, 1)}{" "}
                insufficient data
              </span>
              <span className="text-ink-3">(both districts, v2 criteria)</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section aria-labelledby="tools-h" className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-6">
        <h2 id="tools-h" className="eyebrow">
          Three ways in
        </h2>
        <ol className="mt-6 divide-y divide-rule border-y border-rule">
          {TOOLS.map((t, i) => (
            <li key={t.href}>
              <Link
                href={t.href}
                className="group grid gap-3 py-7 md:grid-cols-[4rem_1fr_16rem] md:items-baseline md:gap-8"
              >
                <span className="font-mono text-2xl text-ink-3" aria-hidden="true">
                  0{i + 1}
                </span>
                <span className="space-y-2">
                  <span className="block text-xl font-bold text-ink group-hover:text-brand group-hover:underline group-hover:underline-offset-4">
                    {t.title}
                  </span>
                  <span className="block max-w-[62ch] leading-relaxed text-ink-2">{t.body}</span>
                </span>
                <span className="text-sm text-ink-3">{t.data}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="found-h" className="border-y border-rule bg-surface">
        <div className="mx-auto max-w-[1280px] space-y-8 px-4 py-14 sm:px-6">
          <div className="max-w-3xl space-y-2">
            <p className="eyebrow">Re-examined in version 2</p>
            <h2 id="found-h" className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              The original team&apos;s honest conclusions hold up, and go further
            </h2>
          </div>
          <div className="grid gap-8 md:grid-cols-3">
            <article className="space-y-2">
              <h3 className="font-bold text-ink">“100% accuracy” was a rule, re-learned</h3>
              <p className="leading-relaxed text-ink-2">
                A two-split decision tree matches the Amsterdam Random Forest ({(P1.depth2_tree_accuracy * 100).toFixed(2)}%).
                Without width and curb measurements, nothing else predicts the label.
              </p>
            </article>
            <article className="space-y-2">
              <h3 className="font-bold text-ink">US labels follow geography</h3>
              <p className="leading-relaxed text-ink-2">
                Location alone reaches ROC-AUC {h2.random_5fold.location_knn.roc_auc.mean.toFixed(2)} on random splits, and{" "}
                {h2.grouped_by_state_5fold.location_knn.roc_auc.mean.toFixed(2)} (chance) when whole states are held out.
                AccessMap reports the crowd label; it does not predict it.
              </p>
            </article>
            <article className="space-y-2">
              <h3 className="font-bold text-ink">Unknown is not the same as accessible</h3>
              <p className="leading-relaxed text-ink-2">
                {fmtInt((v2.unknown ?? 0) - (summary.amsterdam.presets.accessmap_v1.status.unknown ?? 0))} crossings with no
                recorded curb height used to count as accessible. They are now shown as insufficient data.
              </p>
            </article>
          </div>
          <Link href="/research" className="inline-block font-bold text-brand underline underline-offset-4">
            Methods, results and limitations →
          </Link>
        </div>
      </section>

      <section aria-labelledby="built-h" className="mx-auto w-full max-w-[1280px] px-4 py-14 sm:px-6">
        <div className="grid gap-8 md:grid-cols-[1fr_1.4fr]">
          <h2 id="built-h" className="text-2xl font-bold tracking-tight text-ink">
            Built to be checked
          </h2>
          <div className="prose-am space-y-3">
            <p>
              A Python pipeline downloads the raw data, verifies checksums, and exports compact artifacts. The site runs
              the criteria, search and even the original Random Forest in your browser. Each browser implementation is
              tested against the Python reference on shared fixtures, so the map and the research always agree.
            </p>
            <p>
              No accounts, no tracking, no server-side model. AccessMap describes data; it is not a navigation aid and
              does not certify that any place is accessible.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
