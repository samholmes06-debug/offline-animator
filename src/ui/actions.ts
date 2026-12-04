import { propValue, sortTrack, uid } from '../model/animate';
import { applyPreset, PRESETS } from '../model/presets';
import { activeDuration, activeLayers, childrenOf, descendants, newScene, SceneRef, useStore } from '../model/store';
import { Ease, GroupLayer, Layer, Project, PropName } from '../model/types';
import { importSvgString } from '../import/svgImport';
import { imageLayerFor, makeImageAsset, readAsDataUrl } from '../import/fileImport';
import { Template } from '../model/templates';

const S = () => useStore.getState();
const FOREVER = 1e6;

export function layersIn(p: Project, ref: SceneRef): Layer[] {
  return activeLayers(p, ref);
}

/** Set a property at the playhead: keyframes it if the property is animated, otherwise sets its base value. */
export function setProp(ids: string[], prop: PropName, value: number, record = true) {
  const { scene, time } = S();
  S().update((p) => {
    for (const l of layersIn(p, scene)) {
      if (!ids.includes(l.id)) continue;
      const tr = l.tracks[prop];
      if (tr && tr.length) {
        const ex = tr.find((k) => Math.abs(k.t - time) < 0.5 / p.fps);
        if (ex) ex.v = value;
        else { tr.push({ id: uid('k'), t: time, v: value, ease: S().style?.defaults.ease ?? [0.16, 1, 0.3, 1] }); sortTrack(tr); }
      } else l.base[prop] = value;
    }
  }, record);
}

export function toggleKey(id: string, prop: PropName) {
  const { scene, time } = S();
  S().update((p) => {
    const l = layersIn(p, scene).find((x) => x.id === id);
    if (!l) return;
    const tr = l.tracks[prop] ?? [];
    const ex = tr.find((k) => Math.abs(k.t - time) < 0.5 / p.fps);
    if (ex) {
      const v = propValue(l, prop, time);
      l.tracks[prop] = tr.filter((k) => k !== ex);
      if (!l.tracks[prop]!.length) { delete l.tracks[prop]; l.base[prop] = v; }
    } else {
      tr.push({ id: uid('k'), t: time, v: propValue(l, prop, time), ease: S().style?.defaults.ease ?? [0.16, 1, 0.3, 1] });
      sortTrack(tr);
      l.tracks[prop] = tr;
    }
  });
}

export function addLayers(newLayers: Layer[], select = true) {
  const { scene } = S();
  S().update((p) => {
    layersIn(p, scene).push(...newLayers);
  });
  if (select) S().select(newLayers.filter((l) => !newLayers.some((o) => o.id === l.parentId)).map((l) => l.id));
}

export function deleteSelected() {
  const { scene, selection } = S();
  if (!selection.length) return;
  S().update((p) => {
    const list = layersIn(p, scene);
    const kill = new Set<string>();
    for (const id of selection) { kill.add(id); descendants(list, id).forEach((d) => kill.add(d.id)); }
    const keep = list.filter((l) => !kill.has(l.id));
    list.length = 0;
    list.push(...keep);
  });
  S().select([]);
}

function cloneTree(list: Layer[], id: string, newParent: string | null, dt = 0): Layer[] {
  const src = list.find((l) => l.id === id);
  if (!src) return [];
  const copy: Layer = structuredClone(src);
  copy.id = uid('L');
  copy.parentId = newParent;
  for (const tr of Object.values(copy.tracks)) tr?.forEach((k) => { k.id = uid('k'); k.t += dt; });
  const out = [copy];
  for (const c of childrenOf(list, id)) out.push(...cloneTree(list, c.id, copy.id, dt));
  return out;
}

export function duplicateSelected() {
  const { scene, selection } = S();
  const p = S().project;
  const list = layersIn(p, scene);
  const copies: Layer[] = [];
  const tops: string[] = [];
  for (const id of selection) {
    const l = list.find((x) => x.id === id);
    if (!l) continue;
    const c = cloneTree(list, id, l.parentId);
    c[0].name = l.name + ' copy';
    tops.push(c[0].id);
    copies.push(...c);
  }
  S().update((pp) => layersIn(pp, scene).push(...copies));
  S().select(tops);
}

export function groupSelected() {
  const { scene, selection } = S();
  const list = layersIn(S().project, scene);
  const sel = list.filter((l) => selection.includes(l.id));
  if (!sel.length) return;
  const parent = sel[0].parentId;
  if (sel.some((l) => l.parentId !== parent)) { S().setStatus('Select layers that share the same parent to group them.'); return; }
  const g: GroupLayer = { id: uid('L'), kind: 'group', name: 'Group', parentId: parent, visible: true, collapsed: false, start: 0, end: activeDuration(S().project, scene), base: {}, tracks: {}, anchor: null };
  S().update((p) => {
    const L = layersIn(p, scene);
    const firstIdx = Math.min(...sel.map((s) => L.findIndex((l) => l.id === s.id)));
    for (const l of L) if (selection.includes(l.id)) l.parentId = g.id;
    L.splice(firstIdx, 0, g);
  });
  S().select([g.id]);
}

export function ungroupSelected() {
  const { scene, selection } = S();
  S().update((p) => {
    const L = layersIn(p, scene);
    for (const id of selection) {
      const g = L.find((l) => l.id === id);
      if (!g || g.kind !== 'group') continue;
      for (const c of L) if (c.parentId === g.id) c.parentId = g.parentId;
      L.splice(L.indexOf(g), 1);
    }
  });
  S().select([]);
}

/** Move a layer forward (+1) or backward (-1) among its siblings. */
export function reorder(id: string, dir: 1 | -1) {
  const { scene } = S();
  S().update((p) => {
    const L = layersIn(p, scene);
    const l = L.find((x) => x.id === id);
    if (!l) return;
    const sibs = L.filter((x) => x.parentId === l.parentId);
    const i = sibs.indexOf(l);
    const other = sibs[i + dir];
    if (!other) return;
    const a = L.indexOf(l), b = L.indexOf(other);
    // move the whole subtree of l after/before other's subtree
    const sub = [l, ...descendants(L, l.id)];
    const rest = L.filter((x) => !sub.includes(x));
    let insertAt: number;
    if (dir === 1) {
      const otherSub = [other, ...descendants(L, other.id)];
      insertAt = rest.indexOf(otherSub[otherSub.length - 1]) + 1;
    } else insertAt = rest.indexOf(other);
    rest.splice(insertAt, 0, ...sub);
    L.length = 0;
    L.push(...rest);
    void a; void b;
  });
}

export function applyPresetByName(name: string, o: { duration: number; stagger: number; ease: Ease; toChildren: boolean }) {
  const { scene, selection, time } = S();
  const preset = PRESETS.find((p) => p.name === name);
  if (!preset || !selection.length) return;
  S().update((p) => {
    const L = layersIn(p, scene);
    let targets = L.filter((l) => selection.includes(l.id));
    if (o.toChildren) targets = targets.flatMap((t) => (t.kind === 'group' ? childrenOf(L, t.id) : [t]));
    // keep layer-panel order (top of panel first = front-most last in array), animate in reading order: array order
    targets.sort((a, b) => readingOrder(a) - readingOrder(b));
    applyPreset(targets, preset, { t0: time, duration: o.duration, stagger: o.stagger, ease: o.ease });
  });
}

function readingOrder(l: Layer): number {
  const b = l.bbox;
  if (!b) return 0;
  return Math.round(b.y / 80) * 100000 + b.x;
}

export function clearSelectedAnimation() {
  const { scene, selection } = S();
  S().update((p) => {
    for (const l of layersIn(p, scene)) if (selection.includes(l.id)) l.tracks = {};
  });
}

// ----- scenes -----
export function addScene(after: number | null, name?: string) {
  const { style } = S();
  let idx = 0;
  S().update((p) => {
    const sc = newScene(style, p.width, p.height, name ?? `Scene ${p.scenes.length + 1}`);
    idx = after === null ? p.scenes.length : after + 1;
    p.scenes.splice(idx, 0, sc);
  });
  S().setScene(idx);
  return idx;
}

export function setSceneDuration(i: number, d: number) {
  S().update((p) => {
    const sc = p.scenes[i];
    const old = sc.duration;
    sc.duration = Math.max(0.5, d);
    for (const l of sc.layers) if (Math.abs(l.end - old) < 1e-3 || l.end > sc.duration) l.end = sc.duration;
  });
}

export function addTemplate(t: Template) {
  const { style, scene } = S();
  const p = S().project;
  const cur = typeof scene === 'number' ? p.scenes[scene] : null;
  const reuse = cur && cur.layers.every((l) => l.kind === 'component' && l.component === 'background');
  const idx = reuse ? (scene as number) : addScene(typeof scene === 'number' ? scene : null, t.name);
  const dur = S().project.scenes[idx].duration;
  const layers = t.build(style, p.width, p.height, Math.max(dur, 6));
  S().update((pp) => {
    const sc = pp.scenes[idx];
    if (reuse) sc.name = t.name;
    if (sc.duration < 6) sc.duration = 6;
    for (const l of sc.layers) l.end = sc.duration;
    for (const l of layers) l.end = sc.duration;
    sc.layers.push(...layers);
  });
  S().setScene(idx);
}

export function addBrandChrome() {
  const { style } = S();
  if (!style?.chromeSvg) { S().setStatus('This style has no brand chrome file.'); return; }
  const p = S().project;
  const res = importSvgString(style.chromeSvg, 'Brand chrome', p.width, p.height, FOREVER);
  res.layers.forEach((l) => (l.end = FOREVER));
  S().update((pp) => {
    pp.chrome.push(...res.layers);
    pp.defs += res.defs;
  });
  S().setScene('chrome');
}

// ----- importing -----
export async function importFiles(files: File[], openPdf: (f: File) => void) {
  for (const f of files) {
    const name = f.name;
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    try {
      if (ext === 'svg') {
        const p = S().project;
        const dur = activeDuration(p, S().scene);
        const res = importSvgString(await f.text(), name, p.width, p.height, S().scene === 'chrome' ? FOREVER : dur);
        S().update((pp) => { pp.defs += res.defs; });
        addLayers(res.layers);
        S().setStatus(`Imported ${name}: ${res.layers.length} layers.`);
      } else if (ext === 'pdf' || ext === 'ai') {
        openPdf(f);
      } else if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
        const asset = await makeImageAsset(await readAsDataUrl(f), name);
        const p = S().project;
        const layer = imageLayerFor(asset, p.width, p.height, activeDuration(p, S().scene));
        S().update((pp) => { pp.assets[asset.id] = asset; });
        addLayers([layer]);
        S().setStatus(`Imported ${name}. Tip: use Slice to cut it into separate pieces.`);
      } else if (['mp3', 'wav', 'm4a', 'aac', 'ogg'].includes(ext)) {
        const dataUrl = await readAsDataUrl(f);
        const id = uid('A');
        S().update((pp) => {
          pp.assets[id] = { id, name, mime: f.type || 'audio/mpeg', dataUrl };
          pp.audio = { assetId: id, offset: 0, volume: 1 };
        });
        S().setStatus(`Added ${name} as the voiceover / music track.`);
      } else {
        S().setStatus(`${name}: this file type is not supported yet.`);
      }
    } catch (e: any) {
      S().setStatus(`${name}: ${e?.message ?? e}`);
    }
  }
}

/** Store measured bounding boxes without adding an undo step. */
export function storeBBoxes(boxes: Record<string, { x: number; y: number; w: number; h: number }>) {
  const { scene } = S();
  const p = S().project;
  const list = layersIn(p, scene);
  const changed = list.some((l) => {
    const b = boxes[l.id];
    return b && (!l.bbox || Math.abs(l.bbox.x - b.x) > 0.5 || Math.abs(l.bbox.y - b.y) > 0.5 || Math.abs(l.bbox.w - b.w) > 0.5 || Math.abs(l.bbox.h - b.h) > 0.5);
  });
  if (!changed) return;
  useStore.setState((st) => {
    const np = { ...st.project };
    const patch = (arr: Layer[]) => arr.map((l) => (boxes[l.id] ? { ...l, bbox: boxes[l.id] } : l));
    if (scene === 'chrome') np.chrome = patch(np.chrome);
    else np.scenes = np.scenes.map((s, i) => (i === scene ? { ...s, layers: patch(s.layers) } : s));
    return { project: np };
  });
}
