import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const API_DEV_URL = process.env.QG_API_DEV_URL ?? 'http://localhost:3000';

/** Page background of a theme, read from the identity kit: colours are written only there. */
const themeCss = readFileSync(
  fileURLToPath(new URL('../../brand/code/qg-theme.css', import.meta.url)),
  'utf8',
);
function pageBackground(selector: string): string {
  const color = themeCss.split(`${selector} {`)[1]?.match(/--qg-bg:\s*(#[0-9a-f]{6})/i)?.[1];
  if (!color) throw new Error(`--qg-bg not found under "${selector}" in qg-theme.css`);
  return color;
}
const BACKGROUND = {
  light: pageBackground(':root'),
  sand: pageBackground(':root[data-theme="sand"]'),
  dark: pageBackground(':root[data-theme="dark"]'),
};

/** Fills the browser bar colours (<meta name="theme-color">) in index.html. */
const themeColorMeta: Plugin = {
  name: 'qg-theme-color',
  transformIndexHtml: (html) =>
    html
      .replace('%QG_BG_LIGHT%', BACKGROUND.light)
      .replace('%QG_BG_SAND%', BACKGROUND.sand)
      .replace('%QG_BG_DARK%', BACKGROUND.dark),
};

export default defineConfig({
  plugins: [
    themeColorMeta,
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // Registered from React (UpdatePrompt) so the user decides when to reload.
      injectRegister: false,
      registerType: 'prompt',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2,svg,png,ico,webmanifest}'],
        // Not for the offline cache: source maps (debugging) and the Fraunces alphabets that the
        // greeting and page titles never use.
        globIgnores: ['**/*.map', '**/fraunces-{latin-ext,vietnamese}-*'],
      },
      manifest: {
        name: 'QG · Quartier Generale',
        short_name: 'QG',
        description: 'Il mio quartier generale: calendario, diario, drive e azioni.',
        lang: 'it',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: BACKGROUND.light,
        theme_color: BACKGROUND.light,
        categories: ['productivity'],
        icons: [
          {
            src: '/icons/icon-light-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-light-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-light-maskable-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-light-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    // Explicit IPv4: "localhost" can resolve to ::1 only, which some tools cannot reach.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // In development Vite serves the SPA and forwards API calls to Fastify (same origin for cookies).
    proxy: { '/api': { target: API_DEV_URL, changeOrigin: false } },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2023',
  },
});
