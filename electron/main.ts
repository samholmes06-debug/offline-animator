import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron';
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
let win: BrowserWindow | null = null;
let blockedRequests = 0;

function ffmpegPath(): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  let p: string = require('ffmpeg-static');
  if (app.isPackaged) p = p.replace('app.asar', 'app.asar.unpacked');
  return p;
}

function stylesDirs(): string[] {
  const builtIn = app.isPackaged ? path.join(process.resourcesPath, 'styles') : path.join(app.getAppPath(), 'styles');
  const user = path.join(app.getPath('documents'), 'Offline Animator', 'styles');
  return [builtIn, user];
}

/** Hard offline guarantee: every request that is not a local file is cancelled. */
function lockDownNetwork() {
  const allow = (url: string) =>
    url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('devtools:') || url.startsWith('chrome-extension:') ||
    (!!DEV_URL && (url.startsWith(DEV_URL) || url.startsWith(DEV_URL.replace('http', 'ws'))));
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    if (allow(details.url)) return cb({});
    blockedRequests++;
    console.warn('[offline] blocked request:', details.url);
    cb({ cancel: true });
  });
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1200,
    minHeight: 720,
    backgroundColor: '#15181c',
    title: 'Offline Animator',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!DEV_URL || !url.startsWith(DEV_URL)) e.preventDefault();
  });
  win.on('close', (e) => {
    if (!win) return;
    const dirty = (win as any).__dirty;
    if (dirty) {
      const r = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Quit without saving', 'Cancel'], defaultId: 1, message: 'You have unsaved changes. Quit anyway?' });
      if (r === 1) e.preventDefault();
    }
  });
  if (process.env.OANIM_E2E) {
    const script = process.env.OANIM_E2E;
    win.webContents.once('did-finish-load', async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        await require(script)(win, { blocked: () => blockedRequests });
        app.exit(0);
      } catch (e) {
        console.error('E2E FAILED', e);
        app.exit(1);
      }
    });
  }
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
}

app.whenReady().then(() => {
  lockDownNetwork();
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'File', submenu: [{ role: 'quit' }] },
      { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { role: 'togglefullscreen' }] },
    ]),
  );
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// ---------- IPC ----------

ipcMain.handle('app:info', () => ({ version: app.getVersion(), blockedRequests, platform: process.platform, ffmpeg: fs.existsSync(ffmpegPath()) }));
ipcMain.on('app:dirty', (_e, dirty: boolean) => { if (win) (win as any).__dirty = dirty; });

ipcMain.handle('styles:list', () => {
  const out: any[] = [];
  for (const dir of stylesDirs()) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      const folder = path.join(dir, name);
      const file = path.join(folder, 'style.json');
      if (!fs.existsSync(file)) continue;
      try {
        const style = JSON.parse(fs.readFileSync(file, 'utf8'));
        style.id = style.id || name;
        for (const f of style.fonts ?? []) {
          const fp = path.join(folder, f.file);
          if (!fs.existsSync(fp)) continue;
          const ext = path.extname(fp).slice(1).toLowerCase();
          const mime = ext === 'ttf' ? 'font/ttf' : ext === 'otf' ? 'font/otf' : ext === 'woff' ? 'font/woff' : 'font/woff2';
          f.dataUrl = `data:${mime};base64,${fs.readFileSync(fp).toString('base64')}`;
        }
        if (style.chrome && fs.existsSync(path.join(folder, style.chrome))) style.chromeSvg = fs.readFileSync(path.join(folder, style.chrome), 'utf8');
        out.push(style);
      } catch (err) {
        console.error('Bad style pack', folder, err);
      }
    }
  }
  return out;
});

ipcMain.handle('styles:openFolder', async () => {
  const dir = stylesDirs()[1];
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return dir;
});

ipcMain.handle('project:save', async (_e, json: string, current: string | null, saveAs: boolean) => {
  let target = current;
  if (!target || saveAs) {
    const r = await dialog.showSaveDialog(win!, { title: 'Save project', defaultPath: current ?? 'project.oanim', filters: [{ name: 'Offline Animator project', extensions: ['oanim'] }] });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath;
  }
  fs.writeFileSync(target, json, 'utf8');
  return target;
});

ipcMain.handle('project:open', async () => {
  const r = await dialog.showOpenDialog(win!, { title: 'Open project', properties: ['openFile'], filters: [{ name: 'Offline Animator project', extensions: ['oanim', 'json'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { path: r.filePaths[0], json: fs.readFileSync(r.filePaths[0], 'utf8') };
});

// ---------- Export through bundled FFmpeg ----------

interface ExportJob { proc: ChildProcessWithoutNullStreams; out: string; log: string; done: Promise<number>; tmp: string[] }
let job: ExportJob | null = null;

ipcMain.handle('export:begin', async (_e, o: { format: 'mp4' | 'mov' | 'gif' | 'png'; width: number; height: number; fps: number; audio?: { dataUrl: string; offset: number; volume: number } | null; name: string; testPath?: string }) => {
  if (job) throw new Error('An export is already running.');
  let out = o.testPath ?? '';
  if (!out) {
    if (o.format === 'png') {
      const r = await dialog.showOpenDialog(win!, { title: 'Choose a folder for the PNG frames', properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      out = path.join(r.filePaths[0], `${o.name}_%05d.png`);
    } else {
      const r = await dialog.showSaveDialog(win!, { title: 'Export video', defaultPath: `${o.name}.${o.format}`, filters: [{ name: o.format.toUpperCase(), extensions: [o.format] }] });
      if (r.canceled || !r.filePath) return null;
      out = r.filePath;
    }
  }
  const tmp: string[] = [];
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${o.width}x${o.height}`, '-r', String(o.fps), '-i', 'pipe:0'];
  const withAudio = !!o.audio && o.format !== 'gif' && o.format !== 'png';
  if (withAudio) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(o.audio!.dataUrl);
    if (m) {
      const f = path.join(os.tmpdir(), `oanim-audio-${Date.now()}`);
      fs.writeFileSync(f, Buffer.from(m[2], 'base64'));
      tmp.push(f);
      if (o.audio!.offset) args.push('-itsoffset', String(o.audio!.offset));
      args.push('-i', f);
    }
  }
  const hasAudio = withAudio && tmp.length > 0;
  switch (o.format) {
    case 'mp4':
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', '-movflags', '+faststart');
      if (hasAudio) args.push('-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-af', `volume=${o.audio!.volume ?? 1}`, '-shortest');
      break;
    case 'mov':
      args.push('-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0');
      if (hasAudio) args.push('-map', '0:v', '-map', '1:a', '-c:a', 'pcm_s16le', '-af', `volume=${o.audio!.volume ?? 1}`, '-shortest');
      break;
    case 'gif':
      args.push('-vf', `fps=${Math.min(o.fps, 25)},scale=${Math.min(o.width, 1280)}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, '-loop', '0');
      break;
    case 'png':
      args.push('-c:v', 'png', '-pix_fmt', 'rgba');
      break;
  }
  args.push(out);
  const proc = spawn(ffmpegPath(), args, { windowsHide: true });
  let log = '';
  proc.stderr.on('data', (d) => (log += d.toString()).length > 20000 && (log = log.slice(-10000)));
  const done = new Promise<number>((res) => proc.on('close', (code) => res(code ?? -1)));
  proc.stdin.on('error', () => {});
  job = { proc, out, log: '', done, tmp };
  (job as any).getLog = () => log;
  return { path: out };
});

ipcMain.handle('export:frame', async (_e, data: Uint8Array) => {
  if (!job) throw new Error('No export running.');
  const ok = job.proc.stdin.write(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  if (!ok) await new Promise<void>((res) => job!.proc.stdin.once('drain', () => res()));
  return true;
});

ipcMain.handle('export:end', async (_e, cancel: boolean) => {
  if (!job) return { ok: false, error: 'No export running.' };
  const j = job;
  job = null;
  if (cancel) j.proc.kill();
  else j.proc.stdin.end();
  const code = await j.done;
  for (const f of j.tmp) fs.rmSync(f, { force: true });
  const log = (j as any).getLog();
  if (cancel) return { ok: false, error: 'Cancelled' };
  return code === 0 ? { ok: true, path: j.out } : { ok: false, error: `FFmpeg failed (code ${code}). ${log.slice(-800)}` };
});

ipcMain.handle('ae:write', async (_e, name: string, files: { path: string; base64?: string; text?: string }[], testDir?: string) => {
  let dir = testDir;
  if (!dir) {
    const r = await dialog.showOpenDialog(win!, { title: 'Choose where to save the After Effects export', properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    dir = path.join(r.filePaths[0], `${name.replace(/[<>:"/\\|?*]+/g, '')} - After Effects`);
  }
  for (const f of files) {
    const target = path.join(dir, f.path);
    if (!target.startsWith(dir)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (f.text !== undefined) fs.writeFileSync(target, f.text, 'utf8');
    else fs.writeFileSync(target, Buffer.from(f.base64 ?? '', 'base64'));
  }
  return dir;
});

ipcMain.handle('shell:showItem', (_e, p: string) => shell.showItemInFolder(p.replace('%05d', '00001')));
