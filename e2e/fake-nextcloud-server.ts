/**
 * The in-memory Nextcloud of the API tests, served over HTTP for the end-to-end tests and for
 * trying the Drive locally without a real Nextcloud:
 *
 *   pnpm exec tsx e2e/fake-nextcloud-server.ts 4180
 *
 * then start QG with NEXTCLOUD_URL=http://127.0.0.1:4180, NEXTCLOUD_USER=qg and
 * NEXTCLOUD_APP_PASSWORD=app-password-test. `POST /__control/offline` and `/__control/online`
 * simulate Nextcloud going down.
 *
 * It also answers `GET /v1/forecast` like Open-Meteo (set OPEN_METEO_URL to the same address),
 * so the Home weather works without reaching the internet, and `/rest/*` like Navidrome
 * (NAVIDROME_URL = the same address, NAVIDROME_USER=qg, NAVIDROME_PASSWORD=navidrome-password-test)
 * with a small library of playable WAV files.
 */
import http from 'node:http';
import { FakeNavidrome } from '../apps/api/test/fake-navidrome';
import { FakeNextcloud } from '../apps/api/test/fake-nextcloud';

const port = Number(process.argv[2] ?? '4180');
const nextcloud = new FakeNextcloud();
nextcloud.addFolder('/Documents');
nextcloud.addFolder('/Photos');
nextcloud.addFile('/Documents/Benvenuto.txt', 'Questo file arriva dal Nextcloud finto dei test.');
const navidrome = new FakeNavidrome({ playable: true });

/** A fixed Open-Meteo answer for today and the next two days (Italian dates). */
function fakeForecast(): unknown {
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
      timeZone: 'Europe/Rome',
    });
  const days = [day(0), day(1), day(2)];
  return {
    current: {
      temperature_2m: 7.4,
      apparent_temperature: 5.1,
      weather_code: 2,
      is_day: 1,
      wind_speed_10m: 9.5,
      precipitation: 0,
    },
    daily: {
      time: days,
      weather_code: [2, 61, 0],
      temperature_2m_max: [9.8, 8.1, 11.2],
      temperature_2m_min: [1.2, 3.4, 0.6],
      precipitation_probability_max: [10, 80, 5],
      sunrise: days.map((date) => `${date}T07:38`),
      sunset: days.map((date) => `${date}T16:41`),
    },
  };
}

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
      if (url.startsWith('/v1/forecast')) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(fakeForecast()));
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
      const target = url.startsWith('/rest/') ? navidrome : nextcloud;
      const answer = await target.fetch(`http://127.0.0.1:${String(port)}${url}`, {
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
