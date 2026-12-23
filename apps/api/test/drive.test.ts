import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  UPLOAD_CHUNK_SIZE,
  apiErrorSchema,
  categoryListSchema,
  driveListSchema,
  entryDetailSchema,
  uploadSchema,
  type Upload,
} from '@qg/shared';
import { OPEN_DURATION_MS } from '../src/integrations/nextcloud/circuit-breaker';
import { CSRF, createTestApp, login, type TestAppOptions, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup(options: TestAppOptions = {}) {
  const ctx = await createTestApp(options);
  contexts.push(ctx);
  // "Ricordami": some tests move the clock forward by a day.
  const cookies = await login(ctx.app, { remember: true });
  const call = async (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    payload?: unknown,
    headers: Record<string, string> = {},
  ) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: { ...(method === 'GET' ? {} : CSRF), ...headers },
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const nc = ctx.http.nextcloud;

  /** Uploads `data` in 10 MiB chunks through the API and completes it. */
  const upload = async (
    folder: string,
    fileName: string,
    data: Buffer,
    extra: Record<string, unknown> = {},
  ) => {
    const created = await call('POST', '/api/drive/uploads', {
      folder,
      fileName,
      size: data.length,
      lastModified: Date.UTC(2026, 10, 20),
      fingerprint: `${fileName}|${String(data.length)}|1`,
      ...extra,
    });
    if (created.statusCode !== 201) throw new Error(created.body);
    const info = uploadSchema.parse(created.json());
    for (let n = 1; n <= info.chunkCount; n += 1) {
      const chunk = data.subarray((n - 1) * UPLOAD_CHUNK_SIZE, n * UPLOAD_CHUNK_SIZE);
      const res = await call('PUT', `/api/drive/uploads/${info.id}/chunks/${String(n)}`, chunk, {
        'content-type': 'application/octet-stream',
      });
      if (res.statusCode !== 200) throw new Error(res.body);
    }
    const done = await call('POST', `/api/drive/uploads/${info.id}/complete`);
    if (done.statusCode !== 200) throw new Error(done.body);
    return uploadSchema.parse(done.json());
  };
  return { ctx, call, nc, upload, cookies };
}

describe('drive without Nextcloud', () => {
  it('says it is not configured and the rest of the site works', async () => {
    const { call } = await setup({ withoutNextcloud: true });
    const status = (await call('GET', '/api/drive/status')).json<unknown>();
    expect(status).toMatchObject({ configured: false, online: false });
    const list = await call('GET', '/api/drive/list?path=/');
    expect(list.statusCode).toBe(503);
    expect(apiErrorSchema.parse(list.json()).error.code).toBe('NEXTCLOUD_NOT_CONFIGURED');
    expect((await call('GET', '/api/calendar/calendars')).statusCode).toBe(200);
  });
});

describe('browsing and managing files', () => {
  it('lists, creates, renames, moves and deletes', async () => {
    const { call, nc } = await setup();
    nc.addFile('/Scuola/Reti/subnetting.pdf', 'pdf');
    nc.addFile('/Scuola/appunti.txt', 'ciao');
    let list = driveListSchema.parse((await call('GET', '/api/drive/list?path=/Scuola')).json());
    expect(list.entries.map((entry) => [entry.name, entry.kind])).toEqual([
      ['Reti', 'folder'],
      ['appunti.txt', 'file'],
    ]);
    expect(list.folder.size).toBe(7);

    expect(
      (await call('POST', '/api/drive/folders', { parent: '/Scuola', name: 'Sistemi' })).statusCode,
    ).toBe(201);
    const duplicate = await call('POST', '/api/drive/folders', {
      parent: '/Scuola',
      name: 'Sistemi',
    });
    expect(apiErrorSchema.parse(duplicate.json()).error.message).toBe(
      'Esiste già un elemento con questo nome.',
    );
    const badName = await call('POST', '/api/drive/folders', { parent: '/Scuola', name: 'a/b' });
    expect(badName.statusCode).toBe(400);

    // Rename = move within the same folder; then move into another folder.
    let res = await call('POST', '/api/drive/move', {
      from: '/Scuola/appunti.txt',
      toFolder: '/Scuola',
      name: 'note.txt',
    });
    expect(res.json()).toMatchObject({ path: '/Scuola/note.txt' });
    res = await call('POST', '/api/drive/move', {
      from: '/Scuola/note.txt',
      toFolder: '/Scuola/Sistemi',
    });
    expect(res.json()).toMatchObject({ path: '/Scuola/Sistemi/note.txt' });
    expect(nc.read('/Scuola/Sistemi/note.txt')).toBe('ciao');
    res = await call('POST', '/api/drive/move', { from: '/Scuola', toFolder: '/Scuola/Reti' });
    expect(apiErrorSchema.parse(res.json()).error.message).toBe(
      'Non puoi spostare una cartella dentro sé stessa.',
    );

    expect((await call('DELETE', '/api/drive/item?path=/Scuola/Reti')).statusCode).toBe(200);
    list = driveListSchema.parse((await call('GET', '/api/drive/list?path=/Scuola')).json());
    expect(list.entries.map((entry) => entry.name)).toEqual(['Sistemi']);

    // QG's own folders and the root are protected; paths cannot escape.
    expect((await call('DELETE', '/api/drive/item?path=/QG')).statusCode).toBe(400);
    expect((await call('DELETE', '/api/drive/item?path=/')).statusCode).toBe(400);
    expect((await call('GET', '/api/drive/list?path=/Scuola/../..')).statusCode).toBe(400);
  });

  it('serves files safely: inline only for harmless types, with ranges', async () => {
    const { call, nc } = await setup();
    nc.addFile('/Foto/gatto.png', 'PNGDATA');
    nc.addFile('/Web/pagina.html', '<script>alert(1)</script>');
    nc.addFile('/Doc/a.pdf', 'PDFDATA');

    let res = await call('GET', '/api/drive/file?path=/Foto/gatto.png&inline=1');
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-disposition']).toBe(
      'inline; filename="gatto.png"; filename*=UTF-8\'\'gatto.png',
    );
    expect(res.headers['content-security-policy']).toContain('sandbox');
    expect(res.body).toBe('PNGDATA');

    res = await call('GET', '/api/drive/file?path=/Web/pagina.html&inline=1');
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-disposition']).toMatch(/^attachment;/);

    res = await call('GET', '/api/drive/file?path=/Doc/a.pdf&inline=1');
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-security-policy']).not.toContain('sandbox');

    res = await call('GET', '/api/drive/file?path=/Foto/gatto.png', undefined, {
      range: 'bytes=0-2',
    });
    expect(res.statusCode).toBe(206);
    expect(res.headers['content-range']).toBe('bytes 0-2/7');
    expect(res.body).toBe('PNG');

    // Files go out as they are: compressing them broke the forwarded Content-Length.
    const big = 'x'.repeat(50_000);
    nc.addFile('/Doc/grande.txt', big);
    res = await call('GET', '/api/drive/file?path=/Doc/grande.txt', undefined, {
      'accept-encoding': 'br, gzip',
    });
    expect(res.headers['content-encoding']).toBeUndefined();
    expect(res.body).toBe(big);

    expect(
      (await call('GET', '/api/drive/preview?path=/Foto/gatto.png')).headers['content-type'],
    ).toBe('image/png');
    expect((await call('GET', '/api/drive/preview?path=/Doc/a.pdf')).statusCode).toBe(404);
  });

  it('asks Nextcloud about a file once while it is read in pieces', async () => {
    const { call, nc, ctx } = await setup();
    nc.addFile('/Doc/a.pdf', 'PDFDATA');
    const piece = (range: string) =>
      call('GET', '/api/drive/file?path=/Doc/a.pdf&inline=1', undefined, { range });
    const asked = () => nc.log.filter((line) => line.startsWith('PROPFIND')).length;
    const before = asked();
    expect((await piece('bytes=0-2')).body).toBe('PDF');
    const second = await piece('bytes=3-6');
    expect(second.body).toBe('DATA');
    expect(second.headers['content-type']).toBe('application/pdf');
    expect(asked() - before).toBe(1);

    // Minutes later it is checked again.
    ctx.clock.advance(3 * 60_000);
    await piece('bytes=0-2');
    expect(asked() - before).toBe(2);

    // Deleted from QG: nothing is left to serve.
    await call('DELETE', '/api/drive/item?path=/Doc/a.pdf');
    expect((await piece('bytes=0-2')).statusCode).toBe(404);
  });

  it('creates and removes public links', async () => {
    const { call, nc } = await setup();
    nc.addFile('/Doc/relazione.pdf', 'x');
    const created = await call('POST', '/api/drive/shares', {
      path: '/Doc/relazione.pdf',
      expiresOn: '2026-12-31',
      password: 'una password lunga',
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      url: 'https://cloud.test/s/token1',
      expiresOn: '2026-12-31',
      hasPassword: true,
    });
    const list = (await call('GET', '/api/drive/shares?path=/Doc/relazione.pdf')).json<{
      shares: { id: string }[];
    }>();
    expect(list.shares).toHaveLength(1);
    await call('DELETE', `/api/drive/shares/${list.shares[0]?.id ?? ''}`);
    expect(nc.shares).toHaveLength(0);
  });

  it('keeps editable quick folders, normalising their paths', async () => {
    const { call } = await setup();
    const defaults = (await call('GET', '/api/drive/quick-folders')).json<{
      folders: { label: string }[];
    }>();
    expect(defaults.folders.map((folder) => folder.label)).toEqual([
      'Scuola',
      'Documenti',
      'Foto',
      'Diario',
    ]);
    const saved = await call('PUT', '/api/drive/quick-folders', {
      folders: [{ label: 'Reti', path: '/Scuola//Reti/' }],
    });
    expect(saved.json()).toEqual({ folders: [{ label: 'Reti', path: '/Scuola/Reti' }] });
    const bad = await call('PUT', '/api/drive/quick-folders', {
      folders: [{ label: 'x', path: '../etc' }],
    });
    expect(bad.statusCode).toBe(400);
    expect((await call('GET', '/api/drive/status')).json()).toMatchObject({
      quota: { used: 0, available: 10737418240 },
    });
  });

  it('reports wrong credentials without logging the user out', async () => {
    const { call } = await setup({ env: { NEXTCLOUD_APP_PASSWORD: 'sbagliata' } });
    const res = await call('GET', '/api/drive/list?path=/');
    expect(res.statusCode).toBe(503);
    expect(apiErrorSchema.parse(res.json()).error.message).toMatch(/credenziali/);
  });
});

describe('chunked uploads', () => {
  it('uploads a big file in chunks into a new folder, keeping names unique', async () => {
    const { nc, upload } = await setup();
    const data = randomBytes(UPLOAD_CHUNK_SIZE + 12_345);
    const done = await upload('/Scuola/Nuova', 'video.mp4', data);
    expect(done).toMatchObject({
      status: 'done',
      destPath: '/Scuola/Nuova/video.mp4',
      chunkCount: 2,
      received: [1, 2],
    });
    const stored = nc.files.get('/Scuola/Nuova/video.mp4');
    expect(stored && Buffer.from(stored.data).equals(data)).toBe(true);
    expect(stored?.mtime).toBe(Date.UTC(2026, 10, 20));
    // The real server's rules held: Destination on every step, chunks named 00001…
    expect(nc.log).toContain(`PUT /remote.php/dav/uploads/qg/${done.id}/00001`);

    const again = await upload('/Scuola/Nuova', 'video.mp4', randomBytes(10), {
      fingerprint: 'other',
    });
    expect(again.destPath).toBe('/Scuola/Nuova/video (1).mp4');

    const empty = await upload('/Scuola', 'vuoto.txt', Buffer.alloc(0));
    expect(empty).toMatchObject({ chunkCount: 0, status: 'done' });
    expect(nc.read('/Scuola/vuoto.txt')).toBe('');
  });

  it('resumes after an interruption and rejects wrong or missing chunks', async () => {
    const { call, nc } = await setup();
    const data = randomBytes(UPLOAD_CHUNK_SIZE * 2 + 5);
    const body = {
      folder: '/Backup',
      fileName: 'archivio.zip',
      size: data.length,
      lastModified: 1,
      fingerprint: 'archivio.zip|x|1',
    };
    const first = uploadSchema.parse((await call('POST', '/api/drive/uploads', body)).json());
    const put = (upload: Upload, n: number, chunk: Buffer) =>
      call('PUT', `/api/drive/uploads/${upload.id}/chunks/${String(n)}`, chunk, {
        'content-type': 'application/octet-stream',
      });
    expect((await put(first, 1, data.subarray(0, UPLOAD_CHUNK_SIZE))).statusCode).toBe(200);
    // Wrong size for chunk 2.
    const wrong = await put(first, 2, data.subarray(0, 100));
    expect(wrong.statusCode).toBe(400);
    expect(apiErrorSchema.parse(wrong.json()).error.message).toBe(
      `Il pezzo 2 deve essere di ${String(UPLOAD_CHUNK_SIZE)} byte.`,
    );
    // Completing too early.
    const early = await call('POST', `/api/drive/uploads/${first.id}/complete`);
    expect(apiErrorSchema.parse(early.json()).error.message).toBe(
      'Mancano ancora 2 pezzi del file.',
    );

    // The page reloads: the same fingerprint finds the same upload, with chunk 1 already there.
    const resumed = uploadSchema.parse((await call('POST', '/api/drive/uploads', body)).json());
    expect(resumed.id).toBe(first.id);
    expect(resumed.received).toEqual([1]);
    await put(resumed, 2, data.subarray(UPLOAD_CHUNK_SIZE, UPLOAD_CHUNK_SIZE * 2));
    await put(resumed, 3, data.subarray(UPLOAD_CHUNK_SIZE * 2));
    expect((await call('POST', `/api/drive/uploads/${first.id}/complete`)).statusCode).toBe(200);
    expect(Buffer.from(nc.files.get('/Backup/archivio.zip')?.data ?? []).equals(data)).toBe(true);

    // Aborting removes the upload folder on Nextcloud.
    const other = uploadSchema.parse(
      (
        await call('POST', '/api/drive/uploads', {
          ...body,
          fingerprint: 'other',
          fileName: 'b.zip',
        })
      ).json(),
    );
    expect(nc.uploads.has(other.id)).toBe(true);
    await call('DELETE', `/api/drive/uploads/${other.id}`);
    expect(nc.uploads.has(other.id)).toBe(false);
  });

  it('expires uploads that Nextcloud would have dropped', async () => {
    const { ctx, call } = await setup();
    const created = uploadSchema.parse(
      (
        await call('POST', '/api/drive/uploads', {
          folder: '/A',
          fileName: 'a.bin',
          size: 10,
          lastModified: 1,
          fingerprint: 'a',
        })
      ).json(),
    );
    ctx.clock.advance(23 * 3600_000 + 1);
    const res = await call('PUT', `/api/drive/uploads/${created.id}/chunks/1`, Buffer.alloc(10), {
      'content-type': 'application/octet-stream',
    });
    expect(apiErrorSchema.parse(res.json()).error.message).toBe(
      'Caricamento scaduto: ricomincialo.',
    );
  });
});

describe('Nextcloud down', () => {
  it('fails fast after a few errors and recovers on its own', async () => {
    const { ctx, call, nc } = await setup();
    nc.offline = true;
    for (let i = 0; i < 3; i += 1) {
      const res = await call('GET', '/api/drive/list?path=/');
      expect(apiErrorSchema.parse(res.json()).error.code).toBe('NEXTCLOUD_OFFLINE');
    }
    const calls = nc.log.length;
    expect((await call('GET', '/api/drive/list?path=/')).statusCode).toBe(503);
    expect(nc.log.length).toBe(calls); // the circuit is open: Nextcloud is not even tried
    expect((await call('GET', '/api/drive/status')).json()).toMatchObject({
      online: false,
      error: 'Nextcloud non raggiungibile.',
    });
    // The diary and the calendar keep working.
    expect((await call('GET', '/api/diary/entries')).statusCode).toBe(200);

    nc.offline = false;
    ctx.clock.advance(OPEN_DURATION_MS + 1);
    await ctx.app.qg.drive.healthCheck();
    expect((await call('GET', '/api/drive/status')).json()).toMatchObject({
      online: true,
      error: null,
    });
    expect((await call('GET', '/api/drive/list?path=/')).statusCode).toBe(200);
  });
});

describe('diary attachments', () => {
  async function diarySetup() {
    const s = await setup();
    const categories = categoryListSchema.parse(
      (await s.call('GET', '/api/diary/categories')).json(),
    ).categories;
    const createEntry = async (isPrivate: boolean) => {
      const res = await s.call('POST', '/api/diary/entries', {
        title: isPrivate ? 'Segreto' : 'Gita',
        body: 'testo',
        occurredAt: '2026-12-01T21:05:00+01:00',
        categoryId: categories[0]?.id,
        tags: [],
        important: false,
        pinned: false,
        review: false,
        private: isPrivate,
      });
      if (res.statusCode !== 201) throw new Error(res.body);
      return entryDetailSchema.parse(res.json());
    };
    return { ...s, createEntry };
  }

  it('stores attachments on Nextcloud and deletes them with the entry', async () => {
    const { call, nc, upload, createEntry } = await diarySetup();
    const entry = await createEntry(false);
    const done = await upload('/', 'foto.png', Buffer.from('IMMAGINE'), { entryUid: entry.id });
    expect(done.destPath).toBe(`/QG/Diario/Allegati/${entry.id}/foto.png`);
    const list = (await call('GET', `/api/diary/entries/${entry.id}/attachments`)).json<{
      attachments: { id: number; fileName: string; mime: string; size: number }[];
    }>();
    expect(list.attachments).toEqual([
      expect.objectContaining({
        fileName: 'foto.png',
        mime: 'image/png',
        size: 8,
        encrypted: false,
      }),
    ]);
    const id = list.attachments[0]?.id ?? 0;
    expect((await call('GET', `/api/diary/attachments/${String(id)}`)).body).toBe('IMMAGINE');

    await call('DELETE', `/api/diary/entries/${entry.id}`);
    await call('DELETE', `/api/diary/trash/${entry.id}`);
    await new Promise((resolve) => setImmediate(resolve));
    expect(nc.files.has(`/QG/Diario/Allegati/${entry.id}`)).toBe(false);
  });

  it('deletes the files of a purged entry later when Nextcloud is down', async () => {
    const { ctx, call, nc, upload, createEntry } = await diarySetup();
    const entry = await createEntry(false);
    await upload('/', 'foto.png', Buffer.from('IMMAGINE'), { entryUid: entry.id });
    await call('DELETE', `/api/diary/entries/${entry.id}`);
    nc.offline = true;
    await call('DELETE', `/api/diary/trash/${entry.id}`);
    await new Promise((resolve) => setImmediate(resolve));
    nc.offline = false;
    const file = `/QG/Diario/Allegati/${entry.id}/foto.png`;
    expect(nc.files.has(file)).toBe(true);
    await ctx.app.qg.attachments.removePendingFolders();
    expect(nc.files.has(file)).toBe(false);
  });

  it('encrypts the attachments of private entries', async () => {
    const { call, nc, upload, createEntry } = await diarySetup();
    await call('POST', '/api/diary/vault/setup', { passphrase: 'una passphrase lunga e segreta' });
    const entry = await createEntry(true);
    const secret = Buffer.from('diario segretissimo '.repeat(5000));
    const done = await upload('/', 'confessione.txt', secret, { entryUid: entry.id });
    expect(done.fileName).toBe('confessione.txt');
    // On Nextcloud: a random name and unreadable content.
    const [stored] = [...nc.files.entries()].filter(([path]) =>
      path.startsWith(`/QG/Diario/Allegati/${entry.id}/`),
    );
    expect(stored?.[0]).toMatch(/\/[0-9a-f-]{36}\.bin$/);
    expect(Buffer.from(stored?.[1].data ?? []).includes(Buffer.from('segretissimo'))).toBe(false);

    const list = (await call('GET', `/api/diary/entries/${entry.id}/attachments`)).json<{
      attachments: { id: number; fileName: string; encrypted: boolean }[];
    }>();
    expect(list.attachments[0]).toMatchObject({ fileName: 'confessione.txt', encrypted: true });
    const id = String(list.attachments[0]?.id ?? 0);
    const download = await call('GET', `/api/diary/attachments/${id}`);
    expect(Buffer.from(download.rawPayload).equals(secret)).toBe(true);

    await call('POST', '/api/diary/vault/lock');
    const locked = await call('GET', `/api/diary/attachments/${id}`);
    expect(locked.statusCode).toBe(423);
    const hidden = (await call('GET', `/api/diary/entries/${entry.id}/attachments`)).json<{
      attachments: { fileName: string }[];
    }>();
    expect(hidden.attachments[0]?.fileName).toBe('Allegato privato');
  });

  it('attaches the file even when Nextcloud disappears right after assembling it', async () => {
    const { call, nc, createEntry } = await diarySetup();
    const entry = await createEntry(false);
    const created = uploadSchema.parse(
      (
        await call('POST', '/api/drive/uploads', {
          folder: '/',
          fileName: 'foto.png',
          size: 8,
          lastModified: 1,
          fingerprint: 'foto',
          entryUid: entry.id,
        })
      ).json(),
    );
    await call('PUT', `/api/drive/uploads/${created.id}/chunks/1`, Buffer.from('IMMAGINE'), {
      'content-type': 'application/octet-stream',
    });
    const answer = nc.fetch;
    nc.fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const response = await answer(input, init);
      if (init?.method === 'MOVE') nc.offline = true;
      return response;
    };
    const complete = () => call('POST', `/api/drive/uploads/${created.id}/complete`);
    expect((await complete()).statusCode).toBe(503);
    nc.offline = false;
    nc.fetch = answer;
    // Twice at once and once more later: always the same result, one attachment.
    const answers = [...(await Promise.all([complete(), complete()])), await complete()];
    expect(answers.map((response) => response.statusCode)).toEqual([200, 200, 200]);
    const list = (await call('GET', `/api/diary/entries/${entry.id}/attachments`)).json<{
      attachments: unknown[];
    }>();
    expect(list.attachments).toHaveLength(1);
  });

  it('survives Nextcloud breaking off while a private attachment is read', async () => {
    const { ctx, call, nc, upload, createEntry } = await diarySetup();
    await call('POST', '/api/diary/vault/setup', { passphrase: 'una passphrase lunga e segreta' });
    const entry = await createEntry(true);
    await upload('/', 'grande.bin', randomBytes(300_000), { entryUid: entry.id });
    const session = ctx.database.sqlite.prepare('SELECT id FROM sessions').get() as { id: string };
    const { id } = ctx.database.sqlite.prepare('SELECT id FROM attachments').get() as {
      id: number;
    };
    const answer = nc.fetch;
    nc.fetch = async (input: string | URL | Request, init?: RequestInit) => {
      const bytes = new Uint8Array(await (await answer(input, init)).arrayBuffer());
      let pulls = 0;
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulls += 1;
            if (pulls === 1) controller.enqueue(bytes.slice(0, 70_000));
            else controller.error(new TypeError('terminated'));
          },
        }),
      );
    };
    // An unhandled stream error would make Vitest (and the real server) fail.
    const file = await ctx.app.qg.attachments.open(id, session.id);
    await expect(file.stream.toArray()).rejects.toThrow('terminated');
  });

  it('leaves nothing readable when an entry becomes private', async () => {
    const { ctx, call, upload, createEntry } = await diarySetup();
    await call('POST', '/api/diary/vault/setup', { passphrase: 'una passphrase lunga e segreta' });
    const entry = await createEntry(false);
    ctx.database.sqlite.prepare('UPDATE categories SET srs_enabled = 1').run();
    const card = await call('POST', '/api/review/cards', {
      entryId: entry.id,
      kind: 'basic',
      front: 'Domanda',
      back: 'Risposta',
    });
    expect(card.statusCode).toBe(201);
    await upload('/', 'foto.png', Buffer.from('IMMAGINE'), { entryUid: entry.id });
    const makePrivate = () =>
      call('PUT', `/api/diary/entries/${entry.id}`, {
        title: 'Gita',
        body: 'testo',
        occurredAt: entry.occurredAt,
        categoryId: entry.categoryId,
        tags: [],
        important: false,
        pinned: false,
        review: false,
        private: true,
        expectedUpdatedAt: entry.updatedAt,
      });
    const refused = await makePrivate();
    expect(refused.statusCode).toBe(400);
    expect(apiErrorSchema.parse(refused.json()).error.message).toContain('allegati non cifrati');
    // Refused as a whole: the card is still there.
    expect(
      (await call('GET', '/api/review/cards')).json<{ cards: unknown[] }>().cards,
    ).toHaveLength(1);

    const { id } = ctx.database.sqlite.prepare('SELECT id FROM attachments').get() as {
      id: number;
    };
    await call('DELETE', `/api/diary/attachments/${String(id)}`);
    expect((await makePrivate()).statusCode).toBe(200);
    expect(
      (await call('GET', '/api/review/cards')).json<{ cards: unknown[] }>().cards,
    ).toHaveLength(0);
  });
});
