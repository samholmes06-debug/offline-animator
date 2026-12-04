import { Project, StylePack } from '../model/types';
import { projectDuration, renderFrame } from '../render/scene';

export function fontCss(style: StylePack | null): string {
  if (!style) return '';
  return style.fonts
    .filter((f) => f.dataUrl)
    .map((f) => `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:${f.style};src:url(${f.dataUrl});}`)
    .join('');
}

export interface ExportOptions {
  format: 'mp4' | 'mov' | 'gif' | 'png';
  scale: number; // 1 = project size
  fps: number;
  range: 'all' | { from: number; to: number };
  includeAudio: boolean;
  transparent: boolean;
  testPath?: string;
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('A frame could not be drawn. An imported file may contain unsupported content.')); };
    img.src = url;
  });
}

/** Rasterise one frame to RGBA pixels, exactly as the export sees it. */
export async function rasterFrame(p: Project, style: StylePack | null, T: number, w: number, h: number, transparent: boolean, css: string, canvas?: HTMLCanvasElement) {
  const svg = renderFrame(p, style, T, { forExport: true, assetHref: (id) => p.assets[id]?.dataUrl ?? '', fontCss: css, transparent });
  const img = await loadSvg(svg);
  const c = canvas ?? document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export async function runExport(
  p: Project,
  style: StylePack | null,
  o: ExportOptions,
  onProgress: (done: number, total: number) => void,
  shouldCancel: () => boolean,
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const api = (window as any).api;
  const w = Math.round((p.width * o.scale) / 2) * 2;
  const h = Math.round((p.height * o.scale) / 2) * 2;
  const total = projectDuration(p);
  const from = o.range === 'all' ? 0 : o.range.from;
  const to = o.range === 'all' ? total : o.range.to;
  const frames = Math.max(1, Math.round((to - from) * o.fps));
  const audioAsset = o.includeAudio && p.audio ? p.assets[p.audio.assetId] : null;
  const begun = await api.exportBegin({
    format: o.format, width: w, height: h, fps: o.fps, name: p.name.replace(/[^\w\- ]+/g, '') || 'export', testPath: o.testPath,
    audio: audioAsset ? { dataUrl: audioAsset.dataUrl, offset: (p.audio!.offset ?? 0) - from, volume: p.audio!.volume ?? 1 } : null,
  });
  if (!begun) return { ok: false, error: 'Cancelled' };
  const css = fontCss(style);
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  const transparent = o.transparent && (o.format === 'mov' || o.format === 'png');
  const svgAt = (T: number) => renderFrame(p, style, T, { forExport: true, assetHref: (id) => p.assets[id]?.dataUrl ?? '', fontCss: css, transparent });
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  try {
    // Decode the next frame while the current one is being encoded.
    let next = loadSvg(svgAt(from));
    for (let i = 0; i < frames; i++) {
      if (shouldCancel()) {
        next.catch(() => {});
        await api.exportEnd(true);
        return { ok: false, error: 'Cancelled' };
      }
      const img = await next;
      if (i + 1 < frames) next = loadSvg(svgAt(from + (i + 1) / o.fps));
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h);
      await api.exportFrame(new Uint8Array(data.data.buffer));
      onProgress(i + 1, frames);
    }
  } catch (e: any) {
    await api.exportEnd(true);
    return { ok: false, error: e?.message ?? String(e) };
  }
  return api.exportEnd(false);
}
