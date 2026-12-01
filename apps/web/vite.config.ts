import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const API_DEV_URL = process.env.QG_API_DEV_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
