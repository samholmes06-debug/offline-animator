import React, { useEffect, useRef, useState } from 'react';
import { defaultComponentParams, textLayer, comp } from '../model/factory';
import { activeDuration, newProject, useStore } from '../model/store';
import { TEMPLATES } from '../model/templates';
import { ComponentType, Project } from '../model/types';
import { addBrandChrome, addLayers, addTemplate, importFiles } from './actions';

const api = (window as any).api;

const COMPONENTS: [ComponentType, string][] = [
  ['rect', 'Rectangle / card'], ['ellipse', 'Circle'], ['line', 'Line'], ['path', 'Curved path (dotted, travelling dot)'],
  ['donut', 'Donut / ring chart'], ['bars', 'Bar chart'], ['counter', 'Counting number'], ['speedLines', 'Speed lines'],
  ['burst', 'Radial burst'], ['qr', 'QR code'], ['background', 'Background gradient'],
];

export function Toolbar({ onPdf, onExport }: { onPdf: (f: File) => void; onExport: () => void }) {
  const [menu, setMenu] = useState<null | 'add' | 'tpl'>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const style = useStore((s) => s.style);
  const styles = useStore((s) => s.styles);
  const past = useStore((s) => s.past.length);
  const future = useStore((s) => s.future.length);

  const save = async (saveAs = false) => {
    const st = useStore.getState();
    const path = await api.saveProject(JSON.stringify(st.project), st.filePath, saveAs);
    if (path) { st.markSaved(path); st.setStatus(`Saved to ${path}`); }
  };
  useEffect(() => { (window as any).__save = save; });

  const open = async () => {
    const r = await api.openProject();
    if (!r) return;
    try {
      const p = JSON.parse(r.json) as Project;
      if (p.version !== 1 || !Array.isArray(p.scenes)) throw new Error('Not an Offline Animator project.');
      const st = useStore.getState();
      const s = st.styles.find((x) => x.id === p.styleId);
      if (s) st.setStyle(s);
      st.load(p, r.path);
      st.setStatus(`Opened ${r.path}`);
    } catch (e: any) {
      useStore.getState().setStatus(`Could not open: ${e.message}`);
    }
  };

  const addText = () => {
    const st = useStore.getState();
    const p = st.project;
    addLayers([textLayer({ style: st.style, duration: activeDuration(p, st.scene) }, { text: 'Your text, *highlight* words with stars', px: 160, py: p.height / 2, fontSize: 64, fontWeight: 700 })]);
    setMenu(null);
  };
  const addComp = (t: ComponentType) => {
    const st = useStore.getState();
    const p = st.project;
    const c = comp({ style: st.style, duration: activeDuration(p, st.scene) }, t, defaultComponentParams(t, st.style, p.width, p.height), COMPONENTS.find((x) => x[0] === t)?.[1]);
    addLayers([c]);
    setMenu(null);
  };

  return (
    <div className="top" onClick={() => menu && setMenu(null)}>
      <span className="title">Offline Animator</span>
      <button onClick={() => { if (!useStore.getState().dirty || confirm('Discard unsaved changes?')) useStore.getState().load(newProject(style), null); }}>New</button>
      <button onClick={open}>Open</button>
      <button onClick={() => save(false)} title="Ctrl+S">Save</button>
      <button onClick={() => save(true)}>Save as</button>
      <span style={{ width: 10 }} />
      <button className="primary" onClick={() => fileRef.current?.click()}>Import artwork</button>
      <input ref={fileRef} type="file" multiple hidden accept=".svg,.pdf,.ai,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.aac,.ogg"
        onChange={async (e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; await importFiles(fs, onPdf); }} />
      <div style={{ position: 'relative' }}>
        <button onClick={(e) => { e.stopPropagation(); setMenu(menu === 'add' ? null : 'add'); }}>Add ▾</button>
        {menu === 'add' && (
          <div className="menu" style={{ top: 30, left: 0 }} onClick={(e) => e.stopPropagation()}>
            <div className="item" onClick={addText}>Text</div>
            <div className="sep" />
            <div className="hdr">Shapes, charts and diagrams</div>
            {COMPONENTS.map(([t, label]) => <div key={t} className="item" onClick={() => addComp(t)}>{label}</div>)}
            <div className="sep" />
            <div className="item" onClick={() => { addBrandChrome(); setMenu(null); }}>Brand chrome from style (logo, corner, footer)</div>
          </div>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <button onClick={(e) => { e.stopPropagation(); setMenu(menu === 'tpl' ? null : 'tpl'); }}>Templates ▾</button>
        {menu === 'tpl' && (
          <div className="menu" style={{ top: 30, left: 0 }} onClick={(e) => e.stopPropagation()}>
            <div className="hdr">Adds a ready-animated scene in the current style</div>
            {TEMPLATES.map((t) => <div key={t.name} className="item" onClick={() => { addTemplate(t); setMenu(null); }}>{t.name}</div>)}
          </div>
        )}
      </div>
      <span style={{ width: 10 }} />
      <button className="icon" disabled={!past} onClick={() => useStore.getState().undo()} title="Undo (Ctrl+Z)">↶</button>
      <button className="icon" disabled={!future} onClick={() => useStore.getState().redo()} title="Redo (Ctrl+Y)">↷</button>
      <span className="spacer" />
      <label>Style</label>
      <select value={style?.id ?? ''} onChange={(e) => {
        const s = styles.find((x) => x.id === e.target.value) ?? null;
        useStore.getState().setStyle(s);
        useStore.getState().update((p) => { p.styleId = s?.id ?? ''; });
        useStore.getState().setStatus('Style changed. New templates and shapes use it; existing layers keep their colours.');
      }}>
        {styles.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        {!styles.length && <option value="">No style packs found</option>}
      </select>
      {api?.web ? (
        <button title="Load a style pack folder (style.json, fonts, chrome.svg)" onClick={async () => {
          try {
            const extra = await api.loadStyleFolder();
            const { registerFonts } = await import('./App');
            await registerFonts(extra);
            const all = await api.listStyles();
            useStore.getState().setStyles(all);
            useStore.getState().setStatus('Style pack loaded. Pick it from the Style list.');
          } catch (e: any) { useStore.getState().setStatus(e.message); }
        }}>Load style…</button>
      ) : <button onClick={() => api.openStylesFolder()} title="Open the folder where you can add your own style packs">Styles folder</button>}
      <button className="primary" onClick={onExport}>Export</button>
    </div>
  );
}
