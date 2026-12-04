import { bezier, clamp, propValue } from '../model/animate';
import { Layer, Project, Scene, StylePack, TextLayer } from '../model/types';
import { componentBBox, renderComponent } from './components';
import { attrsToString, esc, RenderCtx } from './util';

const DRAWABLE = new Set(['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'rect']);

export function projectDuration(p: Project): number {
  return p.scenes.reduce((a, s) => a + s.duration, 0);
}

export function sceneStart(p: Project, index: number): number {
  let t = 0;
  for (let i = 0; i < index; i++) t += p.scenes[i].duration;
  return t;
}

export function sceneAt(p: Project, T: number): { index: number; local: number } {
  let acc = 0;
  for (let i = 0; i < p.scenes.length; i++) {
    const d = p.scenes[i].duration;
    if (T < acc + d || i === p.scenes.length - 1) return { index: i, local: Math.max(0, T - acc) };
    acc += d;
  }
  return { index: 0, local: 0 };
}

function childrenMap(layers: Layer[]): Map<string | null, Layer[]> {
  const m = new Map<string | null, Layer[]>();
  for (const l of layers) {
    const k = l.parentId;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(l);
  }
  return m;
}

export function layerBBox(l: Layer, w: number, h: number) {
  if (l.bbox) return l.bbox;
  if (l.kind === 'image') return { x: l.px, y: l.py, w: l.w, h: l.h };
  if (l.kind === 'component') return componentBBox(l, w, h);
  return undefined;
}

function renderText(l: TextLayer, reveal: number): string {
  const lines = l.text.split('\n');
  const fs = l.fontSize;
  const lh = fs * l.lineHeight;
  const common = `font-family="${esc(l.fontFamily)}" font-size="${fs}" font-weight="${l.fontWeight}" font-style="${l.italic ? 'italic' : 'normal'}" text-anchor="${l.align}"${l.letterSpacing ? ` letter-spacing="${l.letterSpacing}"` : ''}`;
  // Tokenise into units (words or chars) with highlight flags.
  type Tok = { s: string; hi: boolean; space: boolean };
  const lineToks: Tok[][] = lines.map((line) => {
    const toks: Tok[] = [];
    let hi = false;
    const parts = line.split(/(\*|\s+)/).filter((x) => x !== '');
    for (const part of parts) {
      if (part === '*') { hi = !hi; continue; }
      if (/^\s+$/.test(part)) { toks.push({ s: ' ', hi, space: true }); continue; }
      const word = l.uppercase ? part.toUpperCase() : part;
      if (l.revealMode === 'chars') for (const ch of word) toks.push({ s: ch, hi, space: false });
      else toks.push({ s: word, hi, space: false });
    }
    return toks;
  });
  const units = lineToks.reduce((a, t) => a + t.filter((x) => !x.space).length, 0) || 1;
  let s = '';
  let u = 0;
  lineToks.forEach((toks, li) => {
    const y = l.py + li * lh;
    if (l.revealMode === 'lines') {
      const f = clamp(reveal * lines.length - li);
      if (f <= 0) return;
      const e = bezier([0.16, 1, 0.3, 1], f);
      s += `<text x="${l.px}" y="${y + (1 - e) * fs * 0.5}" ${common} opacity="${e}">${toks.map((t) => `<tspan fill="${esc(t.hi ? l.highlight : l.color)}">${esc(t.s)}</tspan>`).join('')}</text>`;
      return;
    }
    let inner = '';
    for (const t of toks) {
      if (t.space) { inner += ' '; continue; }
      const f = clamp(reveal * units - u);
      u++;
      inner += `<tspan fill="${esc(t.hi ? l.highlight : l.color)}" fill-opacity="${f.toFixed(3)}">${esc(t.s)}</tspan>`;
    }
    s += `<text x="${l.px}" y="${y}" ${common} xml:space="preserve">${inner}</text>`;
  });
  return s;
}

function applyDraw(attrs: Record<string, string>, tag: string, draw: number): Record<string, string> {
  if (draw >= 0.9999 || !DRAWABLE.has(tag)) return attrs;
  return { ...attrs, pathLength: '1', 'stroke-dasharray': `${draw} 2`, 'stroke-dashoffset': '0' };
}

function renderLayer(l: Layer, t: number, kids: Map<string | null, Layer[]>, ctx: RenderCtx, inheritedDraw: number): string {
  if (ctx.only && !ctx.only.has(l.id)) return '';
  if (ctx.measure) {
    if (!l.visible) return '';
  } else if (!l.visible || t < l.start || t >= l.end) return '';
  if (ctx.transparent && l.kind === 'component' && l.component === 'background') return '';
  const m = !!ctx.measure;
  const opacity = m ? 1 : propValue(l, 'opacity', t);
  if (opacity <= 0.001) return '';
  const x = m ? 0 : propValue(l, 'x', t), y = m ? 0 : propValue(l, 'y', t);
  const s = m ? 1 : propValue(l, 'scale', t), sx = m ? 1 : propValue(l, 'scaleX', t), sy = m ? 1 : propValue(l, 'scaleY', t);
  const rot = m ? 0 : propValue(l, 'rotation', t);
  const blur = m ? 0 : propValue(l, 'blur', t);
  const wipe = m ? 1 : propValue(l, 'wipe', t);
  const mt = ctx.measureAt;
  const at = m ? mt : t;
  const draw = at === undefined ? 1 : Math.min(inheritedDraw, propValue(l, 'draw', at));
  const progress = at === undefined ? 1 : propValue(l, 'progress', at);
  const reveal = at === undefined ? 1 : propValue(l, 'reveal', at);
  if (wipe <= 0.0001) return '';

  const bb = layerBBox(l, ctx.width, ctx.height);
  const ax = l.anchor?.x ?? (bb ? bb.x + bb.w / 2 : 0);
  const ay = l.anchor?.y ?? (bb ? bb.y + bb.h / 2 : 0);

  let tf = '';
  if (x || y) tf += `translate(${r(x)} ${r(y)}) `;
  const fx = s * sx, fy = s * sy;
  if (rot || fx !== 1 || fy !== 1) tf += `translate(${r(ax)} ${r(ay)}) rotate(${r(rot)}) scale(${r(fx, 4)} ${r(fy, 4)}) translate(${r(-ax)} ${r(-ay)})`;

  let filter = '';
  if (blur > 0.05) {
    const fid = `f_${l.id}`;
    ctx.defs.push(`<filter id="${fid}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${r(blur, 2)}"/></filter>`);
    filter = ` filter="url(#${fid})"`;
  }

  let content = '';
  switch (l.kind) {
    case 'group': {
      const children = (kids.get(l.id) ?? []).map((c) => renderLayer(c, t, kids, ctx, draw)).join('');
      content = `<g${l.srcTransform ? ` transform="${esc(l.srcTransform)}"` : ''}${attrsToString(l.attrs)}>${children}</g>`;
      break;
    }
    case 'svg': {
      const a = applyDraw(l.attrs, l.tag, draw);
      content = `<${l.tag}${attrsToString(a)}>${l.inner}</${l.tag}>`;
      break;
    }
    case 'image':
      content = `<image href="${esc(ctx.assetHref(l.assetId))}" x="${l.px}" y="${l.py}" width="${l.w}" height="${l.h}" preserveAspectRatio="none"/>`;
      break;
    case 'text':
      content = renderText(l, reveal);
      break;
    case 'component':
      content = renderComponent(l, progress, draw, ctx);
      break;
  }

  if (wipe < 0.9999 && bb) {
    const cid = `c_${l.id}`;
    const pad = 4;
    let rx = bb.x - pad, ry = bb.y - pad, rw = bb.w + pad * 2, rh = bb.h + pad * 2;
    switch (l.wipeDir ?? 'left') {
      case 'left': rw *= wipe; break;
      case 'right': rx += rw * (1 - wipe); rw *= wipe; break;
      case 'up': rh *= wipe; break;
      case 'down': ry += rh * (1 - wipe); rh *= wipe; break;
      case 'center': rx += (rw * (1 - wipe)) / 2; ry += (rh * (1 - wipe)) / 2; rw *= wipe; rh *= wipe; break;
    }
    ctx.defs.push(`<clipPath id="${cid}"><rect x="${r(rx)}" y="${r(ry)}" width="${r(rw)}" height="${r(rh)}"/></clipPath>`);
    content = `<g clip-path="url(#${cid})">${content}</g>`;
  }

  return `<g data-id="${l.id}"${tf ? ` transform="${tf.trim()}"` : ''}${opacity < 0.999 ? ` opacity="${r(opacity, 3)}"` : ''}${filter}><g data-content="${l.id}">${content}</g></g>`;
}

const r = (v: number, d = 2) => {
  const k = Math.pow(10, d);
  return Math.round(v * k) / k;
};

export function renderLayers(layers: Layer[], t: number, ctx: RenderCtx): string {
  const kids = childrenMap(layers);
  return (kids.get(null) ?? []).map((l) => renderLayer(l, t, kids, ctx, 1)).join('');
}

function renderSceneBody(scene: Scene, t: number, ctx: RenderCtx): string {
  const bg = ctx.transparent ? '' : `<rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="${esc(scene.background)}"/>`;
  return bg + renderLayers(scene.layers, t, ctx);
}

export interface FrameOpts {
  forExport: boolean;
  assetHref: (id: string) => string;
  fontCss?: string;
  /** Render one scene in isolation (editor view) instead of the full sequence. */
  soloScene?: number;
  transparent?: boolean;
  measure?: boolean;
}

/** Render the whole project at global time T to an SVG string. Pure: same input, same output. */
export function renderFrame(p: Project, style: StylePack | null, T: number, o: FrameOpts): string {
  const ctx: RenderCtx = {
    width: p.width,
    height: p.height,
    palette: style?.palette ?? {},
    headingFont: style?.headingFont ?? 'sans-serif',
    bodyFont: style?.bodyFont ?? 'sans-serif',
    globalT: T,
    forExport: o.forExport,
    transparent: !!o.transparent,
    measure: !!o.measure,
    assetHref: o.assetHref,
    defs: [],
  };
  let body = '';
  if (p.scenes.length) {
    let idx: number, local: number;
    if (o.soloScene !== undefined) {
      idx = o.soloScene;
      local = T - sceneStart(p, idx);
    } else ({ index: idx, local } = sceneAt(p, T));
    const scene = p.scenes[idx];
    const tr = scene.transitionIn;
    if (idx > 0 && tr.type !== 'cut' && local < tr.duration && o.soloScene === undefined) {
      const prev = p.scenes[idx - 1];
      const u = bezier([0.65, 0, 0.35, 1], clamp(local / tr.duration));
      const prevBody = renderSceneBody(prev, prev.duration - 0.0001, ctx);
      const curBody = renderSceneBody(scene, local, ctx);
      if (tr.type === 'fade') {
        body = prevBody + `<g opacity="${r(u, 3)}">${curBody}</g>`;
      } else if (tr.type === 'blur') {
        const b1 = u * 24, b2 = (1 - u) * 24;
        ctx.defs.push(`<filter id="tb1" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${r(b1)}"/></filter>`);
        ctx.defs.push(`<filter id="tb2" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${r(b2)}"/></filter>`);
        body = `<g filter="url(#tb1)">${prevBody}</g><g opacity="${r(u, 3)}" filter="url(#tb2)">${curBody}</g>`;
      } else {
        body = `<g transform="translate(${r(-p.width * 0.3 * u)} 0)">${prevBody}</g><g transform="translate(${r(p.width * (1 - u))} 0)">${curBody}</g>`;
      }
    } else {
      body = renderSceneBody(scene, local, ctx);
    }
  }
  body += renderLayers(p.chrome, T, ctx);
  const shadow = `<filter id="oa-shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity="0.28"/></filter>`;
  const fontStyle = o.fontCss ? `<style>${o.fontCss}</style>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${p.width}" height="${p.height}" viewBox="0 0 ${p.width} ${p.height}"><defs>${fontStyle}${shadow}${p.defs}${ctx.defs.join('')}</defs>${body}</svg>`;
}

/** Render a layer list in its neutral pose so the DOM can measure each layer's bounding box. */
export function renderMeasure(p: Project, style: StylePack | null, layers: Layer[], o: { only?: Set<string>; at?: number; assetHref?: (id: string) => string; fontCss?: string } = {}): string {
  const ctx: RenderCtx = {
    width: p.width, height: p.height, palette: style?.palette ?? {}, headingFont: style?.headingFont ?? 'sans-serif',
    bodyFont: style?.bodyFont ?? 'sans-serif', globalT: 0, forExport: false, transparent: false, measure: true,
    measureAt: o.at, only: o.only, assetHref: o.assetHref ?? (() => ''), defs: [],
  };
  const body = renderLayers(layers, 0, ctx);
  const shadow = `<filter id="oa-shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000" flood-opacity="0.28"/></filter>`;
  return `<defs>${o.fontCss ? `<style>${o.fontCss}</style>` : ''}${shadow}${p.defs}${ctx.defs.join('')}</defs>` + body;
}
