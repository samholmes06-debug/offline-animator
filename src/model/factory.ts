import { uid } from './animate';
import { ComponentLayer, ComponentType, GroupLayer, StylePack, TextLayer } from './types';

export interface Ctx { style: StylePack | null; duration: number }

export const pal = (s: StylePack | null, k: string, d: string) => s?.palette[k] ?? d;

export function textLayer(c: Ctx, o: Partial<TextLayer> & { text: string; px: number; py: number }): TextLayer {
  return {
    id: uid('L'), kind: 'text', name: o.name ?? o.text.replace(/\*/g, '').slice(0, 28), parentId: o.parentId ?? null, visible: true,
    start: 0, end: c.duration, base: {}, tracks: {}, anchor: null,
    fontFamily: c.style?.bodyFont ?? 'Inter', fontSize: 40, fontWeight: 400, color: pal(c.style, 'text', '#fff'),
    highlight: pal(c.style, 'primary', '#d7f425'), align: 'start', lineHeight: 1.2, revealMode: 'words',
    ...o,
  } as TextLayer;
}

export function comp(c: Ctx, component: ComponentType, params: Record<string, any>, name?: string, parentId: string | null = null): ComponentLayer {
  return {
    id: uid('L'), kind: 'component', component, name: name ?? component, parentId, visible: true,
    start: 0, end: c.duration, base: {}, tracks: {}, anchor: null, params,
  };
}

export function group(c: Ctx, name: string, parentId: string | null = null): GroupLayer {
  return { id: uid('L'), kind: 'group', name, parentId, visible: true, collapsed: false, start: 0, end: c.duration, base: {}, tracks: {}, anchor: null };
}

export function defaultComponentParams(t: ComponentType, s: StylePack | null, w: number, h: number): Record<string, any> {
  const P = (k: string, d: string) => pal(s, k, d);
  switch (t) {
    case 'rect': return { x: w / 2 - 200, y: h / 2 - 120, w: 400, h: 240, r: 10, fill: P('card', '#12535b'), stroke: 'none', sw: 0, shadow: true };
    case 'ellipse': return { cx: w / 2, cy: h / 2, rx: 120, ry: 120, fill: P('accent', '#1cb5c4'), stroke: 'none', sw: 0 };
    case 'line': return { x1: w / 2 - 300, y1: h / 2, x2: w / 2 + 300, y2: h / 2, stroke: P('primary', '#d7f425'), sw: 3, dash: '' };
    case 'path': return { d: `M${w / 2 - 400} ${h / 2} C ${w / 2 - 150} ${h / 2 - 250}, ${w / 2 + 150} ${h / 2 + 250}, ${w / 2 + 400} ${h / 2}`, stroke: P('primary', '#d7f425'), sw: 3, dash: '2 10', dot: true, dotR: 8 };
    case 'donut': return { cx: w / 2, cy: h / 2, r: 110, thickness: 22, value: 72, color: P('primary', '#d7f425'), track: P('track', 'rgba(255,255,255,0.12)'), suffix: '%', decimals: 0, textColor: P('text', '#fff'), italic: true };
    case 'bars': return { x: w / 2 - 400, y: h / 2 - 200, w: 800, h: 400, values: [32, 48, 61, 85], labels: ['2021', '2022', '2023', '2024'], color: P('accent', '#1cb5c4'), highlightIndex: 3, highlightColor: P('primary', '#d7f425'), labelColor: P('text', '#fff'), suffix: '%' };
    case 'counter': return { x: w / 2, y: h / 2, value: 1250, prefix: '', suffix: '', decimals: 0, fontSize: 140, color: P('primary', '#d7f425'), align: 'middle', italic: true };
    case 'speedLines': return { x: 0, y: h / 2 + 120, w, count: 7, gap: 12, thickness: 4, color: P('primary', '#d7f425') };
    case 'qr': return { x: w - 460, y: h / 2 - 160, size: 300, text: 'https://example.com', fg: P('textDark', '#0c3a43'), bg: '#ffffff' };
    case 'burst': return { cx: w / 2, cy: h / 2, rays: 28, inner: 160, outer: 620, width: 14, colors: [P('primary', '#d7f425'), P('accent', '#1cb5c4')] };
    case 'background': return { stops: s?.background.stops ?? ['#111', '#333'], angle: s?.background.angle ?? 135, glows: s?.background.glows ?? [] };
  }
}
