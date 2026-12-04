import { describe, expect, it } from 'vitest';
import { bezier, evalTrack, propValue } from '../src/model/animate';
import { applyPreset, PRESETS } from '../src/model/presets';
import { newProject } from '../src/model/store';
import { TEMPLATES } from '../src/model/templates';
import { renderFrame, sceneAt } from '../src/render/scene';
import { formatNumber } from '../src/render/components';
import { Layer } from '../src/model/types';

const textLayer = (): Layer => ({
  id: 't1', kind: 'text', name: 't', parentId: null, visible: true, start: 0, end: 5, base: {}, tracks: {}, anchor: null,
  text: 'Hello *big* world', px: 0, py: 0, fontFamily: 'Inter', fontSize: 40, fontWeight: 400, color: '#fff', highlight: '#0f0',
  align: 'start', lineHeight: 1.2, revealMode: 'words',
});

describe('easing', () => {
  it('linear is identity', () => {
    for (const x of [0, 0.25, 0.5, 0.9, 1]) expect(bezier([0, 0, 1, 1], x)).toBeCloseTo(x, 4);
  });
  it('ease out is ahead of linear', () => {
    expect(bezier([0.16, 1, 0.3, 1], 0.3)).toBeGreaterThan(0.6);
  });
  it('hold jumps at the end', () => {
    expect(bezier(null, 0.99)).toBe(0);
    expect(bezier(null, 1)).toBe(1);
  });
});

describe('tracks', () => {
  const kfs = [{ id: 'a', t: 1, v: 0, ease: [0, 0, 1, 1] as any }, { id: 'b', t: 3, v: 100, ease: [0, 0, 1, 1] as any }];
  it('holds before and after', () => {
    expect(evalTrack(kfs, 0)).toBe(0);
    expect(evalTrack(kfs, 5)).toBe(100);
  });
  it('interpolates', () => expect(evalTrack(kfs, 2)).toBeCloseTo(50));
});

describe('presets', () => {
  it('fade up writes opacity and y keys with stagger', () => {
    const a = textLayer(), b: Layer = { ...textLayer(), id: 't2', tracks: {} } as Layer;
    applyPreset([a, b], PRESETS.find((p) => p.name === 'Fade up')!, { t0: 1, duration: 0.5, stagger: 0.2, ease: [0.16, 1, 0.3, 1] });
    expect(a.tracks.opacity!.map((k) => k.t)).toEqual([1, 1.5]);
    expect(b.tracks.opacity!.map((k) => k.t)).toEqual([1.2, 1.7]);
    expect(propValue(a, 'y', 1)).toBe(40);
    expect(propValue(a, 'y', 2)).toBe(0);
    expect(propValue(b, 'opacity', 1.1)).toBe(0);
  });
  it('out presets end at zero opacity', () => {
    const a = textLayer();
    applyPreset([a], PRESETS.find((p) => p.name === 'Blur out')!, { t0: 2, duration: 0.5, stagger: 0, ease: [0, 0, 1, 1] });
    expect(propValue(a, 'opacity', 3)).toBe(0);
    expect(propValue(a, 'blur', 3)).toBe(18);
  });
});

describe('rendering', () => {
  it('renders every template at several times without throwing', () => {
    const p = newProject(null);
    for (const t of TEMPLATES) {
      const layers = t.build(null, p.width, p.height, 6);
      p.scenes[0].layers.push(...layers);
    }
    for (const T of [0, 0.5, 1.3, 2.7, 5.9]) {
      const svg = renderFrame(p, null, T, { forExport: true, assetHref: () => '' });
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toContain('NaN');
      expect(svg).not.toContain('undefined');
    }
  });
  it('highlights starred words and hides unrevealed words', () => {
    const p = newProject(null);
    const t = textLayer();
    t.tracks.reveal = [{ id: 'k', t: 0, v: 0, ease: [0, 0, 1, 1] }, { id: 'k2', t: 1, v: 1, ease: [0, 0, 1, 1] }];
    p.scenes[0].layers.push(t);
    const s0 = renderFrame(p, null, 0, { forExport: true, assetHref: () => '' });
    expect(s0).toContain('fill="#0f0" fill-opacity="0.000">big');
    const s1 = renderFrame(p, null, 1, { forExport: true, assetHref: () => '' });
    expect(s1).toContain('fill="#0f0" fill-opacity="1.000">big');
  });
  it('finds the right scene for a global time', () => {
    const p = newProject(null);
    p.scenes.push({ ...p.scenes[0], id: 's2', duration: 3 });
    expect(sceneAt(p, 6)).toEqual({ index: 1, local: 1 });
  });
  it('formats numbers with separators', () => {
    expect(formatNumber(1234567.891, 1)).toBe('1,234,567.9');
  });
});
