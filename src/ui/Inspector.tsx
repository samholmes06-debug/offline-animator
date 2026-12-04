import React, { useState } from 'react';
import { EASES, propValue } from '../model/animate';
import { PRESETS } from '../model/presets';
import { activeLayers, useStore } from '../model/store';
import { Ease, Layer, PROP_INFO, PropName, TextLayer, WipeDir } from '../model/types';
import { applyPresetByName, clearSelectedAnimation, setProp, setSceneDuration, toggleKey } from './actions';
import { EasingEditor } from './EasingEditor';

const st = useStore.getState;

function Num({ value, step = 1, onChange, onCommit, width }: { value: number; step?: number; onChange: (v: number) => void; onCommit?: () => void; width?: number }) {
  const [txt, setTxt] = useState<string | null>(null);
  const shown = txt ?? String(Math.round(value * 1000) / 1000);
  return (
    <input type="number" step={step} value={shown} style={width ? { width } : undefined}
      onFocus={() => setTxt(shown)}
      onChange={(e) => { setTxt(e.target.value); const v = parseFloat(e.target.value); if (isFinite(v)) onChange(v); }}
      onBlur={() => { setTxt(null); onCommit?.(); }} />
  );
}

function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff';
  return (
    <div className="row">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} style={{ width: 34, padding: 0, height: 22 }} />
      <input className="grow" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

const isColorKey = (k: string) => /color|fill|stroke|bg|fg|track|innerFill|highlight/i.test(k) && !/width|opacity/i.test(k);

export function Inspector() {
  const project = useStore((s) => s.project);
  const scene = useStore((s) => s.scene);
  const selection = useStore((s) => s.selection);
  const time = useStore((s) => s.time);
  const kfSel = useStore((s) => s.kfSel);
  const layers = activeLayers(project, scene);
  const sel = layers.filter((l) => selection.includes(l.id));
  const l = sel[0];

  return (
    <div>
      {kfSel.length > 0 && <KeyframePanel />}
      {l ? <LayerPanel l={l} count={sel.length} time={time} /> : <ScenePanel />}
      {sel.length > 0 && <PresetPanel sel={sel} />}
    </div>
  );
}

function KeyframePanel() {
  const kfSel = useStore((s) => s.kfSel);
  const project = useStore((s) => s.project);
  const scene = useStore((s) => s.scene);
  const layers = activeLayers(project, scene);
  const first = kfSel[0];
  const kf = layers.find((l) => l.id === first.layerId)?.tracks[first.prop]?.find((k) => k.id === first.kfId);
  if (!kf) return null;
  const setEase = (e: Ease, record: boolean) =>
    st().update((p) => {
      for (const s of kfSel) {
        const k = activeLayers(p, scene).find((l) => l.id === s.layerId)?.tracks[s.prop]?.find((x) => x.id === s.kfId);
        if (k) k.ease = e;
      }
    }, record);
  return (
    <div className="section">
      <h3>Keyframe easing {kfSel.length > 1 ? `(${kfSel.length} keyframes)` : ''}</h3>
      <div className="small muted">Shapes the motion from the selected keyframe to the next one.</div>
      <EasingEditor value={kf.ease} onChange={(e) => setEase(e, false)} onCommit={() => setEase(kf.ease, true)} />
      {kfSel.length === 1 && (
        <div className="row">
          <label>Time</label><Num value={kf.t} step={0.05} onChange={(v) => st().update((p) => { const k = activeLayers(p, scene).find((l) => l.id === first.layerId)!.tracks[first.prop]!.find((x) => x.id === first.kfId)!; k.t = Math.max(0, v); activeLayers(p, scene).find((l) => l.id === first.layerId)!.tracks[first.prop]!.sort((a, b) => a.t - b.t); })} />
          <label>Value</label><Num value={kf.v} step={PROP_INFO[first.prop].step} onChange={(v) => st().update((p) => { activeLayers(p, scene).find((l) => l.id === first.layerId)!.tracks[first.prop]!.find((x) => x.id === first.kfId)!.v = v; })} />
        </div>
      )}
    </div>
  );
}

function LayerPanel({ l, count, time }: { l: Layer; count: number; time: number }) {
  const scene = useStore((s) => s.scene);
  const style = useStore((s) => s.style);
  const ids = useStore((s) => s.selection);
  const fps = useStore((s) => s.project.fps);
  const patch = (fn: (x: any) => void, record = true) =>
    st().update((p) => { for (const x of activeLayers(p, scene)) if (ids.includes(x.id)) fn(x); }, record);

  const props: PropName[] = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'blur', 'wipe', 'draw'];
  if (l.kind === 'component') props.push('progress');
  if (l.kind === 'text') props.push('reveal');
  const fonts = Array.from(new Set([...(style?.fonts.map((f) => f.family) ?? []), 'Inter', 'Arial', 'Georgia', 'sans-serif', 'serif']));

  return (
    <>
      <div className="section">
        <div className="row"><h3 className="grow">{count > 1 ? `${count} layers` : 'Layer'}</h3><span className="muted small">{l.kind}{l.kind === 'component' ? `: ${l.component}` : ''}</span></div>
        <div className="field"><label>Name</label><input value={l.name} onChange={(e) => patch((x) => { x.name = e.target.value; })} /></div>
        <div className="field"><label>Visible from</label>
          <div className="row"><Num value={l.start} step={0.1} onChange={(v) => patch((x) => { x.start = Math.max(0, v); })} /><label>to</label><Num value={l.end} step={0.1} onChange={(v) => patch((x) => { x.end = v; })} /><span className="small muted">s</span></div>
        </div>
      </div>
      <div className="section">
        <h3>Animate (at {time.toFixed(2)}s)</h3>
        <div className="small muted">◆ adds or removes a keyframe at the playhead. Editing an animated value adds a keyframe.</div>
        {props.map((p) => {
          const tr = l.tracks[p];
          const here = tr?.some((k) => Math.abs(k.t - time) < 0.5 / fps);
          return (
            <div key={p} className="prop">
              <button className={`kbtn ${here ? 'here' : tr?.length ? 'anim' : ''}`} title="Toggle keyframe" onClick={() => ids.forEach((id) => toggleKey(id, p))}>{tr?.length ? '◆' : '◇'}</button>
              <label>{PROP_INFO[p].label}</label>
              <Num value={propValue(l, p, time)} step={PROP_INFO[p].step} onChange={(v) => setProp(ids, p, v, false)} onCommit={() => st().checkpoint()} />
            </div>
          );
        })}
        <div className="field"><label>Wipe from</label>
          <select value={l.wipeDir ?? 'left'} onChange={(e) => patch((x) => { x.wipeDir = e.target.value as WipeDir; })}>
            <option value="left">Left</option><option value="right">Right</option><option value="up">Top</option><option value="down">Bottom</option><option value="center">Centre</option>
          </select>
        </div>
        <div className="field"><label>Pivot</label>
          <select value={l.anchor ? 'custom' : 'centre'} onChange={(e) => {
            const v = e.target.value;
            patch((x: Layer) => {
              const b = x.bbox;
              if (v === 'centre' || !b) x.anchor = null;
              else if (v === 'left') x.anchor = { x: b.x, y: b.y + b.h / 2 };
              else if (v === 'right') x.anchor = { x: b.x + b.w, y: b.y + b.h / 2 };
              else if (v === 'top') x.anchor = { x: b.x + b.w / 2, y: b.y };
              else if (v === 'bottom') x.anchor = { x: b.x + b.w / 2, y: b.y + b.h };
            });
          }}>
            <option value="centre">Centre</option><option value="left">Left edge</option><option value="right">Right edge</option><option value="top">Top edge</option><option value="bottom">Bottom edge</option>
            {l.anchor && <option value="custom">Custom</option>}
          </select>
        </div>
      </div>
      {l.kind === 'text' && (
        <div className="section">
          <h3>Text</h3>
          <div className="small muted">Wrap words in *stars* to use the highlight colour. New lines are kept.</div>
          <div className="field"><label>Text</label><textarea value={l.text} onChange={(e) => patch((x: TextLayer) => { x.text = e.target.value; })} /></div>
          <div className="field"><label>Font</label><select value={l.fontFamily} onChange={(e) => patch((x: TextLayer) => { x.fontFamily = e.target.value; })}>{fonts.map((f) => <option key={f}>{f}</option>)}{!fonts.includes(l.fontFamily) && <option>{l.fontFamily}</option>}</select></div>
          <div className="field"><label>Size / weight</label><div className="row"><Num value={l.fontSize} onChange={(v) => patch((x: TextLayer) => { x.fontSize = v; })} />
            <select value={l.fontWeight} onChange={(e) => patch((x: TextLayer) => { x.fontWeight = +e.target.value; })}>{[300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w}>{w}</option>)}</select>
            <label><input type="checkbox" checked={!!l.italic} onChange={(e) => patch((x: TextLayer) => { x.italic = e.target.checked; })} /> Italic</label></div></div>
          <div className="field"><label>Colour</label><Color value={l.color} onChange={(v) => patch((x: TextLayer) => { x.color = v; })} /></div>
          <div className="field"><label>Highlight</label><Color value={l.highlight} onChange={(v) => patch((x: TextLayer) => { x.highlight = v; })} /></div>
          <div className="field"><label>Position</label><div className="row"><Num value={l.px} onChange={(v) => patch((x: TextLayer) => { x.px = v; })} /><Num value={l.py} onChange={(v) => patch((x: TextLayer) => { x.py = v; })} /></div></div>
          <div className="field"><label>Align</label><select value={l.align} onChange={(e) => patch((x: TextLayer) => { x.align = e.target.value as any; })}><option value="start">Left</option><option value="middle">Centre</option><option value="end">Right</option></select></div>
          <div className="field"><label>Line height</label><Num value={l.lineHeight} step={0.05} onChange={(v) => patch((x: TextLayer) => { x.lineHeight = v; })} /></div>
          <div className="field"><label>Letter spacing</label><Num value={l.letterSpacing ?? 0} step={0.5} onChange={(v) => patch((x: TextLayer) => { x.letterSpacing = v; })} /></div>
          <div className="field"><label>Reveal by</label><select value={l.revealMode} onChange={(e) => patch((x: TextLayer) => { x.revealMode = e.target.value as any; })}><option value="words">Word</option><option value="lines">Line</option><option value="chars">Letter</option></select></div>
          <div className="field"><label>Uppercase</label><input type="checkbox" checked={!!l.uppercase} onChange={(e) => patch((x: TextLayer) => { x.uppercase = e.target.checked; })} /></div>
        </div>
      )}
      {l.kind === 'component' && (
        <div className="section">
          <h3>{l.component} settings</h3>
          {Object.entries(l.params).map(([key, v]) => (
            <div key={key} className="field"><label title={key}>{key}</label>
              {typeof v === 'boolean' ? <input type="checkbox" checked={v} onChange={(e) => patch((x) => { x.params[key] = e.target.checked; })} />
                : typeof v === 'number' ? <Num value={v} step={Math.abs(v) < 2 ? 0.05 : 1} onChange={(n) => patch((x) => { x.params[key] = n; })} />
                : Array.isArray(v) && v.every((a) => typeof a !== 'object') ? <input value={v.join(', ')} onChange={(e) => patch((x) => { x.params[key] = e.target.value.split(',').map((s) => s.trim()).map((s) => (s !== '' && isFinite(+s) && typeof v[0] === 'number' ? +s : s)); })} />
                : typeof v === 'string' && isColorKey(key) ? <Color value={v} onChange={(c) => patch((x) => { x.params[key] = c; })} />
                : typeof v === 'string' ? <input value={v} onChange={(e) => patch((x) => { x.params[key] = e.target.value; })} />
                : <span className="muted small">{Array.isArray(v) ? `${v.length} items` : 'object'}</span>}
            </div>
          ))}
        </div>
      )}
      {l.kind === 'svg' && (
        <div className="section">
          <h3>Artwork element</h3>
          {['fill', 'stroke'].map((a) => (
            <div key={a} className="field"><label>{a}</label><Color value={l.attrs[a] ?? ''} onChange={(c) => patch((x) => { x.attrs[a] = c; })} /></div>
          ))}
        </div>
      )}
    </>
  );
}

function PresetPanel({ sel }: { sel: Layer[] }) {
  const style = useStore((s) => s.style);
  const [dur, setDur] = useState(style?.defaults.inDuration ?? 0.7);
  const [stagger, setStagger] = useState(style?.defaults.stagger ?? 0.15);
  const [easeName, setEaseName] = useState('Ease out (soft)');
  const [toChildren, setToChildren] = useState(true);
  const hasGroup = sel.some((l) => l.kind === 'group');
  const run = (name: string) => applyPresetByName(name, { duration: dur, stagger, ease: EASES[easeName] ?? [0.16, 1, 0.3, 1], toChildren: hasGroup && toChildren });
  return (
    <div className="section">
      <h3>Animation presets</h3>
      <div className="small muted">Adds keyframes starting at the playhead. With several layers selected, each one starts {stagger}s after the last.</div>
      <div className="row wrap">
        <label>Length</label><Num value={dur} step={0.05} width={56} onChange={setDur} />
        <label>Stagger</label><Num value={stagger} step={0.05} width={56} onChange={setStagger} />
      </div>
      <div className="row"><label>Easing</label><select className="grow" value={easeName} onChange={(e) => setEaseName(e.target.value)}>{Object.keys(EASES).filter((n) => n !== 'Hold').map((n) => <option key={n}>{n}</option>)}</select></div>
      {hasGroup && <label><input type="checkbox" checked={toChildren} onChange={(e) => setToChildren(e.target.checked)} /> Animate the pieces inside the group one by one</label>}
      {(['In', 'Out', 'Emphasis'] as const).map((g) => (
        <div key={g}>
          <div className="small muted" style={{ margin: '4px 0' }}>{g}</div>
          <div className="presets">{PRESETS.filter((p) => p.group === g).map((p) => <button key={p.name} onClick={() => run(p.name)} title={p.name}>{p.name}</button>)}</div>
        </div>
      ))}
      <button onClick={clearSelectedAnimation}>Remove all animation from selection</button>
    </div>
  );
}

function ScenePanel() {
  const project = useStore((s) => s.project);
  const scene = useStore((s) => s.scene);
  if (scene === 'chrome') {
    return (
      <div className="section">
        <h3>Brand chrome</h3>
        <div className="small muted">Layers here are drawn on top of every scene, timed across the whole video. Use Add → Brand chrome, or import a logo SVG while this is selected.</div>
      </div>
    );
  }
  const sc = project.scenes[scene];
  if (!sc) return null;
  const up = (fn: (p: typeof project) => void) => st().update(fn);
  return (
    <>
      <div className="section">
        <h3>Scene</h3>
        <div className="field"><label>Name</label><input value={sc.name} onChange={(e) => up((p) => { p.scenes[scene].name = e.target.value; })} /></div>
        <div className="field"><label>Length (s)</label><Num value={sc.duration} step={0.5} onChange={(v) => setSceneDuration(scene, v)} /></div>
        <div className="field"><label>Fallback colour</label><Color value={sc.background} onChange={(v) => up((p) => { p.scenes[scene].background = v; })} /></div>
        <div className="field"><label>Transition in</label>
          <div className="row">
            <select value={sc.transitionIn.type} onChange={(e) => up((p) => { p.scenes[scene].transitionIn.type = e.target.value as any; })}>
              <option value="cut">Cut</option><option value="fade">Cross-fade</option><option value="blur">Blur through</option><option value="slide">Slide</option>
            </select>
            <Num value={sc.transitionIn.duration} step={0.1} width={56} onChange={(v) => up((p) => { p.scenes[scene].transitionIn.duration = Math.max(0.05, v); })} />
          </div>
        </div>
      </div>
      <div className="section">
        <h3>Project</h3>
        <div className="field"><label>Name</label><input value={project.name} onChange={(e) => up((p) => { p.name = e.target.value; })} /></div>
        <div className="field"><label>Size</label>
          <select value={`${project.width}x${project.height}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); up((p) => { p.width = w; p.height = h; }); }}>
            <option value="1920x1080">1920 × 1080 (HD landscape)</option><option value="3840x2160">3840 × 2160 (4K)</option><option value="1280x720">1280 × 720</option>
            <option value="1080x1080">1080 × 1080 (square)</option><option value="1080x1350">1080 × 1350 (portrait 4:5)</option><option value="1080x1920">1080 × 1920 (vertical)</option>
            {![[1920, 1080], [3840, 2160], [1280, 720], [1080, 1080], [1080, 1350], [1080, 1920]].some(([w, h]) => w === project.width && h === project.height) && <option value={`${project.width}x${project.height}`}>{project.width} × {project.height}</option>}
          </select>
        </div>
        <div className="field"><label>Frame rate</label><select value={project.fps} onChange={(e) => up((p) => { p.fps = +e.target.value; })}>{[24, 25, 30, 50, 60].map((f) => <option key={f}>{f}</option>)}</select></div>
        <div className="small muted">Click a layer on the canvas or in the Layers list to animate it. Alt+click picks the innermost piece; double-click goes one level deeper.</div>
      </div>
      <div className="section">
        <h3>Voiceover / music</h3>
        {project.audio ? (
          <>
            <div className="small">{project.assets[project.audio.assetId]?.name}</div>
            <div className="field"><label>Starts at (s)</label><Num value={project.audio.offset} step={0.1} onChange={(v) => up((p) => { p.audio!.offset = v; })} /></div>
            <div className="field"><label>Volume</label><Num value={project.audio.volume} step={0.05} onChange={(v) => up((p) => { p.audio!.volume = Math.max(0, v); })} /></div>
            <button onClick={() => up((p) => { if (p.audio) delete p.assets[p.audio.assetId]; p.audio = null; })}>Remove audio</button>
          </>
        ) : <div className="small muted">Import an MP3 or WAV to add a voiceover. It plays with the preview and is mixed into MP4 and MOV exports.</div>}
      </div>
    </>
  );
}
