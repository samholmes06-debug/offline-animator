import React, { useEffect, useState } from 'react';
import { makeImageAsset, imageLayerFor, openPdf, pdfPageToPng, pdfPageToSvg, pdfThumbs, PdfPage } from '../import/fileImport';
import { importSvgString } from '../import/svgImport';
import { activeDuration, newScene, useStore } from '../model/store';
import { Layer } from '../model/types';

type Mode = 'vector' | 'image';

export function PdfDialog({ file, onClose }: { file: File; onClose: () => void }) {
  const [doc, setDoc] = useState<any>(null);
  const [pages, setPages] = useState<PdfPage[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set([1]));
  const [mode, setMode] = useState<Mode>('vector');
  const [asScenes, setAsScenes] = useState(true);
  const [busy, setBusy] = useState('Reading PDF…');
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const d = await openPdf(await file.arrayBuffer());
        setDoc(d);
        const th = await pdfThumbs(d);
        setPages(th);
        setSel(new Set(th.map((p) => p.index)));
        setBusy('');
      } catch (e: any) {
        setErr(`Could not read this file as a PDF: ${e?.message ?? e}. If it is an Illustrator file, re-save it with "Create PDF compatible file" ticked, or export it as SVG.`);
        setBusy('');
      }
    })();
  }, [file]);

  const run = async () => {
    const st = useStore.getState();
    const p = st.project;
    const chosen = pages.filter((pg) => sel.has(pg.index));
    let firstScene: number | null = null;
    try {
      for (const pg of chosen) {
        setBusy(`Importing page ${pg.index} of ${pages.length}…`);
        const name = `${file.name.replace(/\.[^.]+$/, '')} p${pg.index}`;
        const dur = asScenes ? 6 : activeDuration(p, st.scene);
        let newLayers: Layer[] = [];
        let defs = '';
        let assets: any[] = [];
        if (mode === 'vector') {
          try {
            const svg = await pdfPageToSvg(doc, pg.index);
            const res = importSvgString(svg, name, p.width, p.height, dur);
            newLayers = res.layers;
            defs = res.defs;
          } catch (e) {
            console.warn('vector import failed, falling back to image', e);
          }
        }
        if (!newLayers.length) {
          const png = await pdfPageToPng(doc, pg.index, p.width);
          const asset = await makeImageAsset(png, `${name}.png`);
          assets = [asset];
          newLayers = [imageLayerFor(asset, p.width, p.height, dur, true)];
        }
        st.update((pp) => {
          for (const a of assets) pp.assets[a.id] = a;
          pp.defs += defs;
          if (asScenes) {
            const scn = newScene(st.style, pp.width, pp.height, name, dur);
            scn.layers.push(...newLayers);
            const at = typeof st.scene === 'number' ? st.scene + 1 + chosen.indexOf(pg) : pp.scenes.length;
            pp.scenes.splice(at, 0, scn);
            if (firstScene === null) firstScene = at;
          } else {
            const L = st.scene === 'chrome' ? pp.chrome : pp.scenes[st.scene as number].layers;
            L.push(...newLayers);
          }
        });
      }
      if (asScenes && firstScene !== null) st.setScene(firstScene);
      st.setStatus(mode === 'vector'
        ? 'PDF imported as separate layers. Expand the groups in the Layers list to animate individual pieces.'
        : 'PDF imported as images. Use Slice to cut out the pieces you want to animate.');
      onClose();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
      setBusy('');
    }
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal">
        <h2>Import {file.name}</h2>
        {err && <div style={{ color: 'var(--danger)' }}>{err}</div>}
        {busy && <div className="muted">{busy}</div>}
        {pages.length > 0 && (
          <>
            <div className="row"><span className="grow muted">{sel.size} of {pages.length} pages selected</span>
              <button onClick={() => setSel(new Set(pages.map((p) => p.index)))}>All</button>
              <button onClick={() => setSel(new Set())}>None</button></div>
            <div className="pages">
              {pages.map((pg) => (
                <div key={pg.index} className={`page ${sel.has(pg.index) ? 'sel' : ''}`} onClick={() => { const n = new Set(sel); n.has(pg.index) ? n.delete(pg.index) : n.add(pg.index); setSel(n); }}>
                  <img src={pg.thumb} /><div className="small muted">Page {pg.index}</div>
                </div>
              ))}
            </div>
            <div className="section" style={{ padding: 0, border: 'none' }}>
              <label><input type="radio" checked={mode === 'vector'} onChange={() => setMode('vector')} /> Separate layers (text, shapes and images become pieces you can animate). Best for PDFs exported from PowerPoint, Illustrator or InDesign.</label>
              <label><input type="radio" checked={mode === 'image'} onChange={() => setMode('image')} /> One image per page, then cut it up with the Slice tool. Best for scanned or flattened PDFs.</label>
              <label><input type="checkbox" checked={asScenes} onChange={(e) => setAsScenes(e.target.checked)} /> Put each page in its own scene</label>
            </div>
          </>
        )}
        <div className="row"><span className="grow" />
          <button onClick={onClose} disabled={!!busy && !err}>Cancel</button>
          <button className="primary" onClick={run} disabled={!!busy || !sel.size}>Import</button>
        </div>
      </div>
    </div>
  );
}
