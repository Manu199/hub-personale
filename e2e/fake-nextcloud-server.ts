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
 * with a small library of playable WAV files, and `POST /macros/*` like the «Work hours» Apps
 * Script (WORK_HOURS_URL = the same address + /macros/s/qg/exec, WORK_HOURS_SECRET and
 * WORK_HOURS_DOCUMENTS from FAKE_WORK_HOURS, with the current year) with a few worked days, and
 * `/wallet/*` like the Wallet REST API (WALLET_API_URL = the same address + /wallet,
 * WALLET_API_TOKEN from FAKE_WALLET) with a few records this month and last month.
 */
import http from 'node:http';
import { FakeNavidrome } from '../apps/api/test/fake-navidrome';
import { FakeNextcloud } from '../apps/api/test/fake-nextcloud';
import { FakeWallet } from '../apps/api/test/fake-wallet';
import { FakeWorkHours } from '../apps/api/test/fake-work-hours';

const port = Number(process.argv[2] ?? '4180');
const nextcloud = new FakeNextcloud();
nextcloud.addFolder('/Documents');
nextcloud.addFolder('/Photos');
nextcloud.addFile('/Documents/Benvenuto.txt', 'Questo file arriva dal Nextcloud finto dei test.');
const navidrome = new FakeNavidrome({ playable: true });
const thisMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).slice(0, 7);
const workHours = new FakeWorkHours(Number(thisMonth.slice(0, 4)));
workHours.worked(thisMonth, [1, 2, 3]);
const wallet = new FakeWallet();
{
  const [year, month] = thisMonth.split('-').map(Number) as [number, number];
  const lastMonth = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  wallet.add({ amount: 1450, date: `${thisMonth}-01`, categoryId: 'cat-stipendio' });
  wallet.add({
    amount: -36.4,
    date: `${thisMonth}-01`,
    categoryId: 'cat-spesa',
    note: 'Supermercato',
  });
  wallet.add({
    amount: -1.3,
    date: `${thisMonth}-01`,
    categoryId: 'cat-bar',
    accountId: 'acc-contanti',
  });
  wallet.add({ amount: -52, date: `${lastMonth}-12`, categoryId: 'cat-spesa' });
  wallet.add({ amount: -39, date: `${lastMonth}-20`, categoryId: 'cat-trasporti' });
}

/** A fixed Open-Meteo answer for today and the next two days (Italian dates). */
/** Answers both the Home request (3 days) and the «Meteo» page request (hours, 10 days). */
function fakeForecast(): unknown {
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
      timeZone: 'Europe/Rome',
    });
  const days = Array.from({ length: 10 }, (_, offset) => day(offset));
  const codes = [2, 61, 0, 3, 80, 1, 0, 45, 63, 2];
  const hours = days.flatMap((date) =>
    Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, '0')}:00`),
  );
  const nowHour = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }).slice(11, 13);
  return {
    current: {
      time: `${day(0)}T${nowHour}:15`,
      temperature_2m: 7.4,
      apparent_temperature: 5.1,
      relative_humidity_2m: 72,
      weather_code: 2,
      is_day: 1,
      wind_speed_10m: 9.5,
      wind_direction_10m: 200,
      wind_gusts_10m: 21.3,
      precipitation: 0,
      pressure_msl: 1016.4,
      cloud_cover: 40,
    },
    hourly: {
      time: hours,
      temperature_2m: hours.map((_, index) => 4 + 5 * Math.sin(((index % 24) - 8) / 4)),
      weather_code: hours.map((_, index) => codes[Math.floor(index / 24)] ?? 0),
      precipitation_probability: hours.map((_, index) => (index * 7) % 60),
      is_day: hours.map((_, index) => (index % 24 >= 8 && index % 24 < 17 ? 1 : 0)),
      uv_index: hours.map((_, index) => (index % 24 === 12 ? 2.1 : 0.4)),
      visibility: hours.map(() => 24_000),
      dew_point_2m: hours.map(() => 2.6),
    },
    daily: {
      time: days,
      weather_code: codes,
      temperature_2m_max: [9.8, 8.1, 11.2, 10.4, 7.9, 9.1, 12.3, 8.8, 7.5, 10],
      temperature_2m_min: [1.2, 3.4, 0.6, 2.2, 3.1, 1.8, 0.9, 2.5, 3.8, 1.1],
      precipitation_probability_max: [10, 80, 5, 20, 70, 10, 0, 15, 90, 5],
      precipitation_sum: [0, 6.2, 0, 0.4, 4.1, 0, 0, 0.2, 12.8, 0],
      sunrise: days.map((date) => `${date}T07:38`),
      sunset: days.map((date) => `${date}T16:41`),
      uv_index_max: [2.1, 1.2, 2.4, 1.8, 1.1, 2.2, 2.5, 1.4, 0.9, 2],
      wind_speed_10m_max: [14, 22, 9, 12, 25, 11, 8, 10, 30, 13],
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
      if (url.startsWith('/v1/search')) {
        // Open-Meteo's geocoding: one city, whatever the name.
        const city = { id: 3165524, name: 'Torino', latitude: 45.07, longitude: 7.69 };
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({ results: [{ ...city, country: 'Italia', admin1: 'Piemonte' }] }),
        );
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
      const target = url.startsWith('/rest/')
        ? navidrome
        : url.startsWith('/macros/')
          ? workHours
          : url.startsWith('/wallet/')
            ? wallet
            : nextcloud;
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
