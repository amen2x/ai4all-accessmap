import type { Metadata } from "next";
import Link from "next/link";

import { SectionHeading } from "@/components/ui";

export const metadata: Metadata = {
  title: "About",
  description: "Who built AccessMap, where the data comes from, and how it may be reused.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-[880px] space-y-14 px-4 py-12 sm:px-6">
      <header className="space-y-3">
        <p className="eyebrow">About</p>
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">About AccessMap</h1>
        <p className="prose-am text-lg">
          AccessMap asks whether data can tell wheelchair users which sidewalks they can use, and answers only as far as
          the data allows.
        </p>
      </header>

      <section aria-labelledby="team" className="space-y-4">
        <SectionHeading id="team" title="People">
          <p>
            AccessMap was created by <strong>AI4ALL Ignite Group 13A</strong> in Summer 2026: Zheng Zhang, Zaina Nadeem,
            Laxmi Pesara, Ashton Moraes and Amen Bush. The team cleaned both datasets, ran the bias audits, built the
            Random Forest and ModernBERT + FAISS pipelines, diagnosed the Housing bias and the PMR rule reconstruction,
            and shipped the original{" "}
            <a href="https://accessmap-13a.streamlit.app/">Streamlit app</a> (
            <a href="https://github.com/zhang-systems/ai4all-accessmap">team repository</a>).
          </p>
          <p>
            Version 2 is an independent continuation by Amen Bush. It keeps the original notebooks, reports and Streamlit
            app intact, and adds the data pipeline, evaluation suite and this web application.
          </p>
        </SectionHeading>
      </section>

      <section aria-labelledby="data-h" className="space-y-4">
        <SectionHeading id="data-h" title="Data and licences">
          <p>
            <strong>Amsterdam:</strong> “Network for Persons With Reduced Mobility” by Amsterdam Intelligence (City of
            Amsterdam), published on Kaggle under{" "}
            <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a>. AccessMap redistributes a
            derived version (deduplicated, simplified to 0.2 m, reprojected to WGS 84, with criteria results) under the
            same licence. Non-commercial use only; keep the attribution and licence when sharing downloads.
          </p>
          <p>
            <strong>United States:</strong> “Housing and Wheelchair Accessibility” from the CrowdFlower / Figure Eight
            “Data for Everyone” library, as re-published on Kaggle with a CC0 public-domain dedication.
          </p>
          <p>
            <strong>Basemap:</strong> tiles by <a href="https://openfreemap.org">OpenFreeMap</a>, map data ©{" "}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
          </p>
          <p>
            <strong>Typeface:</strong> Atkinson Hyperlegible, designed by the Braille Institute for readers with low
            vision.
          </p>
        </SectionHeading>
      </section>

      <section aria-labelledby="use-h" className="space-y-4">
        <SectionHeading id="use-h" title="What AccessMap is not">
          <p>
            It is not a navigation or routing tool, and it does not certify that any sidewalk, crossing or address is safe
            or accessible. Criteria results compare recorded measurements with thresholds; crowd labels are opinions about
            photos. Conditions on the street change. See the{" "}
            <Link href="/research#limits">limitations</Link>.
          </p>
        </SectionHeading>
      </section>

      <section aria-labelledby="refs-h" className="space-y-4">
        <SectionHeading id="refs-h" title="References">
          <ul className="list-disc space-y-1 pl-5">
            <li>Breiman, L. (2001). Random Forests. <em>Machine Learning</em>, 45(1).</li>
            <li>Cormack, G., Clarke, C., &amp; Büttcher, S. (2009). Reciprocal rank fusion outperforms Condorcet and individual rank learning methods. <em>SIGIR</em>.</li>
            <li>Johnson, J., Douze, M., &amp; Jégou, H. (2019). Billion-scale similarity search with GPUs. <em>IEEE Transactions on Big Data</em>.</li>
            <li>Robertson, S., &amp; Zaragoza, H. (2009). The probabilistic relevance framework: BM25 and beyond. <em>Foundations and Trends in IR</em>.</li>
            <li>Saha, M., et al. (2019). Project Sidewalk: A web-based crowdsourcing tool for collecting sidewalk accessibility data at scale. <em>CHI</em>.</li>
            <li>Warner, B., et al. (2024). Smarter, better, faster, longer: A modern bidirectional encoder (ModernBERT).</li>
          </ul>
        </SectionHeading>
      </section>
    </div>
  );
}
