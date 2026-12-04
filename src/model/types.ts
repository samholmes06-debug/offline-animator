// Core data model. A project is plain JSON so it can be saved, diffed and versioned.

export const PROPS = ['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotation', 'opacity', 'blur', 'wipe', 'draw', 'progress', 'reveal'] as const;
export type PropName = (typeof PROPS)[number];

export const PROP_INFO: Record<PropName, { label: string; def: number; step: number; min?: number; max?: number }> = {
  x: { label: 'X offset', def: 0, step: 1 },
  y: { label: 'Y offset', def: 0, step: 1 },
  scale: { label: 'Scale', def: 1, step: 0.01 },
  scaleX: { label: 'Scale X', def: 1, step: 0.01 },
  scaleY: { label: 'Scale Y', def: 1, step: 0.01 },
  rotation: { label: 'Rotation', def: 0, step: 1 },
  opacity: { label: 'Opacity', def: 1, step: 0.01, min: 0, max: 1 },
  blur: { label: 'Blur', def: 0, step: 0.5, min: 0 },
  wipe: { label: 'Wipe reveal', def: 1, step: 0.01, min: 0, max: 1 },
  draw: { label: 'Draw on', def: 1, step: 0.01, min: 0, max: 1 },
  progress: { label: 'Progress', def: 1, step: 0.01, min: 0, max: 1 },
  reveal: { label: 'Text reveal', def: 1, step: 0.01, min: 0, max: 1 },
};

/** Cubic bezier control points (x1, y1, x2, y2), or null for "hold" (step). */
export type Ease = [number, number, number, number] | null;

export interface Keyframe {
  id: string;
  t: number; // seconds, scene-local
  v: number;
  /** Easing used from this keyframe to the next one. */
  ease: Ease;
}

export type WipeDir = 'left' | 'right' | 'up' | 'down' | 'center';

export interface BBox { x: number; y: number; w: number; h: number }

interface LayerCommon {
  id: string;
  name: string;
  parentId: string | null;
  visible: boolean;
  locked?: boolean;
  collapsed?: boolean;
  /** Visible window, scene-local seconds. */
  start: number;
  end: number;
  base: Partial<Record<PropName, number>>;
  tracks: Partial<Record<PropName, Keyframe[]>>;
  /** Pivot for scale/rotation in parent coordinates. Null = centre of bbox. */
  anchor: { x: number; y: number } | null;
  bbox?: BBox;
  wipeDir?: WipeDir;
}

export interface GroupLayer extends LayerCommon {
  kind: 'group';
  /** Static transform from the source artwork, e.g. "translate(10 20)". */
  srcTransform?: string;
  /** Other static attributes from the source <g> (fill, stroke, clip-path...). */
  attrs?: Record<string, string>;
}

export interface SvgNodeLayer extends LayerCommon {
  kind: 'svg';
  tag: string;
  attrs: Record<string, string>;
  /** Children that are not separate layers, as raw markup. */
  inner: string;
}

export interface ImageLayer extends LayerCommon {
  kind: 'image';
  assetId: string;
  px: number; py: number; w: number; h: number;
}

export interface TextLayer extends LayerCommon {
  kind: 'text';
  text: string; // newline separated; *word* = highlight colour
  px: number; py: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  color: string;
  highlight: string;
  align: 'start' | 'middle' | 'end';
  lineHeight: number;
  letterSpacing?: number;
  uppercase?: boolean;
  revealMode: 'words' | 'lines' | 'chars';
}

export type ComponentType =
  | 'rect' | 'ellipse' | 'line' | 'path' | 'donut' | 'bars' | 'counter' | 'speedLines'
  | 'qr' | 'background' | 'burst';

export interface ComponentLayer extends LayerCommon {
  kind: 'component';
  component: ComponentType;
  params: Record<string, any>;
}

export type Layer = GroupLayer | SvgNodeLayer | ImageLayer | TextLayer | ComponentLayer;

export interface Transition { type: 'cut' | 'fade' | 'blur' | 'slide'; duration: number }

export interface Scene {
  id: string;
  name: string;
  duration: number;
  background: string;
  transitionIn: Transition;
  layers: Layer[];
}

export interface Asset {
  id: string;
  name: string;
  mime: string;
  dataUrl: string;
  w?: number; h?: number;
}

export interface Project {
  version: 1;
  name: string;
  width: number;
  height: number;
  fps: number;
  styleId: string;
  scenes: Scene[];
  /** Persistent brand chrome, drawn above every scene using global time. */
  chrome: Layer[];
  /** Extra <defs> markup (gradients, clip paths) from imported artwork. */
  defs: string;
  assets: Record<string, Asset>;
  audio?: { assetId: string; offset: number; volume: number } | null;
}

export interface StylePack {
  id: string;
  name: string;
  palette: Record<string, string>;
  fonts: { family: string; weight: number; style: 'normal' | 'italic'; file: string; dataUrl?: string }[];
  headingFont: string;
  bodyFont: string;
  background: { kind: 'gradient'; stops: string[]; angle: number; glows?: { x: number; y: number; r: number; color: string; opacity: number }[] };
  defaults: { inDuration: number; outDuration: number; stagger: number; ease: [number, number, number, number] };
  chrome?: string; // SVG markup file name for brand chrome
  chromeSvg?: string;
}
