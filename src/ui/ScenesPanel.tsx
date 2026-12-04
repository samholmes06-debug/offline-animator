import React, { useState } from 'react';
import { uid } from '../model/animate';
import { useStore } from '../model/store';
import { addScene } from './actions';

export function ScenesPanel() {
  const scenes = useStore((s) => s.project.scenes);
  const cur = useStore((s) => s.scene);
  const chromeCount = useStore((s) => s.project.chrome.length);
  const [editing, setEditing] = useState<string | null>(null);
  const st = useStore.getState;

  const dup = () => {
    if (typeof cur !== 'number') return;
    st().update((p) => {
      const copy = structuredClone(p.scenes[cur]);
      copy.id = uid('S');
      copy.name += ' copy';
      const map = new Map<string, string>();
      for (const l of copy.layers) { const n = uid('L'); map.set(l.id, n); l.id = n; }
      for (const l of copy.layers) if (l.parentId) l.parentId = map.get(l.parentId) ?? null;
      p.scenes.splice(cur + 1, 0, copy);
    });
    st().setScene(cur + 1);
  };
  const del = () => {
    if (typeof cur !== 'number' || scenes.length < 2) return;
    if (!confirm(`Delete "${scenes[cur].name}"?`)) return;
    st().update((p) => { p.scenes.splice(cur, 1); });
    st().setScene(Math.max(0, cur - 1));
  };
  const move = (d: number) => {
    if (typeof cur !== 'number') return;
    const j = cur + d;
    if (j < 0 || j >= scenes.length) return;
    st().update((p) => { const [s] = p.scenes.splice(cur, 1); p.scenes.splice(j, 0, s); });
    useStore.setState({ scene: j });
  };

  return (
    <div className="section scenes">
      <div className="row"><h3 className="grow">Scenes</h3>
        <button className="icon" title="Add scene" onClick={() => addScene(typeof cur === 'number' ? cur : null)}>+</button>
        <button className="icon" title="Duplicate scene" onClick={dup}>⧉</button>
        <button className="icon" title="Move up" onClick={() => move(-1)}>↑</button>
        <button className="icon" title="Move down" onClick={() => move(1)}>↓</button>
        <button className="icon" title="Delete scene" onClick={del}>✕</button>
      </div>
      <div>
        {scenes.map((s, i) => (
          <div key={s.id} className={`scene-item ${cur === i ? 'active' : ''}`} onClick={() => st().setScene(i)} onDoubleClick={() => setEditing(s.id)}>
            <span className="n">{i + 1}</span>
            {editing === s.id ? (
              <input autoFocus defaultValue={s.name} onBlur={(e) => { const v = e.target.value; st().update((p) => { p.scenes[i].name = v; }); setEditing(null); }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            ) : <span className="grow">{s.name}</span>}
            <span className="muted small">{s.duration.toFixed(1)}s</span>
          </div>
        ))}
        <div className={`scene-item ${cur === 'chrome' ? 'active' : ''}`} onClick={() => st().setScene('chrome')} title="Logo, corner shapes and footer shown on every scene">
          <span className="n">★</span><span className="grow">Brand chrome (all scenes)</span><span className="muted small">{chromeCount}</span>
        </div>
      </div>
    </div>
  );
}
