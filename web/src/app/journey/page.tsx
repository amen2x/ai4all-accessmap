import type { Metadata } from "next";

import { JourneyApp } from "@/components/journey/journey-app";

export const metadata: Metadata = {
  title: "Same destination, different journey",
  description: "Compare the shortest walk, the gentlest climb and step-free journeys on real sidewalks, with slopes, stairs, kerbs and unknowns counted.",
};

export default function JourneyPage() {
  return <JourneyApp />;
}
