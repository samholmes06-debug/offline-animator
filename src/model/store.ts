import { create } from 'zustand';
import { uid } from './animate';
import { ComponentLayer, Layer, Project, PropName, Scene, StylePack } from './types';

export function backgroundLayer(style: StylePack | null, w: number, h: number, duration: number): ComponentLayer {
  return {
    id: uid('L'), kind: 'component', component: 'background', name: 'Background', parentId: null, visible: true, locked: true,
    start: 0, end: duration, base: {}, tracks: {}, anchor: null,
    params: style ? { stops: style.background.stops, angle: style.background.angle, glows: style.background.glows ?? [] } : { stops: ['#111', '#333'], angle: 135, glows: [] },
    bbox: { x: 0, y: 0, w, h },
  };
}

export function newScene(style: StylePack | null, w: number, h: number, name: string, duration = 5): Scene {
  return {
    id: uid('S'), name, duration, background: style?.palette.bg ?? '#0b2f36',
    transitionIn: { type: 'blur', duration: 0.6 },
    layers: [backgroundLayer(style, w, h, duration)],
  };
}

export function newProject(style: StylePack | null): Project {
  const w = 1920, h = 1080;
  return {
    version: 1, name: 'Untitled', width: w, height: h, fps: 30, styleId: style?.id ?? '',
    scenes: [newScene(style, w, h, 'Scene 1')], chrome: [], defs: '', assets: {}, audio: null,
  };
}

export type SceneRef = number | 'chrome';

export interface KfSel { layerId: string; prop: PropName; kfId: string }

interface State {
  project: Project;
  styles: StylePack[];
  style: StylePack | null;
  scene: SceneRef;
  /** Scene-local time in seconds (global time when editing chrome). */
  time: number;
  playing: boolean;
  selection: string[];
  kfSel: KfSel[];
  past: string[];
  future: string[];
  filePath: string | null;
  dirty: boolean;
  status: string;
  setStatus: (s: string) => void;
  setStyles: (s: StylePack[]) => void;
  setStyle: (s: StylePack | null) => void;
  load: (p: Project, path: string | null) => void;
  /** Mutate a copy of the project; pushes an undo step unless `record` is false. */
  update: (fn: (p: Project) => void, record?: boolean) => void;
  checkpoint: () => void;
  undo: () => void;
  redo: () => void;
  setScene: (s: SceneRef) => void;
  setTime: (t: number) => void;
  setPlaying: (b: boolean) => void;
  select: (ids: string[]) => void;
  selectKfs: (k: KfSel[]) => void;
  markSaved: (path: string) => void;
}

const HISTORY = 80;

export const useStore = create<State>((set, get) => ({
  project: newProject(null),
  styles: [],
  style: null,
  scene: 0,
  time: 0,
  playing: false,
  selection: [],
  kfSel: [],
  past: [],
  future: [],
  filePath: null,
  dirty: false,
  status: '',
  setStatus: (status) => set({ status }),
  setStyles: (styles) => set({ styles }),
  setStyle: (style) => set({ style }),
  load: (project, filePath) => set({ project, filePath, past: [], future: [], scene: 0, time: 0, selection: [], kfSel: [], dirty: false }),
  update: (fn, record = true) => {
    const cur = get().project;
    const next: Project = structuredClone(cur);
    fn(next);
    if (record) {
      const past = [...get().past, JSON.stringify(cur)].slice(-HISTORY);
      set({ project: next, past, future: [], dirty: true });
    } else set({ project: next, dirty: true });
  },
  checkpoint: () => set({ past: [...get().past, JSON.stringify(get().project)].slice(-HISTORY), future: [] }),
  undo: () => {
    const { past, project, future } = get();
    if (!past.length) return;
    const prev = JSON.parse(past[past.length - 1]);
    set({ project: prev, past: past.slice(0, -1), future: [JSON.stringify(project), ...future], dirty: true });
  },
  redo: () => {
    const { past, project, future } = get();
    if (!future.length) return;
    const nxt = JSON.parse(future[0]);
    set({ project: nxt, future: future.slice(1), past: [...past, JSON.stringify(project)], dirty: true });
  },
  setScene: (scene) => set({ scene, selection: [], kfSel: [], time: 0 }),
  setTime: (time) => set({ time: Math.max(0, time) }),
  setPlaying: (playing) => set({ playing }),
  select: (selection) => set({ selection, kfSel: [] }),
  selectKfs: (kfSel) => set({ kfSel }),
  markSaved: (filePath) => set({ filePath, dirty: false }),
}));

/** The layer list being edited (scene layers or brand chrome). */
export function activeLayers(p: Project, s: SceneRef): Layer[] {
  if (s === 'chrome') return p.chrome;
  return p.scenes[s]?.layers ?? [];
}

export function activeDuration(p: Project, s: SceneRef): number {
  if (s === 'chrome') return p.scenes.reduce((a, x) => a + x.duration, 0);
  return p.scenes[s]?.duration ?? 5;
}

export function findLayer(p: Project, id: string): Layer | undefined {
  for (const s of p.scenes) {
    const l = s.layers.find((x) => x.id === id);
    if (l) return l;
  }
  return p.chrome.find((x) => x.id === id);
}

export function descendants(layers: Layer[], id: string): Layer[] {
  const out: Layer[] = [];
  const walk = (pid: string) => {
    for (const l of layers) if (l.parentId === pid) { out.push(l); walk(l.id); }
  };
  walk(id);
  return out;
}

export function childrenOf(layers: Layer[], id: string | null): Layer[] {
  return layers.filter((l) => l.parentId === id);
}
