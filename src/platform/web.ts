// Browser implementation of the desktop bridge (window.api), so the app runs from a single HTML file
// in Edge or Chrome with nothing installed. Everything stays on this computer: files are read with
// file pickers and written with "Save as" dialogs or downloads.
import { zipSync, Zippable } from 'fflate';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
// @ts-ignore - no types shipped
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { StylePack } from '../model/types';

const styleJson = import.meta.glob('/styles/*/style.json', { eager: true, import: 'default' }) as Record<string, any>;
const styleFiles = import.meta.glob('/styles/*/**/*.{woff2,woff,ttf,otf}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const chromeFiles = import.meta.glob('/styles/*/*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;

function bundledStyles(): StylePack[] {
  const out: StylePack[] = [];
  for (const [p, json] of Object.entries(styleJson)) {
    const dir = p.slice(0, p.lastIndexOf('/') + 1);
    const s: StylePack = structuredClone(json);
    s.id = s.id || dir.split('/')[2];
    for (const f of s.fonts) f.dataUrl = styleFiles[dir + f.file];
    if (s.chrome) s.chromeSvg = chromeFiles[dir + s.chrome];
    out.push(s);
  }
  return out;
}

let userStyles: StylePack[] = [];

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(b); });
}

/** Let the user pick a style pack folder (style.json + fonts + chrome.svg). */
async function loadStyleFolder(): Promise<StylePack[]> {
  const input = document.createElement('input');
  input.type = 'file';
  (input as any).webkitdirectory = true;
  const files: File[] = await new Promise((res) => { input.onchange = () => res(Array.from(input.files ?? [])); input.click(); });
  const byPath = new Map(files.map((f) => [(f as any).webkitRelativePath.split('/').slice(1).join('/'), f]));
  const sj = byPath.get('style.json');
  if (!sj) throw new Error('That folder has no style.json.');
  const s: StylePack = JSON.parse(await sj.text());
  s.id = s.id || 'custom-' + Date.now();
  for (const f of s.fonts) { const file = byPath.get(f.file); if (file) f.dataUrl = await blobToDataUrl(file); }
  if (s.chrome && byPath.get(s.chrome)) s.chromeSvg = await byPath.get(s.chrome)!.text();
  userStyles = [...userStyles.filter((x) => x.id !== s.id), s];
  return userStyles;
}

const hasFS = typeof (window as any).showSaveFilePicker === 'function';

async function saveBlob(blob: Blob, suggested: string, types?: { description: string; accept: Record<string, string[]> }[]): Promise<string | null> {
  if (hasFS) {
    try {
      const h = await (window as any).showSaveFilePicker({ suggestedName: suggested, types });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      return h.name;
    } catch (e: any) {
      if (e?.name === 'AbortError') return null;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = suggested;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return `Downloads/${suggested}`;
}

let projectHandle: any = null;

// ---------- export encoders ----------
interface Job { kind: string; name: string; w: number; h: number; fps: number; frame: number; push: (rgba: Uint8Array) => Promise<void>; finish: () => Promise<Blob>; ext: string; mime: string }
let job: Job | null = null;

function evenSize(n: number) { return Math.max(2, Math.round(n / 2) * 2); }

async function mp4Job(o: any): Promise<Job> {
  if (typeof (window as any).VideoEncoder !== 'function') throw new Error('This browser cannot encode video. Use a recent Edge or Chrome.');
  const w = evenSize(o.width), h = evenSize(o.height);
  let audioBuf: AudioBuffer | null = null;
  if (o.audio?.dataUrl) {
    try {
      const b64 = o.audio.dataUrl.slice(o.audio.dataUrl.indexOf(',') + 1);
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
      audioBuf = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(bytes);
    } catch { audioBuf = null; }
  }
  let audioOk = false;
  if (audioBuf) {
    try { audioOk = !!(await (window as any).AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: audioBuf.sampleRate, numberOfChannels: Math.min(2, audioBuf.numberOfChannels), bitrate: 192000 })).supported; } catch { audioOk = false; }
  }
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: w, height: h, frameRate: o.fps },
    audio: audioOk && audioBuf ? { codec: 'aac', sampleRate: audioBuf.sampleRate, numberOfChannels: Math.min(2, audioBuf.numberOfChannels) } : undefined,
    fastStart: 'in-memory',
  });
  const codecs = ['avc1.640033', 'avc1.640028', 'avc1.4d0028', 'avc1.42003e'];
  let codec = '';
  for (const c of codecs) {
    const s = await (window as any).VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: 12e6, framerate: o.fps });
    if (s.supported) { codec = c; break; }
  }
  if (!codec) throw new Error('This browser cannot encode H.264 at this size. Try half resolution.');
  let err: any = null;
  const enc = new (window as any).VideoEncoder({ output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta), error: (e: any) => (err = e) });
  enc.configure({ codec, width: w, height: h, bitrate: Math.round(w * h * o.fps * 0.25), framerate: o.fps, latencyMode: 'quality', avc: { format: 'avc' } });
  const job: Job = {
    kind: 'mp4', name: o.name, w, h, fps: o.fps, frame: 0, ext: 'mp4', mime: 'video/mp4',
    push: async (rgba) => {
      if (err) throw err;
      const frame = new (window as any).VideoFrame(rgba, { format: 'RGBA', codedWidth: o.width, codedHeight: o.height, timestamp: Math.round((job.frame * 1e6) / o.fps), duration: Math.round(1e6 / o.fps) });
      enc.encode(frame, { keyFrame: job.frame % (o.fps * 2) === 0 });
      frame.close();
      job.frame++;
      while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2));
    },
    finish: async () => {
      await enc.flush();
      enc.close();
      if (audioOk && audioBuf) {
        const dur = job.frame / o.fps;
        const sr = audioBuf.sampleRate, ch = Math.min(2, audioBuf.numberOfChannels);
        const offset = o.audio.offset ?? 0;
        const aenc = new (window as any).AudioEncoder({ output: (c: any, m: any) => muxer.addAudioChunk(c, m), error: (e: any) => (err = e) });
        aenc.configure({ codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: ch, bitrate: 192000 });
        const total = Math.floor(dur * sr);
        const block = 1024 * 8;
        const vol = o.audio.volume ?? 1;
        for (let s = 0; s < total; s += block) {
          const n = Math.min(block, total - s);
          const data = new Float32Array(n * ch);
          for (let c = 0; c < ch; c++) {
            const src = audioBuf.getChannelData(c);
            for (let i = 0; i < n; i++) {
              const si = s + i - Math.round(offset * sr);
              data[c * n + i] = si >= 0 && si < src.length ? src[si] * vol : 0;
            }
          }
          const ad = new (window as any).AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round((s / sr) * 1e6), data });
          aenc.encode(ad);
          ad.close();
        }
        await aenc.flush();
        aenc.close();
      }
      muxer.finalize();
      return new Blob([muxer.target.buffer], { type: 'video/mp4' });
    },
  };
  return job;
}

function gifJob(o: any): Job {
  const scale = Math.min(1, 1280 / o.width);
  const w = Math.round(o.width * scale), h = Math.round(o.height * scale);
  const gfps = Math.min(o.fps, 25);
  const step = o.fps / gfps;
  const gif = GIFEncoder();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const src = document.createElement('canvas'); src.width = o.width; src.height = o.height;
  let next = 0;
  const job: Job = {
    kind: 'gif', name: o.name, w, h, fps: o.fps, frame: 0, ext: 'gif', mime: 'image/gif',
    push: async (rgba) => {
      if (job.frame >= next - 1e-6) {
        next += step;
        src.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer as ArrayBuffer, rgba.byteOffset, rgba.byteLength), o.width, o.height), 0, 0);
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(src, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        const palette = quantize(d, 256);
        gif.writeFrame(applyPalette(d, palette), w, h, { palette, delay: Math.round(1000 / gfps) });
      }
      job.frame++;
    },
    finish: async () => { gif.finish(); return new Blob([gif.bytes()], { type: 'image/gif' }); },
  };
  return job;
}

function pngJob(o: any): Job {
  const files: Zippable = {};
  const c = document.createElement('canvas'); c.width = o.width; c.height = o.height;
  const job: Job = {
    kind: 'png', name: o.name, w: o.width, h: o.height, fps: o.fps, frame: 0, ext: 'zip', mime: 'application/zip',
    push: async (rgba) => {
      c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer.slice(rgba.byteOffset, rgba.byteOffset + rgba.byteLength) as ArrayBuffer), o.width, o.height), 0, 0);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
      files[`${o.name}_${String(job.frame).padStart(5, '0')}.png`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
      job.frame++;
    },
    finish: async () => new Blob([zipSync(files)], { type: 'application/zip' }),
  };
  return job;
}

export function installWebApi() {
  if ((window as any).api) return;
  let dirty = false;
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  (window as any).api = {
    web: true,
    info: async () => ({ version: '0.1.0', blockedRequests: 0, platform: 'web', ffmpeg: false }),
    setDirty: (d: boolean) => { dirty = d; },
    listStyles: async () => [...bundledStyles(), ...userStyles],
    loadStyleFolder,
    openStylesFolder: async () => null,
    saveProject: async (json: string, current: string | null, saveAs: boolean) => {
      const blob = new Blob([json], { type: 'application/json' });
      if (hasFS && projectHandle && !saveAs) {
        const w = await projectHandle.createWritable();
        await w.write(blob);
        await w.close();
        return projectHandle.name;
      }
      if (hasFS) {
        try {
          const h = await (window as any).showSaveFilePicker({ suggestedName: current ?? 'project.oanim', types: [{ description: 'Offline Animator project', accept: { 'application/json': ['.oanim'] } }] });
          const w = await h.createWritable();
          await w.write(blob);
          await w.close();
          projectHandle = h;
          return h.name;
        } catch (e: any) { if (e?.name === 'AbortError') return null; }
      }
      return saveBlob(blob, current ?? 'project.oanim');
    },
    openProject: async () => {
      if (typeof (window as any).showOpenFilePicker === 'function') {
        try {
          const [h] = await (window as any).showOpenFilePicker({ types: [{ description: 'Offline Animator project', accept: { 'application/json': ['.oanim', '.json'] } }] });
          projectHandle = h;
          const f = await h.getFile();
          return { path: f.name, json: await f.text() };
        } catch (e: any) { if (e?.name === 'AbortError') return null; }
      }
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.oanim,.json';
      const f: File | undefined = await new Promise((res) => { input.onchange = () => res(input.files?.[0]); input.click(); });
      return f ? { path: f.name, json: await f.text() } : null;
    },
    exportBegin: async (o: any) => {
      if (job) throw new Error('An export is already running.');
      job = o.format === 'mp4' ? await mp4Job(o) : o.format === 'gif' ? gifJob(o) : pngJob(o);
      return { path: `${o.name}.${job.ext}` };
    },
    exportFrame: async (d: Uint8Array) => { if (!job) throw new Error('No export running.'); await job.push(d); return true; },
    exportEnd: async (cancel: boolean) => {
      const j = job;
      job = null;
      if (!j) return { ok: false, error: 'No export running.' };
      if (cancel) return { ok: false, error: 'Cancelled' };
      try {
        const blob = await j.finish();
        const where = await saveBlob(blob, `${j.name}.${j.ext}`, [{ description: j.ext.toUpperCase(), accept: { [j.mime]: ['.' + j.ext] } }]);
        return where ? { ok: true, path: where } : { ok: false, error: 'Not saved' };
      } catch (e: any) {
        return { ok: false, error: e?.message ?? String(e) };
      }
    },
    writeAe: async (name: string, files: { path: string; base64?: string; text?: string }[]) => {
      const z: Zippable = {};
      const root = `${name} - After Effects/`;
      for (const f of files) {
        const data = f.text !== undefined ? new TextEncoder().encode(f.text) : Uint8Array.from(atob(f.base64 ?? ''), (c) => c.charCodeAt(0));
        z[root + f.path] = [data, { level: f.path.endsWith('.png') ? 0 : 6 }];
      }
      return saveBlob(new Blob([zipSync(z)], { type: 'application/zip' }), `${name} - After Effects.zip`, [{ description: 'ZIP', accept: { 'application/zip': ['.zip'] } }]);
    },
    showItem: async () => {},
  };
}
