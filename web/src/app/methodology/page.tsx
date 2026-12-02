import type { Metadata } from "next";
import Link from "next/link";

import { EvidenceBadge, type Evidence } from "@/components/explore/evidence";
import { readRegionsIndex } from "@/lib/coverage-server";
import { VOCAB } from "@/lib/regions";

import { CertaintyMethod } from "./certainty";
import { Findings } from "./findings";
import { JourneysMethod } from "./journeys";
import { PathsMethod } from "./paths";
import { SurveyMethod } from "./survey";

export const metadata: Metadata = {
  title: "Methodology",
  description:
    "Data sources, the evidence model, how crossings, coverage and area analysis are computed, cross-source agreement and cross-city prediction experiments, and the research archive.",
};

const SOURCE_ROWS = [
  {
    id: "osm",
    what: "Sidewalks, crossings, kerbs (type and height), surface, smoothness, width, incline, barriers, steps, wheelchair tags on places",
    where: "Worldwide (curated regions + live mode)",
    update: "Continuous; snapshot date shown per region",
    limits: "Volunteer-mapped and unverified; completeness varies enormously between neighbourhoods",
  },
  {
    id: "project_sidewalk",
    what: "Curb ramps, missing ramps, obstacles, surface problems, missing sidewalks, with severity and validation counts",
    where: "≈50 public city deployments (Amsterdam, Seattle and Washington, DC used here)",
    update: "Continuous crowdsourcing",
    limits: "Labels reflect the date of the street-level imagery; coverage within a city is partial; label practice differs between cities",
  },
  {
    id: "sdot",
    what: "Curb ramps (incl. corners without one), detectable warnings, ramp width; sidewalk condition, width, surface, cross-slope",
    where: "Seattle",
    update: "Layer updated 2026; individual assessments from 2016 onward",
    limits: "Records what the city assessed, when it assessed it",
  },
  {
    id: "dcgis",
    what: "ADA curb ramps with condition (good, fair, non-compliant, missing)",
    where: "Washington, DC",
    update: "Inspected 2016",
    limits: "A decade old; ramps built since are not reflected",
  },
  {
    id: "pmr",
    what: "Measured walkway width categories and crossing curb heights",
    where: "Two Amsterdam districts",
    update: "One-off municipal survey",
    limits: "Widths are 0.2 m categories; curb heights only on crossings (4/6/8 cm); non-commercial licence",
  },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-20 border-t border-rule py-10">
      <h2 id={`${id}-h`} className="text-2xl font-bold tracking-tight">
        {title}
      </h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  const index = readRegionsIndex();
  const sources = index.sources;
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6">
      <header className="max-w-3xl space-y-3">
        <p className="eyebrow">Methodology</p>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">How AccessMap knows what it shows</h1>
        <p className="prose-am text-lg">
          AccessMap combines independent sources, keeps each value&apos;s origin, measures how complete the documentation is, and tests how far the
          sources agree. This page documents each step, including results that do not flatter the data.
        </p>
        <nav aria-label="On this page" className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-sm">
          {[
            ["sources", "Sources"],
            ["evidence", "Evidence model"],
            ["certainty", "How sure are we?"],
            ["crossings", "Crossings"],
            ["coverage", "Coverage"],
            ["analysis", "Area analysis"],
            ["journeys", "Journeys & slopes"],
            ["paths", "Trade-offs & weak links"],
            ["divide", "Neighbourhoods"],
            ["survey", "Survey planning"],
            ["search", "Search"],
            ["findings", "Experiments"],
            ["limits", "Limitations"],
            ["archive", "Research archive"],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`} className="font-bold text-brand underline underline-offset-2">
              {label}
            </a>
          ))}
        </nav>
      </header>

      <Section id="sources" title="Sources">
        <p className="prose-am">
          Each source is fetched through its public API by the Python pipeline (<code>pipeline/build_regions.py</code>), cached, normalised into one
          schema and written as a separate file per region, so every file keeps its own licence. Curated regions are small (a few km²) areas where
          several sources overlap.
        </p>
        <div className="overflow-x-auto rounded-lg border border-rule bg-surface" tabIndex={0}>
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-rule text-left text-xs text-ink-3">
                <th scope="col" className="px-3 py-2 font-normal">
                  Source
                </th>
                <th scope="col" className="px-3 py-2 font-normal">
                  Accessibility attributes
                </th>
                <th scope="col" className="px-3 py-2 font-normal">
                  Coverage
                </th>
                <th scope="col" className="px-3 py-2 font-normal">
                  Updates
                </th>
                <th scope="col" className="px-3 py-2 font-normal">
                  Known limitations
                </th>
              </tr>
            </thead>
            <tbody>
              {SOURCE_ROWS.map((r) => {
                const s = sources[r.id];
                return (
                  <tr key={r.id} className="border-b border-rule/60 align-top last:border-0">
                    <th scope="row" className="px-3 py-2 text-left">
                      <a href={s.url} className="inline-block py-1 font-bold underline-offset-2 hover:underline" target="_blank" rel="noreferrer">
                        {s.name}
                      </a>
                      <span className="mt-1 block text-xs font-normal text-ink-3">
                        <a href={s.licence_url} className="inline-block py-1 underline" target="_blank" rel="noreferrer">
                          {s.licence}
                        </a>{" "}
                        <EvidenceBadge evidence={s.evidence as Evidence} />
                      </span>
                    </th>
                    <td className="px-3 py-2 text-ink-2">{r.what}</td>
                    <td className="px-3 py-2 text-ink-2">{r.where}</td>
                    <td className="px-3 py-2 text-ink-2">{r.update}</td>
                    <td className="px-3 py-2 text-ink-2">{r.limits}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-ink-3">
          Also evaluated and not (yet) integrated: OpenSidewalks/TDEI (needs an account), NYC pedestrian ramp survey (2021, very detailed; a candidate
          for a future region), elevation from AHN (NL, CC0) and USGS 3DEP (US, public domain) for slope, Wheelmap/accessibility.cloud (places only,
          needs a token).
        </p>
      </Section>

      <Section id="evidence" title="Evidence model">
        <p className="prose-am">
          Every value in the explorer carries one of six evidence types. They are never merged into a single score, because a volunteer&apos;s tag, a
          city inspection and a model estimate deserve different levels of trust.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {(Object.entries(VOCAB.evidence) as Array<[Evidence, string]>).map(([k, v]) => (
            <li key={k} className="rounded-md border border-rule bg-surface p-3 text-sm">
              <EvidenceBadge evidence={k} /> <span className="ml-1 text-ink-2">{v}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-2">
          Missing values are never filled in. A crossing without kerb information is shown hollow and counted as &ldquo;no information&rdquo;, not as
          step-free and not as a barrier. AccessMap currently publishes no model estimates on the map: no estimator has yet passed a geographic
          holdout well enough to justify it (see the experiments below).
        </p>
      </Section>

      <Section id="certainty" title="How sure are we? Evidence status">
        <CertaintyMethod />
      </Section>

      <Section id="crossings" title="Crossings: combining kerb evidence">
        <p className="prose-am">
          OpenStreetMap records kerbs in several ways: on the crossing node, on separate kerb nodes at each end of a crossing way, or as free-standing
          kerb points. AccessMap builds one <em>crossing unit</em> per crossing and gathers evidence in order of specificity:
        </p>
        <ol className="list-decimal space-y-1 pl-6 text-ink-2">
          <li>
            <code>kerb=*</code> tagged on the crossing node or crossing way (<em>tagged</em>);
          </li>
          <li>kerb nodes that are part of the crossing way (<em>way nodes</em>);</li>
          <li>otherwise, kerb nodes within 12 m (<em>nearby</em>, flagged as less certain).</li>
        </ol>
        <p className="text-ink-2">
          Any raised or rolled kerb makes the crossing <strong>raised</strong>, because one step blocks the whole crossing. All flush, lowered or
          absent kerbs make it <strong>step-free</strong>. Kerbs of unknown type give <strong>kerb type unknown</strong>; no kerb evidence at all gives{" "}
          <strong>no information</strong>. Step-free values follow the OSM wiki&apos;s implied wheelchair access for each kerb type.
        </p>
      </Section>

      <Section id="coverage" title="Coverage">
        <p className="prose-am">
          Documentation coverage is computed on an H3 hexagonal grid (resolution {index.coverage_resolution}, about 0.1 km² per cell). Points count in
          their own cell; lines count by the cell of their midpoint. The OSM documentation index of a cell is the mean of the shares that apply there:
        </p>
        <ul className="list-disc space-y-1 pl-6 text-ink-2">
          {index.osm_index_components.map((c) => (
            <li key={c.numerator}>{c.label}</li>
          ))}
        </ul>
        <p className="text-sm text-ink-2">
          Width and incline are reported separately because they are almost never tagged; including them would make every index near zero and hide
          the differences that matter. See <Link href="/coverage" className="font-bold text-brand underline">Data coverage</Link>.
        </p>
        <p className="prose-am">
          <strong>Survey priorities.</strong> Coverage says where data is missing; it does not say where that matters. AccessMap samples about 500
          trips per region between named places 300–1,500 m apart, routes each with the &ldquo;avoid steps&rdquo; profile, and records every unknown
          element the route depends on: crossings with unknown kerbs, kerbs of unknown type, and streets without mapped sidewalks. A greedy
          selection then orders survey targets by how many trips each would fully resolve, breaking ties by how many trips pass through it. The
          resulting curve shows how much uncertainty a small survey would remove. A survey can confirm a barrier as easily as clear one, so the curve
          measures knowledge gained, not accessibility.
        </p>
      </Section>

      <Section id="analysis" title="Area analysis and comparison">
        <p className="prose-am">
          The area summary runs in the browser on the loaded region (or live) data. Points are counted within the radius by great-circle distance.
          Lines contribute the length of each segment whose midpoint lies inside the circle. Disputed Project Sidewalk labels are excluded; unvalidated
          ones are included and drawn hollow on the map. Comparisons use the same radius for both spots and report counts and documentation shares
          side by side. More documentation does not mean better infrastructure: a well-mapped area can contain more recorded barriers.
        </p>
        <p className="text-ink-2">
          <strong>Live mode</strong> fetches OpenStreetMap within 600 m of a searched place from the Overpass API, only when you ask for it, and
          normalises it with a TypeScript port of the pipeline&apos;s parser. The port is tested against the Python parser on real Overpass responses.
          Live areas have OpenStreetMap only, so nothing can be cross-checked there.
        </p>
      </Section>

      <Section id="journeys" title="Journeys and slopes">
        <JourneysMethod />
      </Section>

      <Section id="paths" title="Trade-offs and weak links">
        <PathsMethod />
      </Section>

      <Section id="divide" title="Neighbourhood comparison">
        <p className="prose-am">
          The <Link href="/divide" className="font-bold text-brand underline">accessibility divide</Link> page compares Seattle&apos;s 13 neighbourhood
          districts on the city&apos;s own sidewalk and curb-ramp inventory: about 46,000 sidewalk segments and 47,000 ramp records, downloaded
          citywide and assigned to districts by midpoint. Rates are length-weighted for sidewalks and per corner for ramps. Because nearby assets share
          ages, contractors and assessment campaigns, 95% intervals come from a spatial block bootstrap (resampling 500 m blocks, 1,000 times), which
          is wider and more honest than resampling individual segments. A district is called higher or lower than the city only when its whole
          interval lies on one side of the city rate.
        </p>
        <p className="text-sm text-ink-2">
          The comparison describes records, not residents. It reports assessment coverage alongside each rate, because a district with fewer rated
          sidewalks has less evidence behind it, and it makes no causal claim about why districts differ.
        </p>
      </Section>

      <Section id="survey" title="Survey planning (simulation)">
        <SurveyMethod />
      </Section>

      <Section id="search" title="Search">
        <p className="prose-am">
          The search box parses coordinates (decimal or degrees-minutes-seconds), then searches a gazetteer built from OpenStreetMap for the curated
          regions (neighbourhoods, streets, places, addresses) using the hybrid trigram TF-IDF + BM25 engine with reciprocal rank fusion that won the
          v2.0 retrieval benchmark. Addresses whose house number differs from the query are flagged rather than silently returned. Everything else
          can be looked up worldwide with OpenStreetMap Nominatim, only when you press &ldquo;Search worldwide&rdquo;, because Nominatim&apos;s usage
          policy forbids autocomplete. The original ModernBERT semantic search was not carried over: the v2.0 benchmark found it no more accurate and
          10–30× slower for address lookup.
        </p>
      </Section>

      <Section id="findings" title="Experiments">
        <Findings />
      </Section>

      <Section id="limits" title="Limitations">
        <ul className="list-disc space-y-2 pl-6 text-ink-2">
          <li>AccessMap describes documentation. It is not a navigation aid, does not recommend routes, and does not certify that any place is accessible.</li>
          <li>All sources are snapshots. City records carry assessment dates (DC 2016); crowd labels reflect the date of the imagery; OSM changes daily.</li>
          <li>Spatial matching between sources uses fixed radii; a few matches near busy intersections pair the wrong features.</li>
          <li>Curated regions are small and were chosen because several sources overlap there; they are not representative of their cities.</li>
          <li>Coverage measures whether attributes are recorded, not whether they are correct; the agreement experiment is the first check of correctness.</li>
        </ul>
      </Section>

      <Section id="archive" title="Research archive">
        <p className="prose-am">
          AccessMap started as an AI4ALL Ignite project (Group 13A, Summer 2026) with a Random Forest on Amsterdam&apos;s PMR network and semantic
          search over crowd-labelled US addresses. Version 2.0 re-evaluated that work: the Amsterdam model reproduced its labelling rule, and US
          predictions did not survive geographic holdout. Those findings motivated the multi-source design above. The original tools remain available:
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            ["/research", "v2.0 re-evaluation of the original research", "Rule reconstruction, geographic leakage, retrieval benchmark, confidence intervals."],
            ["/amsterdam", "Amsterdam PMR explorer", "72,224 measured segments with adjustable width and curb criteria."],
            ["/check", "Segment checker", "Transparent criteria next to the original Random Forest."],
            ["/addresses", "US address search", "The crowd-labelled Housing dataset with match classification."],
          ].map(([href, title, body]) => (
            <li key={href}>
              <Link href={href} className="block h-full rounded-lg border border-rule bg-surface p-4 hover:border-brand">
                <span className="block font-bold">{title}</span>
                <span className="mt-1 block text-sm text-ink-3">{body}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink-3">
          Original README, notebooks, reports, poster and the Streamlit app are preserved in the repository (<code>docs/v1-README.md</code>).
        </p>
      </Section>
    </div>
  );
}
