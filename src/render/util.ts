export interface RenderCtx {
  width: number;
  height: number;
  palette: Record<string, string>;
  headingFont: string;
  bodyFont: string;
  globalT: number;
  forExport: boolean;
  transparent: boolean;
  /** Neutral pose for measuring bounding boxes: everything fully shown, no transforms. */
  measure?: boolean;
  /** In measure mode, evaluate draw/progress/reveal at this time instead of fully shown. */
  measureAt?: number;
  /** Only render these layer ids (and nothing else). */
  only?: Set<string>;
  assetHref: (id: string) => string;
  /** Collected per-frame defs (filters, clip paths). */
  defs: string[];
}

export function esc(s: any): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function attrsToString(attrs: Record<string, string> | undefined): string {
  if (!attrs) return '';
  let s = '';
  for (const [k, v] of Object.entries(attrs)) s += ` ${k}="${esc(v)}"`;
  return s;
}
