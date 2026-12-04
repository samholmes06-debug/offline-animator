import { uid } from './animate';
import { comp, Ctx, group, pal, textLayer } from './factory';
import { applyPreset, PRESETS } from './presets';
import { Layer, StylePack, SvgNodeLayer } from './types';

export const ICONS: Record<string, string> = {
  clock: 'M12 7v5l3 2 M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0z',
  target: 'M21 12a9 9 0 1 1-18 0a9 9 0 0 1 18 0z M17 12a5 5 0 1 1-10 0a5 5 0 0 1 10 0z M13 12a1 1 0 1 1-2 0a1 1 0 0 1 2 0z',
  chart: 'M4 20h16 M7 16v-4 M11 16v-7 M15 16v-5 M19 16V6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13z M15.5 15.5L20 20',
  shield: 'M12 3l7 3v6c0 4.5-3 7.5-7 9c-4-1.5-7-4.5-7-9V6z M9 12l2 2l4-4',
  trend: 'M4 18l6-6l4 4l6-8 M15 8h5v5',
  people: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7z M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14c2 .8 3 3 3 6',
  pound: 'M16 6.5A4 4 0 0 0 9 9v11 M6 13h8 M6 20h12',
  question: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14 M12 17.5v.5',
};

function icon(c: Ctx, name: string, x: number, y: number, size: number, color: string, parentId: string | null): SvgNodeLayer {
  const k = size / 24;
  return {
    id: uid('L'), kind: 'svg', tag: 'path', name: `Icon ${name}`, parentId, visible: true, start: 0, end: c.duration,
    base: {}, tracks: {}, anchor: null, inner: '',
    attrs: { d: ICONS[name] ?? ICONS.check, transform: `translate(${x} ${y}) scale(${k})`, fill: 'none', stroke: color, 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
  };
}

const P = (name: string) => PRESETS.find((p) => p.name === name)!;

function anim(layers: Layer[], preset: string, t0: number, s: StylePack | null, o: { d?: number; stagger?: number } = {}) {
  const d = s?.defaults ?? { inDuration: 0.7, stagger: 0.18, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] };
  return applyPreset(layers, P(preset), { t0, duration: o.d ?? d.inDuration, stagger: o.stagger ?? d.stagger, ease: d.ease });
}

/** Bounding boxes so presets that need a pivot work before the canvas measures the layers. */
function box(l: Layer, x: number, y: number, w: number, h: number) { l.bbox = { x, y, w, h }; return l; }

export interface Template { name: string; build: (s: StylePack | null, W: number, H: number, duration: number) => Layer[] }

function heading(c: Ctx, s: StylePack | null, line1: string, line2: string, parent: string | null = null): Layer[] {
  const a = textLayer(c, { text: line1, px: 60, py: 92, fontSize: 40, fontWeight: 400, parentId: parent, name: 'Heading' });
  const b = textLayer(c, { text: line2, px: 60, py: 140, fontSize: 40, fontWeight: 700, parentId: parent, name: 'Heading bold' });
  return [a, b];
}

function caption(c: Ctx, s: StylePack | null, text: string, W: number, H: number) {
  return textLayer(c, { text, px: W / 2, py: H - 70, fontSize: 24, fontWeight: 600, align: 'middle', name: 'Caption', revealMode: 'lines' });
}

export const TEMPLATES: Template[] = [
  {
    name: 'Title card with speed lines',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const t1 = textLayer(c, { text: 'RETHINKING', px: 60, py: 300, fontSize: 170, fontWeight: 800, italic: true, fontFamily: s?.headingFont ?? 'sans-serif', name: 'Title line 1', revealMode: 'lines' });
      const t2 = textLayer(c, { text: '*YOUR TOPIC*', px: 60, py: 450, fontSize: 170, fontWeight: 800, italic: true, fontFamily: s?.headingFont ?? 'sans-serif', name: 'Title line 2', revealMode: 'lines' });
      const sub = textLayer(c, { text: 'A BUSINESS CASE FOR DECISION-MAKERS', px: 66, py: 520, fontSize: 34, fontWeight: 600, fontFamily: s?.headingFont ?? 'sans-serif', name: 'Subtitle', letterSpacing: 1 });
      const lines = comp(c, 'speedLines', { x: 0, y: 610, w: W, count: 7, gap: 12, thickness: 4, color: pal(s, 'primary', '#d7f425') }, 'Speed lines');
      const cap = caption(c, s, 'Services are under growing pressure.', W, H);
      anim([t1, t2], 'Type on (text)', 0.3, s, { d: 0.6, stagger: 0.25 });
      anim([t1, t2], 'Blur in', 0.3, s, { stagger: 0.25 });
      anim([lines], 'Grow chart / count up', 0.7, s, { d: 1.2 });
      anim([sub], 'Fade up', 1.0, s);
      anim([cap], 'Type on (text)', 1.4, s);
      return [lines, t1, t2, sub, cap];
    },
  },
  {
    name: 'Headline + three icon cards',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const out: Layer[] = [...heading(c, s, 'Pressure is building across', 'your service area')];
      anim(out, 'Type on (text)', 0.2, s, { stagger: 0.3 });
      const icons = ['clock', 'target', 'chart'];
      const texts = ['Referrals up *XX%* in X years, with growing waiting lists', '*X in X* patients not yet at treatment target', 'Drug *budgets* and clinic *capacity* under pressure'];
      const cardW = 300, gapX = (W - 3 * cardW) / 4;
      icons.forEach((ic, i) => {
        const x = gapX + i * (cardW + gapX);
        const g = group(c, `Card ${i + 1}`);
        const tile = comp(c, 'rect', { x: x + cardW / 2 - 42, y: 380, w: 84, h: 84, r: 8, fill: pal(s, 'primary', '#d7f425'), shadow: true }, 'Icon tile', g.id);
        const ico = icon(c, ic, x + cardW / 2 - 22, 400, 44, pal(s, 'textDark', '#0c3a43'), g.id);
        const stem = comp(c, 'rect', { x: x + cardW / 2 - 12, y: 462, w: 24, h: 18, r: 0, fill: pal(s, 'primary', '#d7f425') }, 'Stem', g.id);
        const card = comp(c, 'rect', { x, y: 478, w: cardW, h: 150, r: 8, fill: pal(s, 'cardLight', '#fff'), shadow: true }, 'Card', g.id);
        const txt = textLayer(c, { text: texts[i], px: x + cardW / 2, py: 540, fontSize: 22, color: pal(s, 'textDark', '#0c3a43'), highlight: pal(s, 'textDark', '#0c3a43'), fontWeight: 600, align: 'middle', parentId: g.id, name: 'Card text' });
        txt.text = txt.text.replace(/(.{1,26})(\s|$)/g, '$1\n').trim();
        box(tile, x + cardW / 2 - 42, 380, 84, 84);
        box(card, x, 478, cardW, 150);
        const t0 = 0.9 + i * 0.45;
        anim([tile, ico], 'Pop in', t0, s, { d: 0.5, stagger: 0.05 });
        anim([stem, card, txt], 'Blur in', t0 + 0.25, s, { d: 0.6, stagger: 0.05 });
        out.push(g, tile, stem, ico, card, txt);
      });
      const cap = caption(c, s, 'Referrals are rising and waiting lists are growing.', W, H);
      anim([cap], 'Fade in', 0.6, s);
      out.push(cap);
      return out;
    },
  },
  {
    name: 'Three donut stats',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const out: Layer[] = [];
      const head = textLayer(c, { text: 'Demonstrate value with *outcomes, capacity* and *value*', px: 60, py: 120, fontSize: 40, fontWeight: 600, name: 'Heading' });
      anim([head], 'Type on (text)', 0.2, s);
      out.push(head);
      const items = [
        { value: 72, suffix: '%', label: 'patients reaching target\nat 12 months', color: pal(s, 'accent', '#1cb5c4') },
        { value: 4.2, suffix: 'm', prefix: '£', decimals: 1, countTo: 4.2, label: 'projected 3-year\nbudget impact', color: pal(s, 'primary', '#d7f425') },
        { value: 64, suffix: '', countTo: 640, label: 'outpatient appointments\nreleased per year', color: pal(s, 'accent', '#1cb5c4') },
      ];
      items.forEach((it, i) => {
        const cx = W / 2 + (i - 1) * 520;
        const g = group(c, `Stat ${i + 1}`);
        const d = comp(c, 'donut', { cx, cy: 520, r: 120, thickness: 26, value: it.value > 100 ? 75 : it.value < 10 ? 70 : it.value, countTo: it.countTo ?? it.value, prefix: it.prefix ?? '', suffix: it.suffix, decimals: it.decimals ?? 0, color: it.color, track: pal(s, 'track', 'rgba(255,255,255,0.12)'), textColor: '#fff', italic: true, innerFill: pal(s, 'card', '#12535b') }, 'Donut', g.id);
        const lab = textLayer(c, { text: it.label, px: cx, py: 720, fontSize: 24, align: 'middle', parentId: g.id, name: 'Label', revealMode: 'lines' });
        box(d, cx - 133, 387, 266, 266);
        anim([d], 'Blur in', 0.8 + i * 0.3, s);
        anim([d], 'Grow chart / count up', 0.9 + i * 0.3, s, { d: 1.4 });
        anim([lab], 'Type on (text)', 1.2 + i * 0.3, s, { d: 0.5 });
        out.push(g, d, lab);
      });
      return out;
    },
  },
  {
    name: 'Process pipeline (3 steps)',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const out: Layer[] = [...heading(c, s, 'Designed around the needs of', 'your local systems')];
      anim(out, 'Type on (text)', 0.2, s, { stagger: 0.3 });
      const panel = comp(c, 'rect', { x: 40, y: 330, w: W - 80, h: 420, r: 12, fill: pal(s, 'card', '#12535b'), fillOpacity: 0.75, shadow: true }, 'Panel');
      box(panel, 40, 330, W - 80, 420);
      anim([panel], 'Blur in', 0.5, s);
      const line = comp(c, 'line', { x1: 40, y1: 500, x2: W - 40, y2: 500, stroke: pal(s, 'primary', '#d7f425'), sw: 3 }, 'Connector');
      anim([line], 'Draw on lines', 0.8, s, { d: 1.2 });
      out.push(panel, line);
      const steps = [['search', 'Identify', 'Map the local pathway'], ['shield', 'Implement', 'Align decisions'], ['trend', 'Measure', 'Outcomes, capacity, spend']];
      steps.forEach(([ic, title, sub], i) => {
        const cx = W / 2 + (i - 1) * 460;
        const g = group(c, `Step ${i + 1}`);
        const b = comp(c, 'rect', { x: cx - 75, y: 425, w: 150, h: 150, r: 16, fill: pal(s, 'card', '#12535b'), stroke: pal(s, 'primary', '#d7f425'), sw: 4, shadow: true }, 'Box', g.id);
        const ico = icon(c, ic, cx - 36, 464, 72, pal(s, 'primary', '#d7f425'), g.id);
        const t = textLayer(c, { text: title, px: cx, py: 640, fontSize: 30, fontWeight: 700, align: 'middle', parentId: g.id, name: 'Step title' });
        const st = textLayer(c, { text: sub, px: cx, py: 676, fontSize: 18, align: 'middle', color: pal(s, 'muted', '#a9cbc7'), parentId: g.id, name: 'Step text' });
        box(b, cx - 75, 425, 150, 150);
        anim([b, ico], 'Pop in', 1.0 + i * 0.35, s, { d: 0.55, stagger: 0.06 });
        anim([t, st], 'Fade up', 1.2 + i * 0.35, s, { stagger: 0.08 });
        out.push(g, b, ico, t, st);
      });
      return out;
    },
  },
  {
    name: 'Branch diagram (one to three)',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const out: Layer[] = [...heading(c, s, 'When the first option fails,', 'what comes next?')];
      anim(out, 'Type on (text)', 0.2, s, { stagger: 0.3 });
      const g0 = group(c, 'Start node');
      const n = comp(c, 'rect', { x: 60, y: 500, w: 290, h: 90, r: 8, fill: pal(s, 'card', '#12535b'), shadow: true }, 'Node box', g0.id);
      const nt = textLayer(c, { text: 'STARTING POINT\nInadequate response', px: 140, py: 538, fontSize: 22, fontWeight: 700, parentId: g0.id, name: 'Node text', fontFamily: s?.headingFont ?? 'sans-serif' });
      const ni = comp(c, 'rect', { x: 78, y: 520, w: 50, h: 50, r: 6, fill: pal(s, 'primary', '#d7f425') }, 'Node tile', g0.id);
      box(n, 60, 500, 290, 90);
      anim([n, ni, nt], 'Slide from left', 0.8, s, { stagger: 0.08 });
      const q = comp(c, 'ellipse', { cx: 620, cy: 545, rx: 34, ry: 34, fill: pal(s, 'primary', '#d7f425') }, 'Decision dot');
      const qt = textLayer(c, { text: '?', px: 620, py: 560, fontSize: 40, fontWeight: 800, align: 'middle', color: pal(s, 'textDark', '#0c3a43'), name: '?' });
      const stem = comp(c, 'line', { x1: 350, y1: 545, x2: 586, y2: 545, stroke: pal(s, 'primary', '#d7f425'), sw: 2 }, 'Stem line');
      box(q, 586, 511, 68, 68);
      anim([stem], 'Draw on lines', 1.3, s, { d: 0.5 });
      anim([q, qt], 'Pop in', 1.7, s, { d: 0.5, stagger: 0 });
      out.push(g0, n, ni, nt, stem, q, qt);
      const labels = ['CLINICAL OUTCOMES', 'FINANCIAL IMPACT', 'SYSTEM IMPACT'];
      labels.forEach((lab, i) => {
        const y = 400 + i * 145;
        const path = comp(c, 'path', { d: `M654 545 C 760 545, 760 ${y + 45}, 900 ${y + 45}`, stroke: pal(s, 'primary', '#d7f425'), sw: 2 }, `Branch ${i + 1}`);
        const g = group(c, `Option ${i + 1}`);
        const r = comp(c, 'rect', { x: 900, y, w: 560, h: 90, r: 8, fill: pal(s, 'card', '#12535b'), shadow: true }, 'Option box', g.id);
        const tile = comp(c, 'rect', { x: 918, y: y + 20, w: 50, h: 50, r: 6, fill: pal(s, 'primary', '#d7f425') }, 'Option tile', g.id);
        const t = textLayer(c, { text: `${lab}\nSupporting detail placeholder`, px: 990, py: y + 40, fontSize: 22, fontWeight: 700, fontFamily: s?.headingFont ?? 'sans-serif', parentId: g.id, name: 'Option text' });
        box(r, 900, y, 560, 90);
        anim([path], 'Draw on lines', 2.0 + i * 0.25, s, { d: 0.6 });
        anim([r, tile, t], 'Slide from right', 2.3 + i * 0.25, s, { stagger: 0.05 });
        out.push(path, g, r, tile, t);
      });
      return out;
    },
  },
  {
    name: 'Bar chart',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const head = textLayer(c, { text: 'Referrals over *four years*', px: 60, py: 120, fontSize: 44, fontWeight: 600, name: 'Heading' });
      const bars = comp(c, 'bars', { x: 360, y: 300, w: 1200, h: 520, values: [32, 48, 61, 85], labels: ['2021', '2022', '2023', '2024'], color: pal(s, 'accent', '#1cb5c4'), highlightIndex: 3, highlightColor: pal(s, 'primary', '#d7f425'), labelColor: '#fff', suffix: '%', fontSize: 30 }, 'Bar chart');
      anim([head], 'Type on (text)', 0.2, s);
      anim([bars], 'Grow chart / count up', 0.7, s, { d: 1.6 });
      return [head, bars];
    },
  },
  {
    name: 'Kinetic statement (word by word)',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const t = textLayer(c, { text: 'WE ARE COMMITTED TO SUPPORTING\nOUR CLIENTS IN *THEIR POSITIVE TRANSFORMATION*', px: 140, py: 520, fontSize: 56, fontWeight: 800, fontFamily: s?.headingFont ?? 'sans-serif', name: 'Statement', lineHeight: 1.1 });
      const l1 = comp(c, 'line', { x1: -100, y1: 900, x2: 900, y2: 420, stroke: 'rgba(255,255,255,0.6)', sw: 2 }, 'Diagonal 1');
      const l2 = comp(c, 'line', { x1: 1000, y1: 1180, x2: 2100, y2: 650, stroke: 'rgba(255,255,255,0.6)', sw: 2 }, 'Diagonal 2');
      anim([l1, l2], 'Draw on lines', 0, s, { d: 1.0, stagger: 0.2 });
      anim([t], 'Type on (text)', 0.4, s, { d: 1.6 });
      return [l1, l2, t];
    },
  },
  {
    name: 'Lower third (name and role)',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const g = group(c, 'Lower third');
      const bar = comp(c, 'rect', { x: 80, y: 820, w: 8, h: 110, r: 0, fill: pal(s, 'primary', '#d7f425') }, 'Accent bar', g.id);
      const name = textLayer(c, { text: 'Firstname Lastname', px: 110, py: 862, fontSize: 40, fontWeight: 700, parentId: g.id, name: 'Name' });
      const role = textLayer(c, { text: 'Job title, Organisation', px: 110, py: 908, fontSize: 26, color: pal(s, 'muted', '#ccc'), parentId: g.id, name: 'Role' });
      box(bar, 80, 820, 8, 110);
      box(name, 110, 825, 600, 50);
      box(role, 110, 885, 600, 34);
      anim([bar], 'Wipe on (bottom up)', 0.3, s, { d: 0.4 });
      anim([name, role], 'Wipe on (left to right)', 0.5, s, { d: 0.6, stagger: 0.12 });
      applyPreset([g], P('Fade out'), { t0: duration - 0.8, duration: 0.4, stagger: 0, ease: [0.55, 0.06, 0.68, 0.19] });
      return [g, bar, name, role];
    },
  },
  {
    name: 'End card with QR code',
    build: (s, W, H, duration) => {
      const c = { style: s, duration };
      const head = textLayer(c, { text: "LET'S TALK*.*", px: 60, py: 470, fontSize: 150, fontWeight: 800, italic: true, fontFamily: s?.headingFont ?? 'sans-serif', name: 'Headline', revealMode: 'lines' });
      const body = textLayer(c, { text: 'Contact your *representative* or visit\nour *portal* today', px: 64, py: 560, fontSize: 40, highlight: '#ffffff', name: 'Body', revealMode: 'lines' });
      const url = textLayer(c, { text: 'Scan the code or visit *example.com/portal*', px: 64, py: 700, fontSize: 24, name: 'URL' });
      const qr = comp(c, 'qr', { x: W - 520, y: 330, size: 320, text: 'https://example.com/portal', fg: pal(s, 'textDark', '#0c3a43'), bg: '#ffffff' }, 'QR code');
      const scan = textLayer(c, { text: 'SCAN TO VISIT THE PORTAL', px: W - 360, py: 730, fontSize: 24, fontWeight: 700, fontFamily: s?.headingFont ?? 'sans-serif', align: 'middle', color: pal(s, 'primary', '#d7f425'), name: 'Scan label', letterSpacing: 1 });
      box(qr, W - 536, 314, 352, 352);
      anim([head], 'Blur in', 0.2, s);
      anim([head], 'Type on (text)', 0.2, s, { d: 0.5 });
      anim([body, url], 'Fade up', 0.7, s, { stagger: 0.2 });
      anim([qr], 'Pop in', 1.0, s, { d: 0.6 });
      anim([scan], 'Fade in', 1.4, s);
      return [head, body, url, qr, scan];
    },
  },
];
