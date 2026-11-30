"use client";

import type { Graph, Route } from "@/lib/routing";
import { elevationProfile } from "@/lib/routing";

/** Elevation along a route, as an accessible SVG area chart with a text summary. */
export function ElevationProfile({ g, route, color, label }: { g: Graph; route: Route; color: string; label: string }) {
  const pts = elevationProfile(g, route).filter((p): p is { d: number; z: number } => p.z !== null);
  if (pts.length < 2) return <p className="text-sm text-ink-3">No elevation data for this route.</p>;
  const W = 560;
  const H = 150;
  const pad = { l: 40, r: 10, t: 10, b: 24 };
  const maxD = pts[pts.length - 1].d || 1;
  let lo = Math.min(...pts.map((p) => p.z));
  let hi = Math.max(...pts.map((p) => p.z));
  if (hi - lo < 10) {
    const mid = (hi + lo) / 2;
    lo = mid - 5;
    hi = mid + 5;
  }
  const x = (d: number) => pad.l + (d / maxD) * (W - pad.l - pad.r);
  const y = (z: number) => pad.t + (1 - (z - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.z).toFixed(1)}`).join("");
  const area = `${line}L${x(maxD).toFixed(1)},${H - pad.b}L${x(0).toFixed(1)},${H - pad.b}Z`;
  const ticksZ = [lo, (lo + hi) / 2, hi];
  const start = pts[0].z;
  const end = pts[pts.length - 1].z;
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Elevation profile, ${label}: from ${start.toFixed(0)} m to ${end.toFixed(0)} m over ${maxD.toFixed(0)} m, between ${Math.min(...pts.map((p) => p.z)).toFixed(0)} and ${Math.max(...pts.map((p) => p.z)).toFixed(0)} m above sea level.`}>
        {ticksZ.map((z) => (
          <g key={z}>
            <line x1={pad.l} x2={W - pad.r} y1={y(z)} y2={y(z)} stroke="#d9d4c7" strokeDasharray="2 3" />
            <text x={pad.l - 6} y={y(z) + 3} textAnchor="end" className="fill-ink-3 text-[10px]">
              {z.toFixed(0)} m
            </text>
          </g>
        ))}
        <path d={area} fill={color} opacity={0.14} />
        <path d={line} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
        <text x={pad.l} y={H - 6} className="fill-ink-3 text-[10px]">
          start
        </text>
        <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-ink-3 text-[10px]">
          {maxD >= 1000 ? `${(maxD / 1000).toFixed(2)} km` : `${Math.round(maxD)} m`}
        </text>
      </svg>
      <figcaption className="text-xs text-ink-3">Elevation from an elevation model (estimate), sampled at path junctions.</figcaption>
    </figure>
  );
}
