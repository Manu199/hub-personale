// Starts the API (tsx watch, :3000) and the web app (Vite, :5173) together for development.
//
// A PORT variable inherited from the launching tool (IDE, preview runners) would make the API
// listen on Vite's port, so it is removed here: the API port comes from .env (default 3000).
import { spawn } from 'node:child_process';

const env = { ...process.env };
delete env.PORT;

// A single command string: on Windows pnpm is a .cmd shim and needs a shell to start.
const child = spawn('pnpm --filter @qg/api --filter @qg/web --parallel run dev', {
  stdio: 'inherit',
  env,
  shell: true,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code) => process.exit(code ?? 0));
