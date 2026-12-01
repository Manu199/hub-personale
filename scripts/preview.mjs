// Serves the production build locally exactly as the container does (Fastify + built SPA),
// with a throw-away database. Run `pnpm build` first.
//
//   pnpm preview            → http://localhost:4173
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = process.env.PORT ?? '4173';
const dataDir = path.resolve('.preview-data');
fs.mkdirSync(dataDir, { recursive: true });

if (!fs.existsSync('apps/api/dist/main.js') || !fs.existsSync('apps/web/dist/index.html')) {
  console.error('Build mancante: esegui prima `pnpm build`.');
  process.exit(1);
}

const child = spawn(process.execPath, ['apps/api/dist/main.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: port,
    PUBLIC_URL: `http://localhost:${port}`,
    DATA_DIR: dataDir,
    WEB_DIST_DIR: path.resolve('apps/web/dist'),
  },
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code) => process.exit(code ?? 0));
