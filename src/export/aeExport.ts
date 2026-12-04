// Export a project as an After Effects build script (.jsx) plus artwork files.
// Running the script in After Effects (File > Scripts > Run Script File) rebuilds every scene as a comp
// with layers, parenting, keyframes and easing, and a master comp that plays the scenes in order.
import { propValue } from '../model/animate';
import { Ease, Keyframe, Layer, Project, PropName, StylePack, TextLayer } from '../model/types';
import { renderMeasure } from '../render/scene';
import { fontCss } from './exporter';
import { AE_RUNTIME } from './aeRuntime';

export interface AeFile { path: string; base64?: string; text?: string }

interface AeKey { t: number; v: number; e: Ease }

interface Measured { ctm: DOMMatrix; world: { x: number; y: number; w: number; h: number } }

const WEIGHTS: Record<number, string> = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };
export function psFontName(family: string, weight: number, italic?: boolean): string {
  const w = WEIGHTS[Math.round(weight / 100) * 100] ?? 'Regular';
  const style = italic ? (w === 'Regular' ? 'Italic' : `${w}Italic`) : w;
  return `${family.replace(/\s+/g, '')}-${style}`;
}

function loadImg(svg: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const i = new Image();
    i.onload = () => { URL.revokeObjectURL(url); res(i); };
    i.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not draw a layer for After Effects.')); };
    i.src = url;
  });
}

async function rasterCrop(svgInner: string, p: Project, box: { x: number; y: number; w: number; h: number }, scale: number): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${p.width}" height="${p.height}" viewBox="0 0 ${p.width} ${p.height}">${svgInner}</svg>`;
  const img = await loadImg(svg);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(box.w * scale));
  c.height = Math.max(1, Math.ceil(box.h * scale));
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, -box.x * scale, -box.y * scale, p.width * scale, p.height * scale);
  return c.toDataURL('image/png').split(',')[1];
}

function track(l: Layer, prop: PropName): Keyframe[] | null {
  const t = l.tracks[prop];
  return t && t.length ? t : null;
}

/** Merge tracks of several props into one key list, computing the combined value at each key time. */
function combined(l: Layer, props: PropName[], f: (t: number) => number): AeKey[] | null {
  const times = new Map<number, Ease>();
  for (const p of props) for (const k of l.tracks[p] ?? []) if (!times.has(k.t)) times.set(k.t, k.ease);
  if (!times.size) return null;
  return [...times.entries()].sort((a, b) => a[0] - b[0]).map(([t, e]) => ({ t, v: f(t), e }));
}

export async function buildAfterEffects(p: Project, style: StylePack | null, onProgress: (msg: string) => void): Promise<{ files: AeFile[]; notes: string[] }> {
  const files: AeFile[] = [];
  const notes: string[] = [];
  const css = fontCss(style);
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden';
  document.body.appendChild(host);
  let fileN = 0;
  const assetFile = new Map<string, string>();

  const comps: any[] = [];
  const lists: { name: string; layers: Layer[]; duration: number; isChrome: boolean }[] = [
    ...p.scenes.map((s) => ({ name: s.name, layers: s.layers, duration: s.duration, isChrome: false })),
  ];
  const total = p.scenes.reduce((a, s) => a + s.duration, 0);
  if (p.chrome.length) lists.push({ name: 'Brand chrome', layers: p.chrome, duration: total, isChrome: true });

  for (let si = 0; si < lists.length; si++) {
    const sc = lists[si];
    onProgress(`Preparing "${sc.name}" (${si + 1} of ${lists.length})…`);
    const byId = new Map(sc.layers.map((l) => [l.id, l]));
    const visible = (l: Layer): boolean => l.visible && (!l.parentId || visible(byId.get(l.parentId)!));

    // Measure every layer in its neutral pose.
    host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}" height="${p.height}" viewBox="0 0 ${p.width} ${p.height}" style="position:absolute;left:0;top:0">${renderMeasure(p, style, sc.layers, { fontCss: css, assetHref: (id) => p.assets[id]?.dataUrl ?? '' })}</svg>`;
    const root = host.querySelector('svg')!;
    const rb = root.getBoundingClientRect();
    const meas = new Map<string, Measured>();
    host.querySelectorAll('[data-content]').forEach((el) => {
      const g = el as SVGGraphicsElement;
      const r = g.getBoundingClientRect();
      meas.set(el.getAttribute('data-content')!, { ctm: g.getCTM() ?? new DOMMatrix(), world: { x: r.left - rb.left, y: r.top - rb.top, w: r.width, h: r.height } });
    });
    host.innerHTML = '';

    const ancestors = (l: Layer): Layer[] => {
      const out: Layer[] = [];
      let c = l.parentId ? byId.get(l.parentId) : undefined;
      while (c) { out.unshift(c); c = c.parentId ? byId.get(c.parentId) : undefined; }
      return out;
    };

    const outLayers: any[] = [];
    const used = new Set<string>();
    const uniq = (n: string) => {
      let name = n, k = 1;
      while (used.has(name)) name = `${n} (${++k})`;
      used.add(name);
      return name;
    };
    const aeName = new Map<string, string>();
    const pivotWorld = new Map<string, { x: number; y: number }>();

    // Walk in paint order (back to front), parents before children.
    const ordered: Layer[] = [];
    const walk = (pid: string | null) => { for (const l of sc.layers.filter((x) => x.parentId === pid)) { ordered.push(l); walk(l.id); } };
    walk(null);

    for (const l of ordered) {
      if (!visible(l)) continue;
      const m = meas.get(l.id);
      if (!m) continue; // nothing rendered (e.g. empty)
      const k = Math.sqrt(Math.abs(m.ctm.a * m.ctm.d - m.ctm.b * m.ctm.c)) || 1;
      const bb = l.bbox ?? { x: 0, y: 0, w: 0, h: 0 };
      const pivLocal = l.anchor ?? { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
      const piv = new DOMPoint(pivLocal.x, pivLocal.y).matrixTransform(m.ctm);
      pivotWorld.set(l.id, { x: piv.x, y: piv.y });
      const parent = l.parentId ? byId.get(l.parentId) : undefined;
      const pp = parent ? pivotWorld.get(parent.id) ?? { x: 0, y: 0 } : { x: 0, y: 0 };
      const name = uniq(l.name || l.kind);
      aeName.set(l.id, name);
      const anc = ancestors(l);

      const entry: any = {
        name, parent: parent ? aeName.get(parent.id) : null, inP: Math.max(0, l.start), outP: Math.min(l.end, sc.duration),
        pos: [piv.x - pp.x, piv.y - pp.y], anim: {},
      };
      // Position keys: offsets are in the parent's local space, scaled into comp pixels.
      const px = combined(l, ['x'], (t) => piv.x - pp.x + propValue(l, 'x', t) * k);
      const py = combined(l, ['y'], (t) => piv.y - pp.y + propValue(l, 'y', t) * k);
      entry.pos = [piv.x - pp.x + propValue(l, 'x', 0) * k, piv.y - pp.y + propValue(l, 'y', 0) * k];
      if (px) entry.anim.x = px;
      if (py) entry.anim.y = py;
      const rot = track(l, 'rotation');
      entry.rot = propValue(l, 'rotation', 0);
      if (rot) entry.anim.rot = rot.map((kk) => ({ t: kk.t, v: kk.v, e: kk.ease }));

      const opac = track(l, 'opacity');
      const blurT = track(l, 'blur');
      const draw = [l, ...anc].some((a) => track(a, 'draw'));
      const prog = l.kind === 'component' && !!track(l, 'progress');
      const ancOpacity = anc.filter((a) => track(a, 'opacity') || (a.base.opacity ?? 1) !== 1).map((a) => aeName.get(a.id));
      const ancBlur = anc.filter((a) => track(a, 'blur') || (a.base.blur ?? 0) > 0).map((a) => aeName.get(a.id));
      if (anc.some((a) => track(a, 'wipe'))) notes.push(`"${sc.name}" › ${l.name}: a wipe on its group is not carried over. Add a Linear Wipe in After Effects if needed.`);

      if (l.kind === 'group') {
        entry.type = 'null';
        entry.scaleBase = 100;
        entry.opacitySlider = { v: propValue(l, 'opacity', 0) * 100, keys: opac?.map((kk) => ({ t: kk.t, v: kk.v * 100, e: kk.ease })) ?? null };
        entry.blurSlider = { v: propValue(l, 'blur', 0) * 2 * k, keys: blurT?.map((kk) => ({ t: kk.t, v: kk.v * 2 * k, e: kk.ease })) ?? null };
        if (track(l, 'draw')) notes.push(`"${sc.name}" › ${l.name}: draw-on is baked into the pieces inside this group as image sequences.`);
      } else {
        entry.opacity = propValue(l, 'opacity', 0) * 100;
        if (opac) entry.anim.opacity = opac.map((kk) => ({ t: kk.t, v: kk.v * 100, e: kk.ease }));
        entry.blur = propValue(l, 'blur', 0) * 2 * k;
        if (blurT) entry.anim.blur = blurT.map((kk) => ({ t: kk.t, v: kk.v * 2 * k, e: kk.ease }));
        entry.opacityFrom = ancOpacity;
        entry.blurFrom = ancBlur;
        const wipe = track(l, 'wipe');
        if (wipe || (l.base.wipe ?? 1) < 1) {
          const dir = l.wipeDir ?? 'left';
          entry.wipe = { angle: dir === 'left' ? 270 : dir === 'right' ? 90 : dir === 'up' ? 0 : dir === 'down' ? 180 : 270, keys: (wipe ?? [{ t: 0, v: l.base.wipe ?? 1, ease: null }]).map((kk) => ({ t: kk.t, v: (1 - kk.v) * 100, e: kk.ease })) };
          if (dir === 'center') notes.push(`"${sc.name}" › ${l.name}: "wipe from centre" became a left-to-right wipe.`);
        }

        if (l.kind === 'text') {
          const tl = l as TextLayer;
          const plain: string[] = [];
          const highlights: [number, number][] = [];
          let idx = 0;
          tl.text.split('\n').forEach((line, li) => {
            if (li) { plain.push('\r'); idx++; }
            const parts = line.split('*');
            parts.forEach((part, pi) => {
              const s = tl.uppercase ? part.toUpperCase() : part;
              if (pi % 2 === 1 && s.length) highlights.push([idx, s.length]);
              plain.push(s);
              idx += s.length;
            });
          });
          entry.type = 'text';
          entry.text = {
            str: plain.join(''), font: psFontName(tl.fontFamily, tl.fontWeight, tl.italic), family: tl.fontFamily, size: tl.fontSize * k, color: tl.color, highlight: tl.highlight, highlights,
            leading: tl.fontSize * tl.lineHeight * k, tracking: ((tl.letterSpacing ?? 0) / tl.fontSize) * 1000,
            justify: tl.align === 'middle' ? 'center' : tl.align === 'end' ? 'right' : 'left',
          };
          const origin = new DOMPoint(tl.px, tl.py).matrixTransform(m.ctm);
          entry.anchorPt = [piv.x - origin.x, piv.y - origin.y];
          entry.scaleBase = 100;
          const rev = track(l, 'reveal');
          if (rev) entry.reveal = { basedOn: tl.revealMode === 'chars' ? 1 : tl.revealMode === 'lines' ? 4 : 3, keys: rev.map((kk) => ({ t: kk.t, v: kk.v * 100, e: kk.ease })) };
          else if ((l.base.reveal ?? 1) < 1) entry.reveal = { basedOn: 3, keys: [{ t: 0, v: (l.base.reveal ?? 1) * 100, e: null }] };
        } else if (l.kind === 'image' && !draw) {
          const asset = p.assets[l.assetId];
          let file = assetFile.get(l.assetId);
          if (!file && asset) {
            const ext = asset.mime.includes('jpeg') ? 'jpg' : asset.mime.split('/')[1]?.replace('svg+xml', 'svg') || 'png';
            file = `assets/image_${++fileN}.${ext}`;
            files.push({ path: file, base64: asset.dataUrl.split(',')[1] });
            assetFile.set(l.assetId, file);
          }
          entry.type = 'footage';
          entry.file = file;
          const tl2 = new DOMPoint(l.px, l.py).matrixTransform(m.ctm);
          const sx = (l.w * k) / (asset?.w ?? l.w);
          entry.scaleBase = sx * 100;
          entry.anchorPt = [(piv.x - tl2.x) / sx, (piv.y - tl2.y) / sx];
        } else {
          // Rasterise the piece in its neutral pose, cropped to its bounds.
          const pad = 12 + (l.kind === 'component' && l.component === 'rect' && (l as any).params.shadow ? 30 : 0);
          const box = { x: Math.floor(m.world.x - pad), y: Math.floor(m.world.y - pad), w: Math.ceil(m.world.w + pad * 2), h: Math.ceil(m.world.h + pad * 2) };
          const scale = box.w * box.h > 1.2e6 ? 1 : 2;
          const only = new Set([l.id, ...anc.map((a) => a.id)]);
          const href = (id: string) => p.assets[id]?.dataUrl ?? '';
          if (draw || prog) {
            // Code-driven animation (charts, counters, draw-on lines) becomes an image sequence.
            const times = [l, ...anc].flatMap((a) => [...(a.tracks.draw ?? []), ...(a === l ? a.tracks.progress ?? [] : [])]).map((kk) => kk.t);
            const a = Math.max(0, Math.min(...times)), b = Math.min(sc.duration, Math.max(...times));
            const n = Math.max(1, Math.round((b - a) * p.fps) + 1);
            const base = `assets/seq_${++fileN}`;
            for (let i = 0; i < n; i++) {
              const t = a + i / p.fps;
              const inner = renderMeasure(p, style, sc.layers, { only, at: t, fontCss: css, assetHref: href });
              files.push({ path: `${base}/frame_${String(i).padStart(5, '0')}.png`, base64: await rasterCrop(inner, p, box, scale) });
            }
            entry.type = 'sequence';
            entry.file = `${base}/frame_00000.png`;
            entry.seqStart = a;
            entry.seqDur = n / p.fps;
          } else {
            const inner = renderMeasure(p, style, sc.layers, { only, fontCss: css, assetHref: href });
            const file = `assets/piece_${++fileN}.png`;
            files.push({ path: file, base64: await rasterCrop(inner, p, box, scale) });
            entry.type = 'footage';
            entry.file = file;
          }
          entry.scaleBase = 100 / scale;
          entry.anchorPt = [(piv.x - box.x) * scale, (piv.y - box.y) * scale];
        }
      }
      if (entry.type === 'null') entry.anchorPt = [0, 0];
      // Scale (uniform x per-axis), as percentages.
      const sc0 = (t: number) => [propValue(l, 'scale', t) * propValue(l, 'scaleX', t), propValue(l, 'scale', t) * propValue(l, 'scaleY', t)];
      entry.scale = sc0(0).map((v) => v * entry.scaleBase);
      const sk = combined(l, ['scale', 'scaleX', 'scaleY'], (t) => 0);
      if (sk) entry.anim.scale = sk.map((kk) => ({ t: kk.t, v: sc0(kk.t).map((v) => v * entry.scaleBase), e: kk.e }));
      outLayers.push(entry);
    }
    comps.push({ name: sc.name, duration: sc.duration, layers: outLayers, chrome: sc.isChrome });
  }
  document.body.removeChild(host);

  let audio: string | null = null;
  if (p.audio && p.assets[p.audio.assetId]) {
    const a = p.assets[p.audio.assetId];
    const ext = a.name.split('.').pop() || 'mp3';
    audio = `assets/audio.${ext}`;
    files.push({ path: audio, base64: a.dataUrl.split(',')[1] });
  }

  const data = {
    name: p.name || 'Offline Animator export', width: p.width, height: p.height, fps: p.fps,
    comps, transitions: p.scenes.map((s) => s.transitionIn), audio, audioOffset: p.audio?.offset ?? 0,
  };
  const jsx = `// Built by Offline Animator. In After Effects: File > Scripts > Run Script File..., then pick this file.\n// Keep it next to the "assets" folder.\n#target aftereffects\nvar OA_DATA = ${JSON.stringify(data)};\n${AE_RUNTIME}`;
  files.push({ path: 'Build in After Effects.jsx', text: jsx });

  const readme = [
    'Offline Animator: After Effects export',
    '',
    '1. Open After Effects (2022 or newer recommended).',
    '2. File > Scripts > Run Script File... and choose "Build in After Effects.jsx" in this folder.',
    '3. A folder named after your project appears in the Project panel, with one comp per scene',
    '   and a "MASTER" comp that plays them in order.',
    '',
    'What carries over: layer order, groups (as null parents), position, scale, rotation, opacity, blur,',
    'wipes (Linear Wipe effect), timing, keyframe easing, and text as editable text layers with word reveals.',
    'Charts, counters and draw-on lines arrive as image sequences, so their timing is fixed.',
    '',
    'Fonts: install the fonts used by your style (for example Barlow Condensed and Inter) on this computer',
    'so After Effects can find them. Highlighted words keep their colour in After Effects 2024 and newer.',
    '',
    ...(notes.length ? ['Notes for this export:', ...Array.from(new Set(notes)).map((n) => ' - ' + n)] : []),
  ].join('\r\n');
  files.push({ path: 'READ ME.txt', text: readme });
  return { files, notes };
}
