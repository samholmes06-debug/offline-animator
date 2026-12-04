# Style packs

Each folder here is one style. The app loads every folder that has a `style.json`.
You can also drop style folders into `Documents/Offline Animator/styles` on your PC.

A style pack contains:

- `style.json`: name, colour palette, heading and body fonts, background gradient
  and glows, default animation timing (duration, stagger, easing), and the brand chrome file.
- `fonts/`: font files (`.woff2`, `.woff`, `.ttf`, `.otf`) referenced by `style.json`.
- `chrome.svg` (optional): logo, corner shapes and footer drawn on top of every scene.

Templates (title card, stat cards, donuts, pipeline, end card...) read the palette and
fonts from the active style, so a new style restyles all templates automatically.

Keep client artwork and projects out of this repository. Style packs should only contain
brand-neutral or approved shared assets.
