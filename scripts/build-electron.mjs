import { build } from 'esbuild';
const common = { bundle: true, platform: 'node', target: 'node20', external: ['electron', 'ffmpeg-static'], format: 'cjs', sourcemap: true };
await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.js' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.js' });
console.log('electron built');
