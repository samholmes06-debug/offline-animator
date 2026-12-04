# Offline Animator

> **To use the app, open `Offline Animator.html`** (double-click it, and it opens in Edge or Chrome).
> `index.html` is the source code for developers and shows a blank page if you open it directly.

A desktop motion graphics editor for animating infographics. It runs fully offline: no AI, no cloud, no network calls.
Your artwork never leaves your computer.

## What it does

- **Import your own artwork.** You can import SVG (layers kept), PDF and Illustrator `.ai` files (split into separate
  text, shape and image layers), and PNG/JPG. For flat artwork, the **Slice** tool cuts an image into pieces you can
  animate. It fills the hole it leaves by blending the surrounding colours, so gradients carry on smoothly.
- **Animate anything.** Keyframe position, scale (uniform or per axis), rotation, opacity, blur, wipe reveal, draw-on
  for lines, chart progress and text reveal. A bezier easing editor shapes each keyframe.
- **Presets with stagger.** Fade up, blur in, pop, slide, wipe, draw on, grow, type on, and their exits. Select a group
  and its pieces animate one after another.
- **Charts and diagrams.** Donut and ring charts with counting numbers, bar charts, counters, connectors, curved
  dotted paths with a travelling dot, speed lines, radial bursts and QR codes.
- **Text.** Word, line or letter reveals. Wrap `*words*` in stars to use the highlight colour.
- **Scenes and transitions.** Cut, cross-fade, blur-through and slide. Brand chrome (logo, corner shapes, footer)
  stays on top of every scene.
- **Style packs** live in `styles/`, each with its colours, fonts, background, timing and brand chrome. Templates
  restyle automatically.
- **Voiceover.** Import an MP3 or WAV file. It plays with the preview and is mixed into MP4 and MOV exports.
- **Export, all local, through the bundled FFmpeg:**
  - MP4 (H.264)
  - MOV with transparency (ProRes 4444)
  - GIF
  - PNG sequence
  - **After Effects**: a `.jsx` build script plus artwork

## After Effects export

Choose **Export → After Effects project**. To use it in After Effects, go to **File → Scripts → Run Script File** and
pick `Build in After Effects.jsx` from the exported folder. The script builds the following:

- One comp per scene, plus a `MASTER` comp that plays the scenes in order with their transitions.
- Groups as null parents. Group opacity and blur are passed down to child layers through expressions.
- Position, scale, rotation, opacity, blur (Gaussian Blur effect) and wipes (Linear Wipe effect), each with its
  keyframe easing.
- Text as editable text layers, with word, line or letter reveals as a Text Animator. Highlight colours carry over in
  After Effects 2024 and newer.
- Charts, counters and draw-on lines as image sequences, with time remapping.

Install the style's fonts on the computer that runs After Effects, so the text layers pick them up.

## Offline guarantee

- The app blocks every network request that is not a local file. The status bar shows how many it has blocked.
- A strict Content Security Policy is applied, with no CDNs. All fonts, PDF.js and FFmpeg are bundled.
- There is no auto-update, telemetry or crash reporting. The spellchecker is off, because it downloads dictionaries.
- Projects save to `.oanim` files wherever you choose, with images embedded. `.gitignore` keeps projects and exports
  out of this repository.

## Using it with no install (browser version)

Run `npm run build:web` to create `dist-web/Offline Animator.html`. That one file holds the whole app, so copy it
anywhere and double-click it to open it in Edge or Chrome. It stays offline because the page's security policy blocks
every network connection. The browser version differs from the desktop app in a few ways:

- **Video:** MP4 uses the browser's built-in H.264 encoder, and a voiceover is added when the browser supports AAC.
- **Transparency:** instead of a MOV, you get transparent output as a zip of PNG frames.
- **Saving:** Save uses the browser's "Save as" dialog. Older browsers download the file instead.
- **Styles:** **Load style…** adds a style pack folder for the current session.

## Using it (Windows desktop app)

Download the installer or the zip from the GitHub release. Alternatively, build it yourself:

```bash
npm install
npm run dist:win      # creates release/Offline Animator Setup x.y.z.exe and a portable zip
```

Development:

```bash
npm install
npm run dev           # Vite + Electron with hot reload
npm test              # unit tests
```

### Shortcuts

| Key | Action |
| --- | --- |
| Space | Play / pause (Shift+Space plays on through every scene) |
| ← → | Step one frame (Shift: ten frames) |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+D | Duplicate |
| Ctrl+G | Group |
| Delete | Delete the selected layers or keyframes |
| Ctrl+S | Save |
| Alt+click | Select the innermost piece on the canvas |

## Adding a style pack

Copy `styles/teal-lime`, rename the folder and edit `style.json`, then add your font files and `chrome.svg`. Put
the folder in `styles/` to share it through Git, or in `Documents/Offline Animator/styles` to keep it on one PC.
See `styles/README.md`.

## Project layout

```
electron/        main process: offline lockdown, file dialogs, FFmpeg export, AE file writer
src/model/       data model, keyframes and easing, presets, templates, store (undo/redo)
src/render/      pure SVG renderer (same code for the preview and the export)
src/import/      SVG, PDF and image import, slice tool
src/export/      video export, After Effects script generator
src/ui/          React editor UI
styles/          style packs (colours, fonts, chrome)
scripts/e2e.cjs  end-to-end test, run under Electron
```
