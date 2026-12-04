import { Ease, Keyframe, Layer, PROP_INFO, PropName } from './types';

export const EASES: Record<string, Ease> = {
  Linear: [0, 0, 1, 1],
  'Ease out (soft)': [0.16, 1, 0.3, 1],
  'Ease out': [0.22, 0.61, 0.36, 1],
  'Ease in': [0.55, 0.06, 0.68, 0.19],
  'Ease in-out': [0.65, 0, 0.35, 1],
  'Back out': [0.34, 1.56, 0.64, 1],
  Snappy: [0.7, 0, 0.2, 1],
  Hold: null,
};

/** Solve a CSS-style cubic bezier for y at a given x (0..1). */
export function bezier(e: Ease, x: number): number {
  if (e === null) return x >= 1 ? 1 : 0;
  const [x1, y1, x2, y2] = e;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const dsx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = sx(t) - x;
    if (Math.abs(err) < 1e-6) break;
    const d = dsx(t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  if (t < 0 || t > 1 || Math.abs(sx(t) - x) > 1e-4) {
    // bisection fallback
    let lo = 0, hi = 1;
    t = x;
    for (let i = 0; i < 40; i++) {
      const v = sx(t);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t; else hi = t;
      t = (lo + hi) / 2;
    }
  }
  return ((ay * t + by) * t + cy) * t;
}

export function evalTrack(kfs: Keyframe[], t: number): number {
  if (kfs.length === 1 || t <= kfs[0].t) return kfs[0].v;
  const last = kfs[kfs.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.t && t < b.t) {
      const u = (t - a.t) / (b.t - a.t || 1);
      return a.v + (b.v - a.v) * bezier(a.ease, u);
    }
  }
  return last.v;
}

export function propValue(layer: Layer, p: PropName, t: number): number {
  const tr = layer.tracks[p];
  if (tr && tr.length) return evalTrack(tr, t);
  const b = layer.base[p];
  return b === undefined ? PROP_INFO[p].def : b;
}

export function sortTrack(kfs: Keyframe[]) {
  kfs.sort((a, b) => a.t - b.t);
}

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
}

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
