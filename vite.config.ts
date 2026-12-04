import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build --mode web` makes one self-contained HTML file that runs offline in Edge or Chrome.
const WEB_CSP =
  "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline' data:; img-src data: blob:; " +
  "font-src data: blob:; media-src data: blob:; worker-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

const webCsp = (): Plugin => ({
  name: 'web-csp',
  transformIndexHtml: (html) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, `<meta http-equiv="Content-Security-Policy" content="${WEB_CSP}" />`),
});

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'web' ? [react(), webCsp(), viteSingleFile()] : [react()],
  build: mode === 'web'
    ? { outDir: 'dist-web', emptyOutDir: true, assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 100000 }
    : { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any));
