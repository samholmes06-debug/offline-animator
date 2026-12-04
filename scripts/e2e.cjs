// End-to-end check: run with
//   OANIM_E2E=$PWD/scripts/e2e.cjs OANIM_FIXTURES=/path/to/fixtures OANIM_OUT=/tmp/out xvfb-run npx electron .
// Fixtures: infographic.svg, infographic.pdf, flat.png
const fs = require('fs');
const path = require('path');

const FIX = process.env.OANIM_FIXTURES;
const OUT = process.env.OANIM_OUT || '/tmp/oanim-e2e';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async function run(win, helpers) {
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`);
  const shot = async (name) => {
    await sleep(400);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, name + '.png'), img.toPNG());
    console.log('screenshot', name);
  };
  const log = (...a) => console.log('[e2e]', ...a);

  // wait for style packs
  for (let i = 0; i < 50; i++) {
    if (await js(`return !!window.__oa && !!window.__oa.useStore.getState().style`)) break;
    await sleep(200);
  }
  log('style loaded:', await js(`return window.__oa.useStore.getState().style.name`));
  await shot('01-empty');

  // Templates: one scene each
  const n = await js(`
    const { actions, TEMPLATES, useStore } = window.__oa;
    for (const t of TEMPLATES) actions.addTemplate(t);
    return useStore.getState().project.scenes.length;`);
  log('scenes after templates:', n);
  await js(`window.__oa.actions.addBrandChrome(); window.__oa.useStore.getState().setScene(1); window.__oa.useStore.getState().setTime(2.2);`);
  await shot('02-template-cards');
  await js(`window.__oa.useStore.getState().setScene(2); window.__oa.useStore.getState().setTime(1.6);`);
  await shot('03-template-donuts-mid');
  await js(`window.__oa.useStore.getState().setScene(4); window.__oa.useStore.getState().setTime(3.2);`);
  await shot('04-template-branch');

  // Import SVG artwork into a new scene, animate the cards one by one
  const svgText = fs.readFileSync(path.join(FIX, 'infographic.svg'), 'utf8');
  const svgInfo = await js(`
    const { actions, useStore } = window.__oa;
    const idx = actions.addScene(null, 'Imported SVG');
    const f = new File([${JSON.stringify(svgText)}], 'infographic.svg', { type: 'image/svg+xml' });
    await actions.importFiles([f], () => {});
    await new Promise(r => setTimeout(r, 600));
    const st = useStore.getState();
    const L = st.project.scenes[idx].layers;
    const cards = L.find(l => l.name === 'Cards');
    const title = L.find(l => l.name === 'Title');
    const conn = L.find(l => l.name === 'Connector');
    st.setTime(0.3);
    st.select([title.id]);
    actions.applyPresetByName('Fade down', { duration: 0.6, stagger: 0.2, ease: [0.16,1,0.3,1], toChildren: false });
    st.setTime(0.8);
    st.select([cards.id]);
    actions.applyPresetByName('Blur in', { duration: 0.7, stagger: 0.3, ease: [0.16,1,0.3,1], toChildren: true });
    st.setTime(1.8);
    st.select([conn.id]);
    actions.applyPresetByName('Wipe on (left to right)', { duration: 1, stagger: 0, ease: [0.16,1,0.3,1], toChildren: false });
    const L2 = useStore.getState().project.scenes[idx].layers;
    return { idx, layers: L.length, names: L.map(l => l.name), cardsKids: L2.filter(l => l.parentId === cards.id).map(l => Object.keys(l.tracks)), bbox: L2.find(l=>l.name==='Card 1').bbox };`);
  log('svg import:', JSON.stringify(svgInfo));
  await js(`window.__oa.useStore.getState().setTime(1.2); window.__oa.useStore.getState().select([])`);
  await shot('05-svg-mid-animation');
  await js(`window.__oa.useStore.getState().setTime(4)`);
  await shot('06-svg-end');

  // PDF import as vector layers
  const pdfB64 = fs.readFileSync(path.join(FIX, 'infographic.pdf')).toString('base64');
  const pdfInfo = await js(`
    const { fileImport, svgImport, actions, useStore } = window.__oa;
    const bin = Uint8Array.from(atob(${JSON.stringify(pdfB64)}), c => c.charCodeAt(0));
    const doc = await fileImport.openPdf(bin.buffer);
    const svg = await fileImport.pdfPageToSvg(doc, 1);
    const st = useStore.getState();
    const res = svgImport.importSvgString(svg, 'pdf p1', st.project.width, st.project.height, 5);
    const idx = actions.addScene(null, 'Imported PDF');
    st.update(p => { p.defs += res.defs; p.scenes[idx].layers.push(...res.layers); });
    return { pages: doc.numPages, layers: res.layers.length, kinds: res.layers.map(l => l.kind + ':' + (l.tag || '')).slice(0, 30) };`);
  log('pdf import:', JSON.stringify(pdfInfo));
  await shot('07-pdf-vector');

  // PNG + slice
  const pngB64 = fs.readFileSync(path.join(FIX, 'flat.png')).toString('base64');
  const sliceInfo = await js(`
    const { fileImport, slice, actions, useStore } = window.__oa;
    const idx = actions.addScene(null, 'Flat image sliced');
    const asset = await fileImport.makeImageAsset('data:image/png;base64,${pngB64}', 'flat.png');
    const st = useStore.getState();
    const layer = fileImport.imageLayerFor(asset, st.project.width, st.project.height, 5, true);
    st.update(p => { p.assets[asset.id] = asset; p.scenes[idx].layers.push(layer); });
    const pieces = [];
    for (const [i, x] of [[0, 20], [1, 330], [2, 640]]) {
      const s2 = useStore.getState();
      const lay = s2.project.scenes[idx].layers.find(l => l.id === layer.id);
      const res = await slice.sliceImageLayer(lay, s2.project.assets[lay.assetId], { x: x * 1920 / 960, y: 180 * 1080 / 540, w: 270 * 2, h: 280 * 2 }, 'fill', 'card ' + (i + 1));
      s2.update(p => { p.assets[res.piece.id] = res.piece; p.assets[res.base.id] = res.base; const L = p.scenes[idx].layers; L.find(l => l.id === layer.id).assetId = res.base.id; L.push(res.pieceLayer); });
      pieces.push(res.pieceLayer.id);
    }
    const s3 = useStore.getState();
    s3.setTime(0.5);
    s3.select(pieces);
    actions.applyPresetByName('Pop in', { duration: 0.6, stagger: 0.35, ease: [0.16,1,0.3,1], toChildren: false });
    return { pieces: pieces.length };`);
  log('slice:', JSON.stringify(sliceInfo));
  await js(`window.__oa.useStore.getState().setTime(0.95); window.__oa.useStore.getState().select([])`);
  await shot('08-slice-mid');

  // Offline guarantee
  const net = await js(`try { await fetch('https://example.com/'); return 'REACHED NETWORK'; } catch (e) { return 'blocked: ' + e.message; }`);
  log('network:', net, 'blocked count', helpers.blocked());

  // After Effects export
  const ae = await js(`
    const st = window.__oa.useStore.getState();
    const t0 = performance.now();
    const { files, notes } = await window.__oa.buildAfterEffects(st.project, st.style, () => {});
    const dir = await window.api.writeAe('test', files, ${JSON.stringify(path.join(OUT, 'ae'))});
    return { dir, files: files.length, notes, ms: Math.round(performance.now() - t0) };`);
  log('ae', JSON.stringify(ae));

  // Exports
  const total = await js(`return window.__oa.useStore.getState().project.scenes.reduce((a, s) => a + s.duration, 0)`);
  log('total duration', total);
  const t0 = Date.now();
  const mp4 = await js(`
    const { runExport, useStore } = window.__oa;
    const st = useStore.getState();
    return await runExport(st.project, st.style, { format: 'mp4', scale: 1, fps: 30, range: ${process.env.OANIM_QUICK ? '{ from: 0, to: 6 }' : "'all'"}, includeAudio: false, transparent: false, testPath: ${JSON.stringify(path.join(OUT, 'full.mp4'))} }, () => {}, () => false);`);
  log('mp4', JSON.stringify(mp4), 'seconds', (Date.now() - t0) / 1000);
  const gif = await js(`
    const { runExport, useStore } = window.__oa;
    const st = useStore.getState();
    return await runExport(st.project, st.style, { format: 'gif', scale: 0.5, fps: 15, range: { from: 6, to: 10 }, includeAudio: false, transparent: false, testPath: ${JSON.stringify(path.join(OUT, 'cards.gif'))} }, () => {}, () => false);`);
  log('gif', JSON.stringify(gif));
  const mov = await js(`
    const { runExport, useStore } = window.__oa;
    const st = useStore.getState();
    return await runExport(st.project, st.style, { format: 'mov', scale: 0.5, fps: 30, range: { from: 6, to: 8 }, includeAudio: false, transparent: true, testPath: ${JSON.stringify(path.join(OUT, 'alpha.mov'))} }, () => {}, () => false);`);
  log('mov', JSON.stringify(mov));

  // Save project round-trip
  const json = await js(`return JSON.stringify(window.__oa.useStore.getState().project)`);
  fs.writeFileSync(path.join(OUT, 'test.oanim'), json);
  log('project bytes', json.length);
  await shot('09-final');
};
