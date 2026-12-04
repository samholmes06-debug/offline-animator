import React, { useState } from 'react';
import { activeLayers, useStore } from '../model/store';
import { Layer } from '../model/types';
import { deleteSelected, duplicateSelected, groupSelected, reorder, ungroupSelected } from './actions';

const KIND: Record<string, string> = { group: '▣', svg: '◆', image: '▨', text: 'T', component: '◎' };

export function flatTree(layers: Layer[], includeCollapsed = false): { l: Layer; depth: number }[] {
  const out: { l: Layer; depth: number }[] = [];
  const walk = (pid: string | null, depth: number) => {
    const kids = layers.filter((l) => l.parentId === pid).reverse(); // front-most first
    for (const k of kids) {
      out.push({ l: k, depth });
      if (k.kind === 'group' && (includeCollapsed || !k.collapsed)) walk(k.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function LayersPanel() {
  const project = useStore((s) => s.project);
  const scene = useStore((s) => s.scene);
  const selection = useStore((s) => s.selection);
  const [editing, setEditing] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const layers = activeLayers(project, scene);
  const rows = flatTree(layers);
  const st = useStore.getState;

  const click = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && anchor) {
      const a = rows.findIndex((r) => r.l.id === anchor), b = rows.findIndex((r) => r.l.id === id);
      const [i, j] = a < b ? [a, b] : [b, a];
      st().select(rows.slice(i, j + 1).map((r) => r.l.id));
    } else if (e.ctrlKey || e.metaKey) {
      st().select(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
      setAnchor(id);
    } else { st().select([id]); setAnchor(id); }
  };
  const patch = (id: string, fn: (l: Layer) => void, record = true) =>
    st().update((p) => { const l = activeLayers(p, scene).find((x) => x.id === id); if (l) fn(l); }, record);

  return (
    <div className="section layers" style={{ borderBottom: 'none' }}>
      <div className="row"><h3 className="grow">Layers</h3>
        <button className="icon" title="Group (Ctrl+G)" onClick={groupSelected}>▣</button>
        <button className="icon" title="Ungroup" onClick={ungroupSelected}>⇲</button>
        <button className="icon" title="Duplicate (Ctrl+D)" onClick={duplicateSelected}>⧉</button>
        <button className="icon" title="Bring forward" onClick={() => selection.forEach((id) => reorder(id, 1))}>↑</button>
        <button className="icon" title="Send backward" onClick={() => selection.forEach((id) => reorder(id, -1))}>↓</button>
        <button className="icon" title="Delete (Del)" onClick={deleteSelected}>✕</button>
      </div>
      <div>
        {rows.map(({ l, depth }) => (
          <div key={l.id} className={`layer ${selection.includes(l.id) ? 'sel' : ''} ${l.visible ? '' : 'hidden'}`} style={{ paddingLeft: depth * 14 }}
            onClick={(e) => click(e, l.id)} onDoubleClick={() => setEditing(l.id)}>
            <span className="twisty" onClick={(e) => { if (l.kind !== 'group') return; e.stopPropagation(); patch(l.id, (x) => { x.collapsed = !x.collapsed; }, false); }}>
              {l.kind === 'group' ? (l.collapsed ? '▸' : '▾') : ''}
            </span>
            <span className="kind">{KIND[l.kind]}</span>
            {editing === l.id ? (
              <input autoFocus defaultValue={l.name} onClick={(e) => e.stopPropagation()}
                onBlur={(e) => { const v = e.target.value; patch(l.id, (x) => { x.name = v; }); setEditing(null); }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            ) : <span className="name" title={l.name}>{l.name}{Object.keys(l.tracks).length ? <span className="muted"> ◆</span> : null}</span>}
            <span className="eye" title="Lock" onClick={(e) => { e.stopPropagation(); patch(l.id, (x) => { x.locked = !x.locked; }); }}>{l.locked ? '🔒' : ''}</span>
            <span className="eye" title="Show / hide" onClick={(e) => { e.stopPropagation(); patch(l.id, (x) => { x.visible = !x.visible; }); }}>{l.visible ? '👁' : '–'}</span>
          </div>
        ))}
        {!rows.length && <div className="muted small" style={{ padding: 8 }}>No layers yet. Import artwork, drop files here, or use Add and Templates.</div>}
      </div>
    </div>
  );
}
