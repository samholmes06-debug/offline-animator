import { propValue, sortTrack, uid } from './animate';
import { Ease, Keyframe, Layer, PropName, WipeDir } from './types';

type Step = { prop: PropName; from: (v: number) => number; to: (v: number) => number; ease?: Ease };

export interface PresetDef {
  name: string;
  group: 'In' | 'Out' | 'Emphasis';
  steps: Step[];
  wipeDir?: WipeDir;
  /** For "Out" presets the animation ends at the given time instead of starting there. */
  anchorLeft?: boolean;
  appliesTo?: (l: Layer) => boolean;
}

const same = (v: number) => v;
const add = (d: number) => (v: number) => v + d;
const k = (c: number) => () => c;
const BACK: Ease = [0.34, 1.56, 0.64, 1];
const IN: Ease = [0.55, 0.06, 0.68, 0.19];

export const PRESETS: PresetDef[] = [
  { name: 'Fade in', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }] },
  { name: 'Fade up', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }, { prop: 'y', from: add(40), to: same }] },
  { name: 'Fade down', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }, { prop: 'y', from: add(-40), to: same }] },
  { name: 'Blur in', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }, { prop: 'blur', from: k(18), to: same }, { prop: 'scale', from: (v) => v * 1.06, to: same }] },
  { name: 'Pop in', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same, ease: [0.2, 0.8, 0.3, 1] }, { prop: 'scale', from: k(0), to: same, ease: BACK }] },
  { name: 'Slide from left', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }, { prop: 'x', from: add(-220), to: same }] },
  { name: 'Slide from right', group: 'In', steps: [{ prop: 'opacity', from: k(0), to: same }, { prop: 'x', from: add(220), to: same }] },
  { name: 'Wipe on (left to right)', group: 'In', wipeDir: 'left', steps: [{ prop: 'wipe', from: k(0), to: k(1) }] },
  { name: 'Wipe on (bottom up)', group: 'In', wipeDir: 'down', steps: [{ prop: 'wipe', from: k(0), to: k(1) }] },
  { name: 'Wipe on (from centre)', group: 'In', wipeDir: 'center', steps: [{ prop: 'wipe', from: k(0), to: k(1) }] },
  { name: 'Draw on lines', group: 'In', steps: [{ prop: 'draw', from: k(0), to: k(1) }] },
  { name: 'Grow from left', group: 'In', anchorLeft: true, steps: [{ prop: 'scaleX', from: k(0), to: same }] },
  { name: 'Grow chart / count up', group: 'In', steps: [{ prop: 'progress', from: k(0), to: k(1) }], appliesTo: (l) => l.kind === 'component' },
  { name: 'Type on (text)', group: 'In', steps: [{ prop: 'reveal', from: k(0), to: k(1), ease: [0.3, 0.2, 0.6, 1] }], appliesTo: (l) => l.kind === 'text' },
  { name: 'Fade out', group: 'Out', steps: [{ prop: 'opacity', from: same, to: k(0), ease: IN }] },
  { name: 'Blur out', group: 'Out', steps: [{ prop: 'opacity', from: same, to: k(0), ease: IN }, { prop: 'blur', from: same, to: k(18), ease: IN }] },
  { name: 'Fade down out', group: 'Out', steps: [{ prop: 'opacity', from: same, to: k(0), ease: IN }, { prop: 'y', from: same, to: add(40), ease: IN }] },
  { name: 'Scale out', group: 'Out', steps: [{ prop: 'opacity', from: same, to: k(0), ease: IN }, { prop: 'scale', from: same, to: k(0.6), ease: IN }] },
  { name: 'Pulse', group: 'Emphasis', steps: [] },
];

export interface ApplyOpts { t0: number; duration: number; stagger: number; ease: Ease }

/**
 * Write a preset's keyframes onto each layer in order, offsetting each by `stagger` seconds.
 * Mutates the layers. Returns the time the last animation ends.
 */
export function applyPreset(layers: Layer[], preset: PresetDef, o: ApplyOpts): number {
  let endT = o.t0;
  layers.forEach((layer, i) => {
    if (preset.appliesTo && !preset.appliesTo(layer)) return;
    let dur = o.duration;
    if (preset.name.startsWith('Type on') && layer.kind === 'text') {
      const words = layer.text.split(/\s+/).filter(Boolean).length;
      dur = Math.max(o.duration, words * 0.12);
    }
    const a = o.t0 + i * o.stagger;
    const b = a + dur;
    endT = Math.max(endT, b);
    if (preset.wipeDir) layer.wipeDir = preset.wipeDir;
    if (preset.anchorLeft && layer.bbox) layer.anchor = { x: layer.bbox.x, y: layer.bbox.y + layer.bbox.h / 2 };
    if (preset.name === 'Pulse') {
      const v = propValue(layer, 'scale', a);
      writeKeys(layer, 'scale', [
        { t: a, v, ease: [0.45, 0, 0.55, 1] },
        { t: a + dur / 2, v: v * 1.08, ease: [0.45, 0, 0.55, 1] },
        { t: b, v, ease: o.ease },
      ]);
      return;
    }
    for (const s of preset.steps) {
      const ref = propValue(layer, s.prop, preset.group === 'Out' ? a : b);
      writeKeys(layer, s.prop, [
        { t: a, v: s.from(ref), ease: s.ease ?? (preset.group === 'Out' ? IN : o.ease) },
        { t: b, v: s.to(ref), ease: o.ease },
      ]);
    }
    if (preset.group === 'In' && layer.start > a) layer.start = Math.max(0, a);
  });
  return endT;
}

function writeKeys(layer: Layer, prop: PropName, keys: { t: number; v: number; ease: Ease }[]) {
  const a = keys[0].t, b = keys[keys.length - 1].t;
  const existing = (layer.tracks[prop] ?? []).filter((kf) => kf.t < a - 1e-4 || kf.t > b + 1e-4);
  const added: Keyframe[] = keys.map((kk) => ({ id: uid('k'), t: round(kk.t), v: kk.v, ease: kk.ease }));
  const all = [...existing, ...added];
  sortTrack(all);
  layer.tracks[prop] = all;
}

const round = (t: number) => Math.round(t * 1000) / 1000;

/** Remove every keyframe from these layers (keeps base values). */
export function clearAnimation(layers: Layer[]) {
  for (const l of layers) l.tracks = {};
}
