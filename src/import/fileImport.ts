import * as pdfjs from 'pdfjs-dist';
// @ts-ignore - the worker is bundled as text and started from a blob URL (no network, works from a local file)
import workerCode from 'pdfjs-dist/build/pdf.worker.min.js?raw';
import { uid } from '../model/animate';
import { Asset, ImageLayer } from '../model/types';

(pdfjs as any).GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

export function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => rej(new Error('Could not read image'));
    img.src = dataUrl;
  });
}

export async function makeImageAsset(dataUrl: string, name: string): Promise<Asset> {
  const { w, h } = await imageSize(dataUrl);
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'));
  return { id: uid('A'), name, mime, dataUrl, w, h };
}

export function imageLayerFor(asset: Asset, canvasW: number, canvasH: number, duration: number, fillCanvas = false): ImageLayer {
  let w = asset.w ?? 100, h = asset.h ?? 100;
  const k = fillCanvas ? Math.min(canvasW / w, canvasH / h) : Math.min(1, canvasW / w, canvasH / h);
  w *= k; h *= k;
  return {
    id: uid('L'), kind: 'image', name: asset.name.replace(/\.[^.]+$/, ''), parentId: null, visible: true,
    start: 0, end: duration, base: {}, tracks: {}, anchor: null,
    assetId: asset.id, px: (canvasW - w) / 2, py: (canvasH - h) / 2, w, h,
  };
}

export interface PdfPage { index: number; width: number; height: number; thumb: string }

export async function openPdf(data: ArrayBuffer) {
  const doc = await (pdfjs as any).getDocument({ data, isEvalSupported: false, fontExtraProperties: true, disableFontFace: false, useSystemFonts: false }).promise;
  return doc as any;
}

export async function pdfThumbs(doc: any): Promise<PdfPage[]> {
  const out: PdfPage[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const s = 220 / vp.width;
    const v2 = page.getViewport({ scale: s });
    const c = document.createElement('canvas');
    c.width = Math.ceil(v2.width); c.height = Math.ceil(v2.height);
    await page.render({ canvasContext: c.getContext('2d')!, viewport: v2 }).promise;
    out.push({ index: i, width: vp.width, height: vp.height, thumb: c.toDataURL('image/png') });
  }
  return out;
}

/** Render a PDF page to a high resolution PNG. */
export async function pdfPageToPng(doc: any, index: number, targetW: number): Promise<string> {
  const page = await doc.getPage(index);
  const vp1 = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: (targetW * 2) / vp1.width });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  await page.render({ canvasContext: c.getContext('2d')!, viewport: vp, background: 'rgba(0,0,0,0)' }).promise;
  return c.toDataURL('image/png');
}

/** Convert a PDF page to SVG markup so its text, shapes and images become separate layers. */
export async function pdfPageToSvg(doc: any, index: number): Promise<string> {
  const page = await doc.getPage(index);
  const vp = page.getViewport({ scale: 1 });
  const opList = await page.getOperatorList();
  const SVGGraphics = (pdfjs as any).SVGGraphics;
  const gfx = new SVGGraphics(page.commonObjs, page.objs, true);
  gfx.embedFonts = true;
  const el: SVGElement = await gfx.getSVG(opList, vp);
  let s = new XMLSerializer().serializeToString(el);
  // pdf.js uses an "svg:" prefix; normalise to plain SVG.
  s = s.replace(/<(\/?)svg:/g, '<$1').replace(/xmlns:svg=/g, 'xmlns=');
  return s;
}
