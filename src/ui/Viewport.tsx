import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { activeLayers, useStore } from '../model/store';
import { ImageLayer } from '../model/types';
import { renderFrame, renderMeasure, sceneStart } from '../render/scene';
import { PunchMode, sliceImageLayer } from '../import/slice';
import { setProp, storeBBoxes } from './actions';
import { propValue } from '../model/animate';

const blobUrls = new Map<string, string>();
function assetUrl(dataUrl: string | undefined, id: string): string {
  if (!dataUrl) return '';
  let u = blobUrls.get(id);
  if (!u) {
    const [head, b64] = dataUrl.split(',');
    const mime = head.slice(5).split(';')[0];
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    u = URL.createObjectURL(new Blob([arr], { type: mime }));
    blobUrls.set(id, u);
  }
  return u;
}

export function Viewport() {
  const project = useStore((s) => s.project);
  const style = useStore((s) => s.style);
  const scene = useStore((s) => s.scene);
  const time = useStore((s) => s.time);
  const selection = useStore((s) => s.selection);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [boxes, setBoxes] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const [slice, setSlice] = useState(false);
  const [punch, setPunch] = useState<PunchMode>('fill');
  const [sliceRect, setSliceRect] = useState<null | { x: number; y: number; w: number; h: number }>(null);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const k = Math.min((size.w - 40) / project.width, (size.h - 60) / project.height);
  const ox = (size.w - project.width * k) / 2, oy = (size.h - project.height * k) / 2 + 10;

  const svg = useMemo(() => {
    const T = typeof scene === 'number' ? sceneStart(project, scene) + time : time;
    return renderFrame(project, style, T, {
      forExport: false,
      assetHref: (id) => assetUrl(project.assets[id]?.dataUrl, id),
      soloScene: typeof scene === 'number' ? scene : undefined,
    });
  }, [project, style, scene, time]);

  useLayoutEffect(() => {
    if (stage.current) stage.current.innerHTML = svg;
  }, [svg]);

  // Selection boxes from the live DOM.
  useLayoutEffect(() => {
    const host = wrap.current;
    if (!host || !stage.current) return;
    const hb = host.getBoundingClientRect();
    const out: typeof boxes = [];
    for (const id of selection) {
      const el = stage.current.querySelector(`[data-id="${id}"]`) as SVGGraphicsElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width || r.height) { out.push({ x: r.left - hb.left, y: r.top - hb.top, w: r.width, h: r.height }); continue; }
      }
      const l = activeLayers(project, scene).find((x) => x.id === id);
      if (l?.bbox) out.push({ x: ox + l.bbox.x * k, y: oy + l.bbox.y * k, w: l.bbox.w * k, h: l.bbox.h * k });
    }
    setBoxes(out);
  }, [svg, selection, size]);

  // Measure bounding boxes in the neutral pose whenever the layer structure changes.
  const layers = activeLayers(project, scene);
  const structureKey = useMemo(() => JSON.stringify(layers.map((l) => [l.id, l.parentId, (l as any).params, (l as any).text, (l as any).fontSize, (l as any).px, (l as any).py, (l as any).w, (l as any).attrs, (l as any).srcTransform, l.visible])), [layers]);
  useEffect(() => {
    const h = setTimeout(() => {
      const host = measureRef.current;
      if (!host) return;
      host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="${project.width}" height="${project.height}">${renderMeasure(project, style, layers)}</svg>`;
      const res: Record<string, { x: number; y: number; w: number; h: number }> = {};
      host.querySelectorAll('[data-content]').forEach((el) => {
        try {
          const b = (el as SVGGraphicsElement).getBBox();
          if (b.width || b.height) res[el.getAttribute('data-content')!] = { x: b.x, y: b.y, w: b.width, h: b.height };
        } catch { /* not rendered */ }
      });
      host.innerHTML = '';
      storeBBoxes(res);
    }, 120);
    return () => clearTimeout(h);
  }, [structureKey, style]);

  // ----- pointer interaction -----
  const toProject = (e: React.MouseEvent) => {
    const hb = wrap.current!.getBoundingClientRect();
    return { x: (e.clientX - hb.left - ox) / k, y: (e.clientY - hb.top - oy) / k };
  };

  const pickPath = (target: Element): string[] => {
    const path: string[] = [];
    let el: Element | null = target;
    while (el && el !== stage.current) {
      const id = el.getAttribute?.('data-id');
      if (id) path.unshift(id);
      el = el.parentElement;
    }
    return path;
  };

  const drag = useRef<null | { sx: number; sy: number; start: Record<string, { x: number; y: number; m: DOMMatrix | null }> }>(null);

  const onDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const st = useStore.getState();
    if (slice) {
      const p = toProject(e);
      drag.current = { sx: p.x, sy: p.y, start: {} };
      setSliceRect({ x: p.x, y: p.y, w: 0, h: 0 });
      return;
    }
    const layersNow = activeLayers(st.project, st.scene);
    let path = pickPath(e.target as Element).filter((id) => {
      const l = layersNow.find((x) => x.id === id);
      return l && !l.locked;
    });
    if (!path.length) { st.select([]); return; }
    let pick: string;
    if (e.altKey) pick = path[path.length - 1];
    else {
      const inSel = path.findIndex((id) => st.selection.includes(id));
      if (inSel >= 0 && e.detail >= 2) pick = path[Math.min(inSel + 1, path.length - 1)];
      else if (inSel >= 0) pick = path[inSel];
      else {
        const root = layersNow.find((x) => x.id === path[0]);
        pick = root && root.kind === 'group' && root.srcTransform && path.length > 1 ? path[1] : path[0];
      }
    }
    let sel = st.selection;
    if (e.shiftKey || e.ctrlKey) sel = sel.includes(pick) ? sel.filter((x) => x !== pick) : [...sel, pick];
    else if (!sel.includes(pick)) sel = [pick];
    st.select(sel);
    const p = toProject(e);
    const start: Record<string, { x: number; y: number; m: DOMMatrix | null }> = {};
    for (const id of sel) {
      const l = layersNow.find((x) => x.id === id);
      if (!l) continue;
      const el = stage.current?.querySelector(`[data-id="${id}"]`);
      const parent = el?.parentElement as unknown as SVGGraphicsElement | null;
      const rootSvg = stage.current?.querySelector('svg') as SVGSVGElement | null;
      let m: DOMMatrix | null = null;
      if (parent && rootSvg && (parent as any).getCTM) {
        const pc = (parent as any).getCTM() as DOMMatrix | null; // parent -> svg root
        if (pc) m = pc.inverse();
      }
      start[id] = { x: propValue(l, 'x', st.time), y: propValue(l, 'y', st.time), m };
    }
    st.checkpoint();
    drag.current = { sx: p.x, sy: p.y, start };
  };

  const onMove = (e: React.MouseEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toProject(e);
    if (slice) { setSliceRect({ x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) }); return; }
    let dx = p.x - d.sx, dy = p.y - d.sy;
    if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    for (const [id, s] of Object.entries(d.start)) {
      let lx = dx, ly = dy;
      if (s.m) { lx = s.m.a * dx + s.m.c * dy; ly = s.m.b * dx + s.m.d * dy; }
      setProp([id], 'x', Math.round(s.x + lx), false);
      setProp([id], 'y', Math.round(s.y + ly), false);
    }
  };

  const onUp = async () => {
    const d = drag.current;
    drag.current = null;
    if (slice && sliceRect) {
      const st = useStore.getState();
      const r = sliceRect;
      setSliceRect(null);
      if (r.w < 4 || r.h < 4) return;
      const layersNow = activeLayers(st.project, st.scene);
      const target = layersNow.find((l) => st.selection.includes(l.id) && l.kind === 'image') as ImageLayer | undefined
        ?? [...layersNow].reverse().find((l) => l.kind === 'image' && l.visible) as ImageLayer | undefined;
      if (!target) { st.setStatus('Select an image layer first, then drag a box to slice it.'); return; }
      try {
        const n = layersNow.filter((l) => l.name.startsWith(target.name + ' piece')).length + 1;
        const res = await sliceImageLayer(target, st.project.assets[target.assetId], r, punch, `${target.name} piece ${n}`);
        st.update((p) => {
          const L = activeLayers(p, st.scene);
          p.assets[res.piece.id] = res.piece;
          if (res.base) {
            p.assets[res.base.id] = res.base;
            const t = L.find((l) => l.id === target.id) as ImageLayer;
            t.assetId = res.base.id;
          }
          const idx = L.findIndex((l) => l.id === target.id);
          L.splice(idx + 1, 0, res.pieceLayer);
        });
        st.select([target.id]);
        st.setStatus(`Sliced "${res.pieceLayer.name}". Keep dragging boxes to cut more pieces, then animate each one.`);
      } catch (e: any) {
        st.setStatus(e.message);
      }
      return;
    }
    void d;
  };

  return (
    <div ref={wrap} style={{ position: 'absolute', inset: 0, cursor: slice ? 'crosshair' : 'default' }} onMouseDown={onDown} onMouseMove={onMove} onMouseUp={onUp} onMouseLeave={onUp}>
      <div className="viewbar" onMouseDown={(e) => e.stopPropagation()}>
        <span className="pill">{project.width}×{project.height} · {Math.round(k * 100)}%</span>
        <button className={slice ? 'on' : ''} onClick={() => setSlice(!slice)} title="Cut a flat image (PNG, JPG or a PDF page) into separate pieces you can animate">✂ Slice image</button>
        {slice && (
          <select value={punch} onChange={(e) => setPunch(e.target.value as PunchMode)} title="What happens to the area you cut out of the original">
            <option value="fill">Fill hole with surrounding colour</option>
            <option value="transparent">Leave hole transparent</option>
            <option value="keep">Keep original untouched</option>
          </select>
        )}
      </div>
      <div ref={stage} className="stage" style={{ left: ox, top: oy, width: project.width, height: project.height, transform: `scale(${k})` }} />
      <div className="overlay">
        {boxes.map((b, i) => <div key={i} className="selbox" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />)}
        {sliceRect && <div className="slicebox" style={{ left: ox + sliceRect.x * k, top: oy + sliceRect.y * k, width: sliceRect.w * k, height: sliceRect.h * k }} />}
      </div>
      <div ref={measureRef} style={{ position: 'absolute', left: -100000, top: 0, visibility: 'hidden', pointerEvents: 'none' }} />
    </div>
  );
}
