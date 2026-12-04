import QRCode from 'qrcode';
import { clamp } from '../model/animate';
import { ComponentLayer } from '../model/types';
import { esc, RenderCtx } from './util';

const num = (v: any, d = 0) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : d);

export function formatNumber(v: number, decimals: number, sep = true): string {
  const s = v.toFixed(decimals);
  if (!sep) return s;
  const [i, f] = s.split('.');
  const withSep = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return f !== undefined ? `${withSep}.${f}` : withSep;
}

let measurer: SVGPathElement | null = null;
function pointOnPath(d: string, f: number): { x: number; y: number } | null {
  if (typeof document === 'undefined') return null;
  try {
    if (!measurer) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
      measurer = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.appendChild(measurer);
      document.body.appendChild(svg);
    }
    measurer.setAttribute('d', d);
    const len = measurer.getTotalLength();
    const p = measurer.getPointAtLength(len * clamp(f));
    return { x: p.x, y: p.y };
  } catch {
    return null;
  }
}

const qrCache = new Map<string, string>();
function qrPath(text: string): { d: string; n: number } {
  const key = text;
  let d = qrCache.get(key);
  let n = 0;
  const qr = QRCode.create(text || ' ', { errorCorrectionLevel: 'M' });
  n = qr.modules.size;
  if (!d) {
    const parts: string[] = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(x, y)) parts.push(`M${x} ${y}h1v1h-1z`);
    d = parts.join('');
    qrCache.set(key, d);
  }
  return { d, n };
}

/** Render a code-driven component. `p` is the animated progress value (0..1), `draw` the draw-on value. */
export function renderComponent(l: ComponentLayer, p: number, draw: number, ctx: RenderCtx): string {
  const q = l.params;
  const font = (f?: string) => esc(f || ctx.bodyFont);
  switch (l.component) {
    case 'background': {
      const id = `bg_${l.id}`;
      const stops: string[] = q.stops ?? ['#0b3b44', '#1b5b57'];
      const ang = num(q.angle, 135);
      const rad = (ang * Math.PI) / 180;
      const x1 = 50 - Math.cos(rad) * 50, y1 = 50 - Math.sin(rad) * 50, x2 = 50 + Math.cos(rad) * 50, y2 = 50 + Math.sin(rad) * 50;
      let s = `<defs><linearGradient id="${id}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">${stops
        .map((c, i) => `<stop offset="${stops.length > 1 ? (i / (stops.length - 1)) * 100 : 0}%" stop-color="${esc(c)}"/>`)
        .join('')}</linearGradient>`;
      const glows: any[] = q.glows ?? [];
      glows.forEach((g, i) => {
        s += `<radialGradient id="${id}_g${i}" cx="${num(g.x)}" cy="${num(g.y)}" r="${num(g.r, 400)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${esc(g.color)}" stop-opacity="${num(g.opacity, 0.6)}"/><stop offset="1" stop-color="${esc(g.color)}" stop-opacity="0"/></radialGradient>`;
      });
      s += `</defs><rect x="0" y="0" width="${ctx.width}" height="${ctx.height}" fill="url(#${id})"/>`;
      glows.forEach((g, i) => {
        const drift = num(g.drift, 0) * Math.sin(ctx.globalT * 0.4 + i);
        s += `<rect x="-200" y="-200" width="${ctx.width + 400}" height="${ctx.height + 400}" fill="url(#${id}_g${i})" transform="translate(${drift} ${drift * 0.6})"/>`;
      });
      return s;
    }
    case 'rect': {
      const shadow = q.shadow ? ` filter="url(#oa-shadow)"` : '';
      return `<rect x="${num(q.x)}" y="${num(q.y)}" width="${num(q.w, 100)}" height="${num(q.h, 100)}" rx="${num(q.r)}" fill="${esc(q.fill ?? '#fff')}" fill-opacity="${num(q.fillOpacity, 1)}" stroke="${esc(q.stroke ?? 'none')}" stroke-width="${num(q.sw)}"${shadow}/>`;
    }
    case 'ellipse':
      return `<ellipse cx="${num(q.cx)}" cy="${num(q.cy)}" rx="${num(q.rx, 50)}" ry="${num(q.ry, 50)}" fill="${esc(q.fill ?? '#fff')}" stroke="${esc(q.stroke ?? 'none')}" stroke-width="${num(q.sw)}"${q.shadow ? ' filter="url(#oa-shadow)"' : ''}/>`;
    case 'line': {
      const x1 = num(q.x1), y1 = num(q.y1), x2 = num(q.x2, 200), y2 = num(q.y2);
      const f = clamp(draw);
      if (f <= 0) return '';
      return `<line x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * f}" y2="${y1 + (y2 - y1) * f}" stroke="${esc(q.stroke ?? '#fff')}" stroke-width="${num(q.sw, 2)}" stroke-linecap="round"${q.dash ? ` stroke-dasharray="${esc(q.dash)}"` : ''}/>`;
    }
    case 'path': {
      const d = esc(q.d ?? 'M0 0 L200 0');
      const f = clamp(draw);
      const stroke = esc(q.stroke ?? '#fff');
      const sw = num(q.sw, 2);
      let s = '';
      if (q.dash) {
        const mid = `m_${l.id}`;
        s += `<defs><mask id="${mid}" maskUnits="userSpaceOnUse" x="-10000" y="-10000" width="20000" height="20000"><path d="${d}" fill="none" stroke="#fff" stroke-width="${sw + 6}" pathLength="1" stroke-dasharray="${f} 2"/></mask></defs>`;
        s += `<path d="${d}" fill="${esc(q.fill ?? 'none')}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${esc(q.dash)}" mask="url(#${mid})"/>`;
      } else if (f > 0) {
        s += `<path d="${d}" fill="${esc(q.fill ?? 'none')}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="${f} 2"/>`;
      }
      if (q.dot && p > 0 && p < 1.0001) {
        const pt = pointOnPath(q.d ?? '', p);
        if (pt) s += `<circle cx="${pt.x}" cy="${pt.y}" r="${num(q.dotR, 7)}" fill="${esc(q.dotColor ?? stroke)}"/>`;
      }
      return s;
    }
    case 'donut': {
      const cx = num(q.cx), cy = num(q.cy), r = num(q.r, 80), th = num(q.thickness, 16);
      const value = num(q.value, 75);
      const shown = clamp(value / 100) * clamp(p);
      const color = esc(q.color ?? ctx.palette.primary ?? '#d4f21c');
      let s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(q.track ?? 'rgba(255,255,255,0.12)')}" stroke-width="${th}"/>`;
      if (shown > 0)
        s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${th}" stroke-linecap="${q.round === false ? 'butt' : 'round'}" pathLength="100" stroke-dasharray="${shown * 100} 200" transform="rotate(-90 ${cx} ${cy})"/>`;
      if (q.innerFill) s += `<circle cx="${cx}" cy="${cy}" r="${r - th / 2 - num(q.innerGap, 8)}" fill="${esc(q.innerFill)}"/>`;
      const txt = q.text && String(q.text).trim() ? String(q.text) : `${q.prefix ?? ''}${formatNumber(num(q.countTo, value) * clamp(p), num(q.decimals, 0))}${q.suffix ?? '%'}`;
      s += `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-family="${font(q.fontFamily || ctx.headingFont)}" font-weight="${num(q.fontWeight, 800)}" font-style="${q.italic ? 'italic' : 'normal'}" font-size="${num(q.fontSize, r * 0.55)}" fill="${esc(q.textColor ?? '#fff')}">${esc(txt)}</text>`;
      return s;
    }
    case 'bars': {
      const x = num(q.x), y = num(q.y), w = num(q.w, 600), h = num(q.h, 300);
      const values: number[] = (q.values ?? [40, 70, 55, 90]).map((v: any) => num(v));
      const labels: string[] = q.labels ?? [];
      const n = Math.max(1, values.length);
      const max = num(q.max, Math.max(...values, 1));
      const gap = num(q.gap, 0.3);
      const bw = w / (n + (n - 1) * gap);
      const stag = n > 1 ? Math.min(0.6 / (n - 1), 0.15) : 0;
      const span = 1 - stag * (n - 1);
      const color = esc(q.color ?? ctx.palette.primary ?? '#d4f21c');
      const fs = num(q.fontSize, 22);
      let s = q.axis === false ? '' : `<line x1="${x}" y1="${y + h}" x2="${x + w}" y2="${y + h}" stroke="${esc(q.axisColor ?? 'rgba(255,255,255,0.35)')}" stroke-width="2"/>`;
      values.forEach((v, i) => {
        const bp = clamp((clamp(p) - i * stag) / span);
        const eased = 1 - Math.pow(1 - bp, 3);
        const bh = (v / max) * h * eased;
        const bx = x + i * bw * (1 + gap);
        const c = i === num(q.highlightIndex, -1) ? esc(q.highlightColor ?? '#fff') : color;
        s += `<rect x="${bx}" y="${y + h - bh}" width="${bw}" height="${bh}" rx="${num(q.radius, 6)}" fill="${c}"/>`;
        if (q.showValues !== false && bp > 0)
          s += `<text x="${bx + bw / 2}" y="${y + h - bh - 12}" text-anchor="middle" font-family="${font(q.fontFamily)}" font-weight="700" font-size="${fs}" fill="${esc(q.labelColor ?? '#fff')}" opacity="${bp}">${esc((q.prefix ?? '') + formatNumber(v * eased, num(q.decimals, 0)) + (q.suffix ?? ''))}</text>`;
        if (labels[i]) s += `<text x="${bx + bw / 2}" y="${y + h + fs + 10}" text-anchor="middle" font-family="${font(q.fontFamily)}" font-size="${fs * 0.85}" fill="${esc(q.labelColor ?? '#fff')}">${esc(labels[i])}</text>`;
      });
      return s;
    }
    case 'counter': {
      const v = num(q.value, 100) * clamp(p);
      const txt = `${q.prefix ?? ''}${formatNumber(v, num(q.decimals, 0), q.separator !== false)}${q.suffix ?? ''}`;
      return `<text x="${num(q.x)}" y="${num(q.y)}" text-anchor="${esc(q.align ?? 'start')}" font-family="${font(q.fontFamily || ctx.headingFont)}" font-weight="${num(q.fontWeight, 800)}" font-style="${q.italic ? 'italic' : 'normal'}" font-size="${num(q.fontSize, 96)}" fill="${esc(q.color ?? '#fff')}">${esc(txt)}</text>`;
    }
    case 'speedLines': {
      const x = num(q.x), y = num(q.y), w = num(q.w, ctx.width);
      const count = Math.max(1, Math.round(num(q.count, 7)));
      const gap = num(q.gap, 10), th = num(q.thickness, 3);
      const color = esc(q.color ?? ctx.palette.primary ?? '#d4f21c');
      const pattern = [1, 0.82, 0.93, 0.7, 0.88, 0.6, 0.95, 0.75];
      let s = '';
      for (let i = 0; i < count; i++) {
        const lp = clamp(clamp(p) * 1.5 - (i / count) * 0.5);
        const e = 1 - Math.pow(1 - lp, 3);
        const len = w * pattern[i % pattern.length] * e;
        if (len <= 0) continue;
        const ly = y + i * (gap + th);
        const x0 = q.fromLeft ? x : x + w - len;
        s += `<rect x="${x0}" y="${ly}" width="${len}" height="${th}" fill="${color}" opacity="${num(q.opacity, 1) * (0.55 + 0.45 * ((count - i) / count))}"/>`;
      }
      return s;
    }
    case 'qr': {
      const { d, n } = qrPath(String(q.text ?? 'https://example.com'));
      const size = num(q.size, 240);
      const pad = num(q.padding, 16);
      const k = size / n;
      return `<rect x="${num(q.x) - pad}" y="${num(q.y) - pad}" width="${size + pad * 2}" height="${size + pad * 2}" rx="${num(q.r, 12)}" fill="${esc(q.bg ?? '#fff')}"/><path transform="translate(${num(q.x)} ${num(q.y)}) scale(${k})" d="${d}" fill="${esc(q.fg ?? '#0b2a30')}" shape-rendering="crispEdges"/>`;
    }
    case 'burst': {
      const cx = num(q.cx), cy = num(q.cy), rays = Math.max(3, Math.round(num(q.rays, 24)));
      const inner = num(q.inner, 120), outer = num(q.outer, 520), wdt = num(q.width, 10);
      const colors: string[] = q.colors ?? [ctx.palette.primary ?? '#d4f21c', ctx.palette.accent ?? '#1fb6c1'];
      let s = '';
      for (let i = 0; i < rays; i++) {
        const rp = clamp(clamp(p) * 1.4 - ((i * 7) % rays) / rays * 0.4);
        if (rp <= 0) continue;
        const a = (i / rays) * Math.PI * 2;
        const len = inner + (outer - inner) * (0.6 + 0.4 * ((i * 13) % 5) / 4) * rp;
        const half = (wdt / inner) * 0.5;
        const pts = [
          [cx + Math.cos(a - half) * inner, cy + Math.sin(a - half) * inner],
          [cx + Math.cos(a - half * 2.2) * len, cy + Math.sin(a - half * 2.2) * len],
          [cx + Math.cos(a + half * 2.2) * len, cy + Math.sin(a + half * 2.2) * len],
          [cx + Math.cos(a + half) * inner, cy + Math.sin(a + half) * inner],
        ];
        s += `<polygon points="${pts.map((pp) => pp.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${esc(colors[i % colors.length])}" opacity="${0.85 * rp}"/>`;
      }
      return s;
    }
  }
  return '';
}

/** Approximate bounding box for components, used before the DOM measures them. */
export function componentBBox(l: ComponentLayer, w: number, h: number) {
  const q = l.params;
  switch (l.component) {
    case 'background': return { x: 0, y: 0, w, h };
    case 'rect': return { x: num(q.x), y: num(q.y), w: num(q.w, 100), h: num(q.h, 100) };
    case 'ellipse': return { x: num(q.cx) - num(q.rx, 50), y: num(q.cy) - num(q.ry, 50), w: num(q.rx, 50) * 2, h: num(q.ry, 50) * 2 };
    case 'donut': { const r = num(q.r, 80) + num(q.thickness, 16) / 2; return { x: num(q.cx) - r, y: num(q.cy) - r, w: r * 2, h: r * 2 }; }
    case 'bars': return { x: num(q.x), y: num(q.y), w: num(q.w, 600), h: num(q.h, 300) };
    case 'speedLines': return { x: num(q.x), y: num(q.y), w: num(q.w, w), h: num(q.count, 7) * (num(q.gap, 10) + num(q.thickness, 3)) };
    case 'qr': return { x: num(q.x), y: num(q.y), w: num(q.size, 240), h: num(q.size, 240) };
    case 'burst': return { x: num(q.cx) - num(q.outer, 520), y: num(q.cy) - num(q.outer, 520), w: num(q.outer, 520) * 2, h: num(q.outer, 520) * 2 };
    case 'line': return { x: Math.min(num(q.x1), num(q.x2)), y: Math.min(num(q.y1), num(q.y2)), w: Math.abs(num(q.x2) - num(q.x1)), h: Math.abs(num(q.y2) - num(q.y1)) };
    default: return undefined;
  }
}
