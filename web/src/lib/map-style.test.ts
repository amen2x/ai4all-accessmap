import { expression } from "@maplibre/maplibre-gl-style-spec";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { assess, PRESETS, type Criteria } from "./criteria";
import { statusExpression } from "./map-style";

interface Case {
  width: number | null;
  is_crossing: boolean;
  curb: number | null;
  width_fill: number | null;
}

const fx = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__", "criteria_parity.json"), "utf-8"),
) as { cases: Case[] };

const variants: Criteria[] = [
  ...PRESETS.map((p) => p.criteria),
  { minWidthM: 1.2, maxCurbM: 0.08, unknownCurbPasses: false, widthEvidence: "exclude_imputed" },
  { minWidthM: 0.6, maxCurbM: 0.04, unknownCurbPasses: true, widthEvidence: "measured_only" },
];

describe("MapLibre status expression matches assess()", () => {
  it.each(variants.map((v, i) => [i, v] as const))("variant %i", (_i, c) => {
    const parsed = expression.createExpression(statusExpression(c), "status");
    expect(parsed.result).toBe("success");
    if (parsed.result !== "success") return;
    for (const cs of fx.cases) {
      const feature = {
        type: "LineString" as const,
        properties: {
          w: cs.width ?? -1,
          f: cs.width_fill ?? -1,
          x: cs.is_crossing ? 1 : 0,
          c: cs.curb ?? -1,
        },
      };
      const got = parsed.value.evaluate({ zoom: 14 }, feature as never);
      const want = assess(
        { width: cs.width, widthFill: cs.width_fill, isCrossing: cs.is_crossing, curb: cs.curb },
        c,
      ).status;
      expect(got).toBe(want);
    }
  });
});
