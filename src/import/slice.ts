import { uid } from '../model/animate';
import { Asset, ImageLayer } from '../model/types';

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('image load failed'));
    i.src = src;
  });
}

export type PunchMode = 'keep' | 'transparent' | 'fill';

/**
 * Cut a rectangle (canvas coordinates) out of an image layer into its own image layer.
 * With punch mode "transparent" or "fill", the area is also removed from the original
 * so the new piece can animate in without a copy showing underneath.
 */
export async function sliceImageLayer(
  layer: ImageLayer,
  asset: Asset,
  rect: { x: number; y: number; w: number; h: number },
  punch: PunchMode,
  name: string,
): Promise<{ piece: Asset; pieceLayer: ImageLayer; base?: Asset }> {
  const img = await loadImg(asset.dataUrl);
  const sx = img.naturalWidth / layer.w, sy = img.naturalHeight / layer.h;
  // clamp rect to the layer
  const x0 = Math.max(rect.x, layer.px), y0 = Math.max(rect.y, layer.py);
  const x1 = Math.min(rect.x + rect.w, layer.px + layer.w), y1 = Math.min(rect.y + rect.h, layer.py + layer.h);
  if (x1 - x0 < 2 || y1 - y0 < 2) throw new Error('The selection does not overlap the image.');
  const ix = Math.round((x0 - layer.px) * sx), iy = Math.round((y0 - layer.py) * sy);
  const iw = Math.round((x1 - x0) * sx), ih = Math.round((y1 - y0) * sy);

  const c = document.createElement('canvas');
  c.width = iw; c.height = ih;
  c.getContext('2d')!.drawImage(img, ix, iy, iw, ih, 0, 0, iw, ih);
  const piece: Asset = { id: uid('A'), name, mime: 'image/png', dataUrl: c.toDataURL('image/png'), w: iw, h: ih };
  const pieceLayer: ImageLayer = {
    id: uid('L'), kind: 'image', name, parentId: layer.parentId, visible: true,
    start: layer.start, end: layer.end, base: {}, tracks: {}, anchor: null,
    assetId: piece.id, px: x0, py: y0, w: x1 - x0, h: y1 - y0,
  };

  let base: Asset | undefined;
  if (punch !== 'keep') {
    const b = document.createElement('canvas');
    b.width = img.naturalWidth; b.height = img.naturalHeight;
    const ctx = b.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    if (punch === 'transparent') {
      ctx.clearRect(ix, iy, iw, ih);
    } else {
      inpaint(ctx, ix, iy, iw, ih, b.width, b.height);
    }
    base = { ...asset, id: uid('A'), dataUrl: b.toDataURL('image/png'), mime: 'image/png' };
  }
  return { piece, pieceLayer, base };
}

/** Fill a rectangle by blending the pixels around its edges, so gradients continue smoothly. */
function inpaint(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, W: number, H: number) {
  const m = 2;
  const x0 = x - m, x1 = x + w - 1 + m, y0 = y - m, y1 = y + h - 1 + m;
  const hasL = x0 >= 0, hasR = x1 < W, hasT = y0 >= 0, hasB = y1 < H;
  const all = ctx.getImageData(0, 0, W, H);
  const px = (X: number, Y: number) => { const i = (Math.min(H - 1, Math.max(0, Y)) * W + Math.min(W - 1, Math.max(0, X))) * 4; return [all.data[i], all.data[i + 1], all.data[i + 2], all.data[i + 3]]; };
  const L: number[][] = [], R: number[][] = [], T: number[][] = [], B: number[][] = [];
  for (let j = 0; j < h; j++) { L.push(px(x0, y + j)); R.push(px(x1, y + j)); }
  for (let i = 0; i < w; i++) { T.push(px(x + i, y0)); B.push(px(x + i, y1)); }
  const out = ctx.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const u = (i + 1) / (w + 1), v = (j + 1) / (h + 1);
      let hc: number[] | null = null, vc: number[] | null = null;
      if (hasL && hasR) hc = L[j].map((c, k) => c * (1 - u) + R[j][k] * u); else if (hasL) hc = L[j]; else if (hasR) hc = R[j];
      if (hasT && hasB) vc = T[i].map((c, k) => c * (1 - v) + B[i][k] * v); else if (hasT) vc = T[i]; else if (hasB) vc = B[i];
      let c: number[];
      if (hc && vc) {
        const dh = Math.max(1, Math.min(u, 1 - u) * w), dv = Math.max(1, Math.min(v, 1 - v) * h);
        const wh = 1 / dh, wv = 1 / dv;
        c = hc.map((a, k) => (a * wh + vc![k] * wv) / (wh + wv));
      } else c = hc ?? vc ?? [0, 0, 0, 0];
      const o = (j * w + i) * 4;
      out.data[o] = c[0]; out.data[o + 1] = c[1]; out.data[o + 2] = c[2]; out.data[o + 3] = c[3];
    }
  }
  ctx.putImageData(out, x, y);
}
