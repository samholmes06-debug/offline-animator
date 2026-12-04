import { uid } from '../model/animate';
import { GroupLayer, Layer, SvgNodeLayer } from '../model/types';

const HOIST = new Set(['defs', 'style', 'linearGradient', 'radialGradient', 'clipPath', 'mask', 'filter', 'pattern', 'symbol', 'marker']);
const SKIP = new Set(['title', 'desc', 'metadata', 'script', 'foreignObject']);
const GROUPS = new Set(['g', 'a', 'switch']);
const MAX_LAYERS = 600;

export interface SvgImportResult {
  root: GroupLayer;
  layers: Layer[]; // root first, then descendants
  defs: string;
  width: number;
  height: number;
}

function nameOf(el: Element, fallback: string): string {
  return (
    el.getAttribute('data-name') ||
    el.getAttribute('inkscape:label') ||
    el.getAttribute('id')?.replace(/^[a-z0-9]+_/, '').replace(/_x5F_/g, '_').replace(/_x2C_/g, ',').replace(/_x2F_/g, '/').replace(/_/g, ' ') ||
    (el.tagName === 'text' ? (el.textContent || '').trim().slice(0, 30) : '') ||
    fallback
  );
}

/** Make ids and CSS classes unique to this import so several files can live in one project. */
function namespaceDoc(svg: Element, prefix: string) {
  const all = [svg, ...Array.from(svg.querySelectorAll('*'))];
  const ids = new Map<string, string>();
  for (const el of all) {
    const id = el.getAttribute('id');
    if (id) {
      const n = `${prefix}_${id}`;
      ids.set(id, n);
      el.setAttribute('id', n);
    }
  }
  const fixRefs = (s: string) =>
    s.replace(/url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g, (m, id) => (ids.has(id) ? `url(#${ids.get(id)})` : m));
  for (const el of all) {
    for (const a of Array.from(el.attributes)) {
      if ((a.name === 'href' || a.name === 'xlink:href') && a.value.startsWith('#')) {
        const id = a.value.slice(1);
        if (ids.has(id)) el.setAttribute(a.name, `#${ids.get(id)}`);
      } else if (a.value.includes('url(')) {
        el.setAttribute(a.name, fixRefs(a.value));
      }
      if (a.name === 'class') el.setAttribute('class', a.value.split(/\s+/).filter(Boolean).map((c) => `${prefix}-${c}`).join(' '));
    }
    if (el.tagName === 'style') {
      el.textContent = fixRefs(el.textContent || '').replace(/\.(-?[_a-zA-Z][\w-]*)/g, (m, c, off, str) => {
        // only rewrite selectors, not decimals like .5em inside declarations
        const before = str.lastIndexOf('{', off), close = str.lastIndexOf('}', off);
        return before > close ? m : `.${prefix}-${c}`;
      });
    }
  }
}

function attrsOf(el: Element, omit: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of Array.from(el.attributes)) {
    if (omit.includes(a.name)) continue;
    if (a.name.startsWith('data-') || a.name.startsWith('inkscape:') || a.name.startsWith('sodipodi:') || a.name.startsWith('xmlns')) continue;
    out[a.name] = a.value;
  }
  return out;
}

export function importSvgString(text: string, fileName: string, canvasW: number, canvasH: number, duration: number): SvgImportResult {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('This SVG could not be read: ' + (err.textContent || '').slice(0, 200));
  const svg = doc.documentElement;
  const prefix = 'a' + Math.random().toString(36).slice(2, 7);
  namespaceDoc(svg, prefix);

  // Size and viewBox
  const vb = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  let vx = 0, vy = 0, vw = parseFloat(svg.getAttribute('width') || '') || canvasW, vh = parseFloat(svg.getAttribute('height') || '') || canvasH;
  if (vb.length === 4 && vb.every((n) => isFinite(n))) [vx, vy, vw, vh] = vb;
  const k = Math.min(canvasW / vw, canvasH / vh);
  const ox = (canvasW - vw * k) / 2, oy = (canvasH - vh * k) / 2;

  let defs = '';
  const layers: Layer[] = [];
  const ser = new XMLSerializer();
  const strip = (s: string) => s.replace(/ xmlns(:\w+)?="[^"]*"/g, '');

  const root: GroupLayer = {
    id: uid('L'), kind: 'group', name: fileName.replace(/\.[^.]+$/, ''), parentId: null, visible: true, collapsed: false,
    start: 0, end: duration, base: {}, tracks: {}, anchor: null,
    srcTransform: `translate(${ox} ${oy}) scale(${k}) translate(${-vx} ${-vy})`,
    attrs: attrsOf(svg, ['id', 'width', 'height', 'viewBox', 'x', 'y', 'version', 'class', 'style', 'preserveAspectRatio', 'enable-background', 'xml:space']),
  };
  // Root-level presentation attributes (fill, stroke...) are inherited, keep them on the root group.
  const rootStyle = svg.getAttribute('style');
  if (rootStyle) root.attrs!.style = rootStyle;
  if (svg.getAttribute('class')) root.attrs!.class = svg.getAttribute('class')!;
  layers.push(root);

  const walk = (el: Element, parent: GroupLayer, depth: number) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.replace(/^svg:/, '');
      if (SKIP.has(tag)) continue;
      if (HOIST.has(tag)) {
        defs += tag === 'defs' ? Array.from(child.children).map((c) => strip(ser.serializeToString(c))).join('') : strip(ser.serializeToString(child));
        continue;
      }
      const isGroup = GROUPS.has(tag);
      const leafCount = isGroup ? child.querySelectorAll('*').length : 0;
      const flatten = isGroup && (layers.length > MAX_LAYERS || depth > 7 || (leafCount > 80 && !Array.from(child.children).some((c) => GROUPS.has(c.tagName))));
      if (isGroup && !flatten) {
        // Skip pointless wrapper groups.
        const kids = Array.from(child.children).filter((c) => !SKIP.has(c.tagName));
        const plain = !child.getAttribute('transform') && Object.keys(attrsOf(child, ['id'])).length === 0;
        if (kids.length === 0) continue;
        if (kids.length === 1 && plain && GROUPS.has(kids[0].tagName)) { walk(child, parent, depth); continue; }
        const g: GroupLayer = {
          id: uid('L'), kind: 'group', name: nameOf(child, 'Group'), parentId: parent.id, visible: true, collapsed: true,
          start: 0, end: duration, base: {}, tracks: {}, anchor: null,
          srcTransform: child.getAttribute('transform') || undefined,
          attrs: attrsOf(child, ['transform']),
        };
        layers.push(g);
        walk(child, g, depth + 1);
        continue;
      }
      const node: SvgNodeLayer = {
        id: uid('L'), kind: 'svg', tag, name: nameOf(child, tag), parentId: parent.id, visible: true,
        start: 0, end: duration, base: {}, tracks: {}, anchor: null,
        attrs: attrsOf(child, []),
        inner: Array.from(child.childNodes).map((n) => strip(ser.serializeToString(n))).join(''),
      };
      layers.push(node);
    }
  };
  walk(svg, root, 0);
  return { root, layers, defs, width: vw, height: vh };
}
