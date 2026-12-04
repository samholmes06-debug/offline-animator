import React, { useEffect, useRef, useState } from 'react';
import { activeDuration, newProject, useStore } from '../model/store';
import { StylePack } from '../model/types';
import { deleteSelected, duplicateSelected, groupSelected, importFiles } from './actions';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { PdfDialog } from './PdfDialog';
import { ScenesPanel } from './ScenesPanel';
import { Timeline } from './Timeline';
import { Toolbar } from './Toolbar';
import { Viewport } from './Viewport';
import { sceneStart } from '../render/scene';
import { AudioPlayer } from './audio';

import * as actions from './actions';
import { TEMPLATES } from '../model/templates';
import { runExport, rasterFrame, fontCss } from '../export/exporter';
import * as fileImport from '../import/fileImport';
import * as svgImport from '../import/svgImport';
import * as slice from '../import/slice';
import { buildAfterEffects } from '../export/aeExport';

const api = (window as any).api;
// Automation hooks used by the end-to-end test script.
(window as any).__oa = { useStore, actions, TEMPLATES, runExport, rasterFrame, fontCss, fileImport, svgImport, slice, buildAfterEffects };

export async function registerFonts(styles: StylePack[]) {
  for (const s of styles)
    for (const f of s.fonts) {
      if (!f.dataUrl) continue;
      try {
        const face = new FontFace(f.family, `url(${f.dataUrl})`, { weight: String(f.weight), style: f.style });
        await face.load();
        (document as any).fonts.add(face);
      } catch (e) {
        console.warn('font failed', f.family, e);
      }
    }
}

export function App() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [info, setInfo] = useState<any>(null);
  const status = useStore((s) => s.status);
  const dirty = useStore((s) => s.dirty);
  const filePath = useStore((s) => s.filePath);
  const playing = useStore((s) => s.playing);

  // Load style packs once.
  useEffect(() => {
    (async () => {
      const styles: StylePack[] = api ? await api.listStyles() : [];
      await registerFonts(styles);
      const st = useStore.getState();
      st.setStyles(styles);
      const style = styles[0] ?? null;
      st.setStyle(style);
      st.load(newProject(style), null);
      if (api) setInfo(await api.info());
    })();
  }, []);

  useEffect(() => { api?.setDirty(dirty); }, [dirty]);

  // Playback loop.
  const raf = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const st = useStore.getState();
      const dur = activeDuration(st.project, st.scene);
      let t = st.time + (now - last) / 1000;
      last = now;
      if (t >= dur) {
        // move to next scene when playing through
        if (typeof st.scene === 'number' && st.scene < st.project.scenes.length - 1 && (window as any).__playAll) {
          useStore.setState({ scene: st.scene + 1, time: t - dur, selection: [], kfSel: [] });
          raf.current = requestAnimationFrame(tick);
          return;
        }
        t = dur;
        st.setTime(t);
        st.setPlaying(false);
        return;
      }
      st.setTime(t);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); st.redo(); }
      else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); groupSelected(); }
      else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); (window as any).__save?.(e.shiftKey); }
      else if (e.key === ' ') { e.preventDefault(); (window as any).__playAll = e.shiftKey; st.setPlaying(!st.playing); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.kfSel.length) {
          const sel = st.kfSel;
          st.update((p) => {
            const L = st.scene === 'chrome' ? p.chrome : p.scenes[st.scene as number].layers;
            for (const k of sel) {
              const l = L.find((x) => x.id === k.layerId);
              const tr = l?.tracks[k.prop];
              if (!l || !tr) continue;
              l.tracks[k.prop] = tr.filter((x) => x.id !== k.kfId);
              if (!l.tracks[k.prop]!.length) delete l.tracks[k.prop];
            }
          });
          st.selectKfs([]);
        } else deleteSelected();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const step = (e.shiftKey ? 10 : 1) / st.project.fps;
        st.setTime(Math.max(0, st.time + (e.key === 'ArrowLeft' ? -step : step)));
      } else if (e.key === 'Home') st.setTime(0);
      else if (e.key === 'Escape') st.select([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Drag and drop import anywhere.
  const [drag, setDrag] = useState(false);
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    await importFiles(Array.from(e.dataTransfer.files), setPdfFile);
  };

  const globalT = useStore((s) => (typeof s.scene === 'number' ? sceneStart(s.project, s.scene) + s.time : s.time));

  return (
    <div className="app" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }} onDrop={onDrop}>
      <Toolbar onPdf={setPdfFile} onExport={() => setShowExport(true)} />
      <div className="left">
        <ScenesPanel />
        <LayersPanel />
      </div>
      <div className="view">
        <Viewport />
        {drag && <div className="dropzone">Drop SVG, PDF, AI, PNG, JPG or audio to import</div>}
      </div>
      <div className="right"><Inspector /></div>
      <div className="time"><Timeline /></div>
      <div className="status">
        <span className="badge" title="All network requests are blocked. Nothing leaves this computer.">Offline{info && !api?.web ? ` · ${info.blockedRequests} blocked` : ''}</span>
        <span>{filePath ? filePath : 'Unsaved project'}{dirty ? ' •' : ''}</span>
        <span className="grow">{status}</span>
        <span>{globalT.toFixed(2)}s</span>
      </div>
      <AudioPlayer />
      {pdfFile && <PdfDialog file={pdfFile} onClose={() => setPdfFile(null)} />}
      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
    </div>
  );
}
