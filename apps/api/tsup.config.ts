import fs from 'node:fs';
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { main: 'src/main.ts', cli: 'src/cli.ts', healthcheck: 'src/healthcheck.ts' },
  format: 'esm',
  platform: 'node',
  target: 'node24',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: true,
  // Bundle our workspace code (shared schemas included); keep npm packages external so that
  // native modules (better-sqlite3) and their prebuilt binaries are loaded from node_modules.
  noExternal: [/^@qg\//],
  async onSuccess() {
    fs.cpSync('src/db/migrations', 'dist/migrations', { recursive: true });
  },
});
