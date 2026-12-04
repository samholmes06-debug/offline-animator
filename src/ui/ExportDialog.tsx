import React, { useRef, useState } from 'react';
import { runExport } from '../export/exporter';
import { buildAfterEffects } from '../export/aeExport';
import { useStore } from '../model/store';
import { projectDuration, sceneStart } from '../render/scene';

const api = (window as any).api;

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useStore((s) => s.project);
  const style = useStore((s) => s.style);
  const scene = useStore((s) => s.scene);
  const [format, setFormat] = useState<'mp4' | 'mov' | 'gif' | 'png' | 'ae'>('mp4');
  const [scale, setScale] = useState(1);
  const [fps, setFps] = useState(project.fps);
  const [range, setRange] = useState<'all' | 'scene'>('all');
  const [transparent, setTransparent] = useState(true);
  const [audio, setAudio] = useState(true);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [result, setResult] = useState<{ ok: boolean; path?: string; error?: string } | null>(null);
  const cancel = useRef(false);
  const started = useRef(0);

  const total = projectDuration(project);
  const [aeMsg, setAeMsg] = useState('');
  const goAe = async () => {
    setResult(null);
    setAeMsg('Preparing…');
    try {
      const { files } = await buildAfterEffects(project, style, setAeMsg);
      setAeMsg('Writing files…');
      const dir = await api.writeAe(project.name || 'Project', files);
      setResult(dir ? { ok: true, path: dir } : { ok: false, error: 'Cancelled' });
    } catch (e: any) {
      setResult({ ok: false, error: e?.message ?? String(e) });
    }
    setAeMsg('');
  };
  const go = async () => {
    if (format === 'ae') return goAe();
    cancel.current = false;
    setResult(null);
    started.current = performance.now();
    const r = range === 'scene' && typeof scene === 'number'
      ? { from: sceneStart(project, scene), to: sceneStart(project, scene) + project.scenes[scene].duration }
      : 'all' as const;
    setProgress([0, 1]);
    const res = await runExport(project, style, { format, scale, fps, range: r, includeAudio: audio, transparent }, (d, t) => setProgress([d, t]), () => cancel.current);
    setProgress(null);
    setResult(res);
  };

  const eta = progress && progress[0] > 2 ? ((performance.now() - started.current) / progress[0]) * (progress[1] - progress[0]) / 1000 : null;

  return (
    <div className="modal-bg">
      <div className="modal">
        <h2>Export</h2>
        <div className="small muted">{api?.web ? "Rendered on this computer by your browser's built-in encoder. Nothing is uploaded." : 'Rendered on this computer with the bundled FFmpeg. Nothing is uploaded.'}</div>
        <div className="field"><label>Format</label>
          <select value={format} onChange={(e) => setFormat(e.target.value as any)}>
            <option value="mp4">MP4 video (H.264), for PowerPoint, web and email</option>
            {!api?.web && <option value="mov">MOV with transparency (ProRes 4444), for overlays in editing software</option>}
            <option value="gif">Animated GIF</option>
            <option value="png">{api?.web ? 'PNG image sequence with transparency (zip)' : 'PNG image sequence'}</option>
            <option value="ae">After Effects project (.jsx build script + artwork)</option>
          </select>
        </div>
        <div className="field"><label>Resolution</label>
          <select value={scale} onChange={(e) => setScale(+e.target.value)}>
            <option value={1}>{project.width} × {project.height} (full)</option>
            <option value={0.5}>{project.width / 2} × {project.height / 2} (half)</option>
            {project.width <= 1920 && <option value={2}>{project.width * 2} × {project.height * 2} (double)</option>}
          </select>
        </div>
        <div className="field"><label>Frame rate</label><select value={fps} onChange={(e) => setFps(+e.target.value)}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</select></div>
        <div className="field"><label>Range</label>
          <select value={range} onChange={(e) => setRange(e.target.value as any)}>
            <option value="all">Whole video ({total.toFixed(1)}s, {project.scenes.length} scenes)</option>
            {typeof scene === 'number' && <option value="scene">Current scene only ({project.scenes[scene].name})</option>}
          </select>
        </div>
        {format === 'ae' && <div className="small muted">Creates a folder with a script. In After Effects choose File › Scripts › Run Script File and pick it: each scene becomes a comp with its layers, keyframes and easing, plus a MASTER comp. Text stays editable. Charts and draw-on lines come across as image sequences.</div>}
        {aeMsg && <div className="small muted">{aeMsg}</div>}
        {(format === 'mov' || format === 'png') && <label><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> Transparent background (leave out backgrounds)</label>}
        {project.audio && (format === 'mp4' || format === 'mov') && <label><input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} /> Include voiceover / music</label>}
        {progress && (
          <>
            <div className="progress"><div style={{ width: `${(progress[0] / progress[1]) * 100}%` }} /></div>
            <div className="small muted">Frame {progress[0]} of {progress[1]}{eta !== null ? ` · about ${Math.ceil(eta)}s left` : ''}</div>
          </>
        )}
        {result && (result.ok
          ? <div>Saved to <b>{result.path}</b> <button onClick={() => api.showItem(result.path)}>Show in folder</button></div>
          : <div style={{ color: result.error === 'Cancelled' ? 'var(--muted)' : 'var(--danger)' }}>{result.error}</div>)}
        <div className="row"><span className="grow" />
          {progress ? <button onClick={() => (cancel.current = true)}>Cancel export</button> : <button onClick={onClose}>Close</button>}
          <button className="primary" disabled={!!progress || !!aeMsg} onClick={go}>Export</button>
        </div>
      </div>
    </div>
  );
}
