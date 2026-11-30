import type { Metadata } from "next";

import { ExploreApp } from "@/components/explore/explore-app";

export const metadata: Metadata = {
  title: "Explore",
  description:
    "Map of documented sidewalks, crossings, kerbs, barriers, crowd-audited problems and city curb-ramp records, with area analysis and comparison.",
};

export default function ExplorePage() {
  return <ExploreApp />;
}
