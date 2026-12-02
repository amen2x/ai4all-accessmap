"use client";

import type { ParetoPath } from "@/lib/pareto";

/**
 * Trade-offs of one trip: the displayed Pareto front (see lib/pareto-display) as distance against
 * documented barriers, plus a table that is the accessible way to pick a path.
 */

const W = 360;
const H = 150;
const PAD = { l: 26, r: 12, t: 22, b: 30 };
const INSET = 10; // keep dots off the axes
const BAD = "#b93d0b";
const OK = "#0b4f57";
const INK = "#14201c";

const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);

function dotStyle(p: ParetoPath) {
  if (p.barriers > 0) return { fill: BAD, stroke: "#ffffff" };
  if (p.unknowns > 0) return { fill: "#ffffff", stroke: INK };
  return { fill: OK, stroke: "#ffffff" };
}

export function describePath(p: ParetoPath): string {
  const parts = [fmtM(p.length_m), `${Math.round(p.climb_m)} m climb`];
  parts.push(p.barriers ? `${p.barriers} documented barrier${p.barriers === 1 ? "" : "s"}` : "no documented barriers");
  parts.push(p.unknowns ? `${p.unknowns} unknown crossing${p.unknowns === 1 ? "" : "s"} or kerb${p.unknowns === 1 ? "" : "s"}` : "nothing unknown");
  return parts.join(", ");
}

export function TradeoffsChart({
  paths,
  shown,
  selected,
  onSelect,
}: {
  paths: ParetoPath[];
  shown: number[];
  selected: number | null;
  onSelect: (i: number | null) => void;
}) {
  if (!shown.length) return null;
  const pts = shown.map((i) => paths[i]);
  const x0 = Math.min(...pts.map((p) => p.length_m));
  const x1 = Math.max(x0 + 20, ...pts.map((p) => p.length_m));
  // Plot barriers; if no path has any, plot unknowns instead so the chart still separates the paths.
  const yOf = pts.some((p) => p.barriers > 0) ? (p: ParetoPath) => p.barriers : (p: ParetoPath) => p.unknowns;
  const yName = pts.some((p) => p.barriers > 0) ? "barriers" : "unknown";
  const yMax = Math.max(1, ...pts.map(yOf));
  const x = (v: number) => PAD.l + INSET + ((v - x0) / (x1 - x0)) * (W - PAD.l - PAD.r - 2 * INSET);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  // Stack dots that would overlap (same barrier count, within 8 px of distance).
  const placed: Array<{ i: number; cx: number; cy: number }> = [];
  for (const i of shown) {
    const p = paths[i];
    const cx = x(p.length_m);
    let cy = y(yOf(p));
    while (placed.some((q) => Math.abs(q.cx - cx) < 8 && Math.abs(q.cy - cy) < 8)) cy -= 9;
    placed.push({ i, cx, cy });
  }
  const ticks = yMax <= 4 ? Array.from({ length: yMax + 1 }, (_, k) => k) : [0, Math.round(yMax / 2), yMax];
  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e3e0d7" />
            <text x={PAD.l - 6} y={y(t) + 3} textAnchor="end" className="fill-ink-3 text-[10px]">
              {t}
            </text>
          </g>
        ))}
        <text x={PAD.l + INSET} y={H - 10} textAnchor="middle" className="fill-ink-3 text-[10px]">
          {fmtM(x0)}
        </text>
        <text x={W - PAD.r} y={H - 10} textAnchor="end" className="fill-ink-3 text-[10px]">
          {fmtM(x1)}
        </text>
        <text x={(W + PAD.l) / 2} y={H - 10} textAnchor="middle" className="fill-ink-3 text-[10px]">
          distance →
        </text>
        <text x={0} y={10} className="fill-ink-3 text-[10px]">
          {yName} ↑
        </text>
        {placed.map(({ i, cx, cy }) => {
          const st = dotStyle(paths[i]);
          const on = selected === i;
          return (
            <g key={i} className="cursor-pointer" onClick={() => onSelect(on ? null : i)}>
              {on && <circle cx={cx} cy={cy} r={9.5} fill="none" stroke={INK} strokeWidth={2} />}
              <circle cx={cx} cy={cy} r={5.5} fill={st.fill} stroke={st.stroke} strokeWidth={1.6} />
            </g>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: OK }} aria-hidden="true" />
          no barriers, nothing unknown
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-white" aria-hidden="true" />
          no barriers, some unknown
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: BAD }} aria-hidden="true" />
          steps, raised kerbs or barriers
        </li>
      </ul>
      <div className="grid grid-cols-[1.25rem_1fr_1fr_1fr_1fr] gap-x-2 px-2 text-xs text-ink-3" aria-hidden="true">
        <span />
        <span>Distance</span>
        <span>Climb</span>
        <span>Barriers</span>
        <span>Unknown</span>
      </div>
      <div role="radiogroup" aria-label="Trade-off paths" className="max-h-60 space-y-0.5 overflow-y-auto">
        {shown.map((i) => {
          const p = paths[i];
          const st = dotStyle(p);
          const on = selected === i;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={describePath(p)}
              onClick={() => onSelect(on ? null : i)}
              className="grid w-full grid-cols-[1.25rem_1fr_1fr_1fr_1fr] items-center gap-x-2 rounded-md px-2 py-1.5 text-left font-mono text-sm tabular-nums hover:bg-sunken aria-checked:bg-sunken aria-checked:font-bold"
            >
              <span
                className="h-2.5 w-2.5 rounded-full border-2"
                style={{ background: st.fill, borderColor: st.stroke === "#ffffff" ? st.fill : st.stroke }}
                aria-hidden="true"
              />
              <span>{fmtM(p.length_m)}</span>
              <span>↑ {Math.round(p.climb_m)} m</span>
              <span className={p.barriers ? "text-fails" : ""}>{p.barriers}</span>
              <span>{p.unknowns}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
