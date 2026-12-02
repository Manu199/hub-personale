/**
 * The in-memory Nextcloud of the API tests, served over HTTP for the end-to-end tests and for
 * trying the Drive locally without a real Nextcloud:
 *
 *   pnpm exec tsx e2e/fake-nextcloud-server.ts 4180
 *
 * then start QG with NEXTCLOUD_URL=http://127.0.0.1:4180, NEXTCLOUD_USER=qg and
 * NEXTCLOUD_APP_PASSWORD=app-password-test. `POST /__control/offline` and `/__control/online`
 * simulate Nextcloud going down.
 */
import http from 'node:http';
import { FakeNextcloud } from '../apps/api/test/fake-nextcloud';

const port = Number(process.argv[2] ?? '4180');
const nextcloud = new FakeNextcloud();
nextcloud.addFolder('/Documents');
nextcloud.addFolder('/Photos');
nextcloud.addFile('/Documents/Benvenuto.txt', 'Questo file arriva dal Nextcloud finto dei test.');

const server = http.createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    void (async () => {
      const url = request.url ?? '/';
      if (url.startsWith('/__control/')) {
        // Control endpoints work even while "offline".
        nextcloud.offline = url === '/__control/offline';
        response.writeHead(204).end();
        return;
      }
      if (url === '/health') {
        response.writeHead(200).end('ok');
        return;
      }
      if (nextcloud.offline) {
        // A dead server: the connection is dropped without an answer.
        request.socket.destroy();
        return;
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        if (typeof value === 'string') headers.set(name, value);
      }
      const body = Buffer.concat(chunks);
      const answer = await nextcloud.fetch(`http://127.0.0.1:${String(port)}${url}`, {
        method: request.method ?? 'GET',
        headers,
        ...(body.length > 0 ? { body: new Uint8Array(body) } : {}),
      });
      response.writeHead(answer.status, Object.fromEntries(answer.headers.entries()));
      response.end(Buffer.from(await answer.arrayBuffer()));
    })().catch((error: unknown) => {
      console.error(error);
      response.writeHead(500).end();
    });
  });
});

server.listen(port, '127.0.0.1', () => {
  console.warn(`Nextcloud finto su http://127.0.0.1:${String(port)}`);
});
