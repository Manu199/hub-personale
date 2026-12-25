// Writes a .br and a .gz copy beside every script and style of the build, so the server (a small
// Celeron) sends them as they are. Only the hashed files: the others are tiny or change name.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';

const assets = fileURLToPath(import.meta.resolve('../dist/assets'));
for (const name of readdirSync(assets)) {
  if (!/\.(js|css|svg)$/.test(name)) continue;
  const file = path.join(assets, name);
  const content = readFileSync(file);
  if (content.length < 1024) continue;
  writeFileSync(`${file}.br`, zlib.brotliCompressSync(content));
  writeFileSync(`${file}.gz`, zlib.gzipSync(content, { level: 9 }));
}
