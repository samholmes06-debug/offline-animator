import React, { useLayoutEffect, useRef, useState } from 'react';
import { activeDuration, activeLayers, descendants, KfSel, useStore } from '../model/store';
import { Layer, PROP_INFO, PropName } from '../model/types';
import { flatTree } from './LayersPanel';

const NAME_W = 250;
const st = useStore.getState;

export function Timeline() {
  const project = useStore((s) => s.project);
  const scene = useStore((s) => s.scene);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const selection = useStore((s) => s.selection);
  const kfSel = useStore((s) => s.kfSel);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [zoom, setZoom] = useState(1);
  const [playAll, setPlayAll] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const [tw, setTw] = useState(800);

  useLayoutEffect(() => {
    const el = trackRef.current!;
    const ro = new ResizeObserver(() => setTw(el.clientWidth - NAME_W - 14));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const dur = activeDuration(project, scene);
  const pps = (Math.max(200, tw) / Math.max(dur, 0.5)) * zoom;
  const layers = activeLayers(project, scene);
  const rows = flatTree(layers);
  const fps = project.fps;
  const snap = (t: number) => Math.max(0, Math.round(t * fps) / fps);

  const scrollX = useRef(0);
  const [, force] = useState(0);
  const xToT = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    return (clientX - r.left - NAME_W + scrollX.current) / pps;
  };

  const scrub = (e: React.MouseEvent) => {
    st().setPlaying(false);
    st().setTime(snap(Math.min(dur, xToT(e.clientX))));
    const mv = (ev: MouseEvent) => st().setTime(snap(Math.min(dur, Math.max(0, xToT(ev.clientX)))));
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  };

  // Drag keyframes (all selected ones) horizontally.
  const dragKfs = (e: React.MouseEvent, k: KfSel) => {
    e.stopPropagation();
    let sel = st().kfSel;
    const isSel = sel.some((s) => s.kfId === k.kfId);
    if (e.shiftKey || e.ctrlKey) sel = isSel ? sel.filter((s) => s.kfId !== k.kfId) : [...sel, k];
    else if (!isSel) sel = [k];
    st().selectKfs(sel);
    if (!st().selection.includes(k.layerId)) useStore.setState({ selection: [k.layerId] });
    const t0 = xToT(e.clientX);
    const orig = new Map<string, number>();
    for (const s of sel) {
      const kf = activeLayers(st().project, scene).find((l) => l.id === s.layerId)?.tracks[s.prop]?.find((x) => x.id === s.kfId);
      if (kf) orig.set(s.kfId, kf.t);
    }
    let moved = false;
    const mv = (ev: MouseEvent) => {
      const dt = xToT(ev.clientX) - t0;
      if (!moved && Math.abs(dt * pps) < 3) return;
      if (!moved) { st().checkpoint(); moved = true; }
      st().update((p) => {
        for (const s of sel) {
          const l = activeLayers(p, scene).find((x) => x.id === s.layerId);
          const kf = l?.tracks[s.prop]?.find((x) => x.id === s.kfId);
          if (kf) kf.t = snap(orig.get(s.kfId)! + dt);
          l?.tracks[s.prop]?.sort((a, b) => a.t - b.t);
        }
      }, false);
    };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  };

  // Drag a layer bar: move (with its keyframes and children) or trim start/end.
  const dragBar = (e: React.MouseEvent, l: Layer, mode: 'move' | 'start' | 'end') => {
    e.stopPropagation();
    if (!st().selection.includes(l.id)) st().select([l.id]);
    const t0 = xToT(e.clientX);
    const snapshot = structuredClone(activeLayers(st().project, scene));
    const ids = [l.id, ...(mode === 'move' ? descendants(snapshot, l.id).map((d) => d.id) : [])];
    let moved = false;
    const mv = (ev: MouseEvent) => {
      const dt = snap(xToT(ev.clientX) - t0);
      if (!moved && Math.abs(dt * pps) < 3) return;
      if (!moved) { st().checkpoint(); moved = true; }
      st().update((p) => {
        const L = activeLayers(p, scene);
        for (const id of ids) {
          const o = snapshot.find((x) => x.id === id)!;
          const t = L.find((x) => x.id === id)!;
          if (mode === 'move') {
            t.start = Math.max(0, o.start + dt);
            t.end = o.end + dt;
            for (const [prop, tr] of Object.entries(o.tracks)) t.tracks[prop as PropName] = tr!.map((k) => ({ ...k, t: Math.max(0, k.t + dt) }));
          } else if (mode === 'start') t.start = Math.min(o.end - 0.1, Math.max(0, o.start + dt));
          else t.end = Math.max(o.start + 0.1, o.end + dt);
        }
      }, false);
    };
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv);
    window.addEventListener('mouseup', up);
  };

  const ticks: number[] = [];
  const stepT = pps > 120 ? 0.5 : pps > 50 ? 1 : pps > 20 ? 2 : 5;
  for (let t = 0; t <= dur + 1e-6; t += stepT) ticks.push(t);

  const kfDiamond = (l: Layer, prop: PropName, kf: { id: string; t: number; ease: any }) => {
    const isSel = kfSel.some((s) => s.kfId === kf.id);
    return <div key={kf.id} className={`kf ${isSel ? 'sel' : ''} ${kf.ease === null ? 'hold' : ''}`} style={{ left: kf.t * pps }}
      title={`${PROP_INFO[prop].label} at ${kf.t.toFixed(2)}s`} onMouseDown={(e) => dragKfs(e, { layerId: l.id, prop, kfId: kf.id })} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div className="row" style={{ height: 32, borderBottom: '1px solid var(--line)', padding: '0 8px', gap: 6 }}>
        <button className="icon" title="Go to start (Home)" onClick={() => st().setTime(0)}>⏮</button>
        <button className="icon primary" title="Play / pause (Space). Shift+Space plays through all scenes." style={{ width: 54 }} onClick={() => { (window as any).__playAll = playAll; if (!playing && time >= dur - 0.01) st().setTime(0); st().setPlaying(!playing); }}>{playing ? '❚❚' : '▶'}</button>
        <label><input type="checkbox" checked={playAll} onChange={(e) => setPlayAll(e.target.checked)} /> Play on through all scenes</label>
        <span style={{ fontVariantNumeric: 'tabular-nums', minWidth: 110 }}>{time.toFixed(2)}s / {dur.toFixed(2)}s</span>
        <span className="grow" />
        <span className="muted small">Drag diamonds to retime. Drag bars to move a layer. Shift-click to select several keyframes.</span>
        <label>Zoom</label>
        <input type="range" min={1} max={6} step={0.1} value={zoom} onChange={(e) => setZoom(+e.target.value)} style={{ width: 100 }} />
      </div>
      <div ref={trackRef} style={{ flex: 1, position: 'relative', overflow: 'auto', minHeight: 0 }} onScroll={(e) => { scrollX.current = (e.target as HTMLDivElement).scrollLeft; force((n) => n + 1); }}>
        <div style={{ width: NAME_W + dur * pps + 40, position: 'relative' }}>
          <div className="tl-row" style={{ position: 'sticky', top: 0, zIndex: 8, background: 'var(--panel)', height: 24 }}>
            <div style={{ width: NAME_W, position: 'sticky', left: 0, background: 'var(--panel)', height: '100%', zIndex: 3 }} />
            <div style={{ position: 'absolute', left: NAME_W, right: 0, top: 0, bottom: 0, cursor: 'ew-resize' }} onMouseDown={scrub}>
              {ticks.map((t) => <div key={t} className="tick" style={{ position: 'absolute', left: t * pps, top: 0, bottom: 0, borderLeft: '1px solid #3a414b', fontSize: 10, color: 'var(--muted)', paddingLeft: 3, paddingTop: 6 }}>{t}s</div>)}
            </div>
          </div>
          {rows.map(({ l, depth }) => {
            const animated = (Object.keys(l.tracks) as PropName[]).filter((p) => l.tracks[p]?.length);
            const open = expanded.has(l.id);
            const isSel = selection.includes(l.id);
            return (
              <React.Fragment key={l.id}>
                <div className={`tl-row ${isSel ? 'sel' : ''}`}>
                  <div style={{ width: NAME_W, position: 'sticky', left: 0, background: 'var(--panel)', zIndex: 3, height: '100%', display: 'flex', alignItems: 'center', paddingLeft: 4 + depth * 12, borderRight: '1px solid var(--line)' }}>
                    <span style={{ width: 14, cursor: 'pointer', color: 'var(--muted)' }} onClick={() => { const n = new Set(expanded); open ? n.delete(l.id) : n.add(l.id); setExpanded(n); }}>{animated.length ? (open ? '▾' : '▸') : ''}</span>
                    <span className="tl-name" onClick={(e) => st().select(e.ctrlKey || e.shiftKey ? [...selection, l.id] : [l.id])}>{l.name}</span>
                  </div>
                  <div style={{ position: 'absolute', left: NAME_W, top: 0, bottom: 0, right: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) scrub(e); }}>
                    <div className={`tl-bar ${isSel ? 'sel' : ''}`} style={{ left: l.start * pps, width: Math.max(4, (Math.min(l.end, dur + 1) - l.start) * pps) }} onMouseDown={(e) => dragBar(e, l, 'move')}>
                      <div className="h" style={{ left: 0 }} onMouseDown={(e) => dragBar(e, l, 'start')} />
                      <div className="h" style={{ right: 0 }} onMouseDown={(e) => dragBar(e, l, 'end')} />
                    </div>
                    {!open && animated.flatMap((p) => l.tracks[p]!.map((kf) => kfDiamond(l, p, kf)))}
                  </div>
                </div>
                {open && animated.map((p) => (
                  <div key={p} className="tl-row sub">
                    <div style={{ width: NAME_W, position: 'sticky', left: 0, background: '#1a1e23', zIndex: 3, height: '100%', display: 'flex', alignItems: 'center', paddingLeft: 30 + depth * 12, borderRight: '1px solid var(--line)', color: 'var(--muted)' }}>{PROP_INFO[p].label}</div>
                    <div style={{ position: 'absolute', left: NAME_W, top: 0, bottom: 0, right: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) scrub(e); }}>
                      {l.tracks[p]!.map((kf) => kfDiamond(l, p, kf))}
                    </div>
                  </div>
                ))}
              </React.Fragment>
            );
          })}
          <div className="playhead" style={{ left: NAME_W + time * pps, top: 0, bottom: 0, height: Math.max(200, (rows.length + 2) * 22) }} />
        </div>
      </div>
    </div>
  );
}
