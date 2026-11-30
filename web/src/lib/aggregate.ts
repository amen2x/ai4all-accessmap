import { assess, type Assessment, type Criteria, type Status } from "./criteria";
import type { Segment } from "./data";
import type { ExplorerState } from "./url-state";

export interface Summary {
  total: number;
  status: Record<Status, number>;
  /** Why segments fail / are unknown (a segment can count in both width and curb). */
  reasons: {
    widthFails: number;
    curbFails: number;
    widthUnknown: number;
    curbUnknown: number;
  };
  /** Compared with the original v1 label on the same segments. */
  vsV1: { v1Accessible: number; nowMeets: number; v1AccessibleNowUnknown: number; v1AccessibleNowFails: number };
}

export function assessAll(segments: Segment[], c: Criteria): Assessment[] {
  return segments.map((s) => assess(s, c));
}

export function inFilter(s: Segment, a: Assessment, state: Pick<ExplorerState, "district" | "statuses" | "pathTypes">, pathTypeIndex: (name: string) => number): boolean {
  if (state.district !== null && s.district !== state.district) return false;
  if (state.pathTypes.length && !state.pathTypes.includes(pathTypeIndex(s.pathType))) return false;
  return state.statuses.includes(a.status);
}

export function summarize(segments: Segment[], assessments: Assessment[], include: (i: number) => boolean): Summary {
  const out: Summary = {
    total: 0,
    status: { meets: 0, fails: 0, unknown: 0 },
    reasons: { widthFails: 0, curbFails: 0, widthUnknown: 0, curbUnknown: 0 },
    vsV1: { v1Accessible: 0, nowMeets: 0, v1AccessibleNowUnknown: 0, v1AccessibleNowFails: 0 },
  };
  for (let i = 0; i < segments.length; i++) {
    if (!include(i)) continue;
    const a = assessments[i];
    out.total += 1;
    out.status[a.status] += 1;
    if (a.widthStatus === "fails") out.reasons.widthFails += 1;
    if (a.curbStatus === "fails") out.reasons.curbFails += 1;
    if (a.widthStatus === "unknown") out.reasons.widthUnknown += 1;
    if (a.curbStatus === "unknown") out.reasons.curbUnknown += 1;
    if (segments[i].v1Label === 1) {
      out.vsV1.v1Accessible += 1;
      if (a.status === "meets") out.vsV1.nowMeets += 1;
      else if (a.status === "unknown") out.vsV1.v1AccessibleNowUnknown += 1;
      else out.vsV1.v1AccessibleNowFails += 1;
    }
  }
  return out;
}

/** Segments with an identical measured profile (what the original PMR FAISS index grouped). */
export function profileKey(s: Segment): string {
  return `${s.width ?? "na"}|${s.curb ?? "na"}|${s.isCrossing ? 1 : 0}|${s.widthFill ?? "na"}|${s.pathType}`;
}

export function countProfiles(segments: Segment[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of segments) {
    const k = profileKey(s);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}
