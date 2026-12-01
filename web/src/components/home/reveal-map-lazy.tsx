"use client";

import dynamic from "next/dynamic";

import type { RevealMapProps } from "./reveal-map";

/** The hero map (MapLibre + its CSS) loads after the headline has painted. Same box size, so no layout shift. */
const RevealMap = dynamic(() => import("./reveal-map").then((m) => m.RevealMap), {
  ssr: false,
  loading: () => (
    <div className="space-y-3">
      <div className="aspect-[4/3] w-full animate-pulse rounded-xl border border-rule bg-sunken sm:aspect-[16/11]" />
      <div className="h-12" />
    </div>
  ),
});

export function RevealMapLazy(props: RevealMapProps) {
  return <RevealMap {...props} />;
}

const JourneyDemoInner = dynamic(() => import("./journey-demo").then((m) => m.JourneyDemo), {
  ssr: false,
  loading: () => <div className="h-[28rem] animate-pulse rounded-xl border border-rule bg-sunken" />,
});

/** The journey demo (MapLibre + routing) loads after first paint. */
export function JourneyDemoLazy() {
  return <JourneyDemoInner />;
}
