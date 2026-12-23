import { afterEach, describe, expect, it } from 'vitest';
import {
  bookBookmarksSchema,
  bookDetailSchema,
  bookListSchema,
  currentBookSchema,
  curiositiesSchema,
  homeCuriositiesSchema,
  WORD_LANGUAGES,
} from '@qg/shared';
import { FACTS } from '../src/modules/curiosities/facts';
import { WORDS } from '../src/modules/curiosities/words';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

async function setup() {
  const ctx = await createTestApp({ clockStart: Date.UTC(2026, 11, 2, 9) });
  contexts.push(ctx);
  const cookies = await login(ctx.app, { remember: true });
  const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      headers: method === 'GET' ? {} : CSRF,
      ...(payload ? { payload } : {}),
    });
  return { ctx, call };
}

describe('books', () => {
  it('opens a book just listed without asking Nextcloud again', async () => {
    const { ctx, call } = await setup();
    const nc = ctx.http.nextcloud;
    nc.addFile('/Libri/Verne.pdf', '%PDF-1.4');
    const [book] = bookListSchema.parse((await call('GET', '/api/books')).json()).books;
    if (!book) throw new Error('missing book');
    const url = `/api/books/${String(book.id)}`;
    await call('PUT', `${url}/progress`, { page: 7, pages: 9 });
    const asked = nc.log.length;
    expect(bookDetailSchema.parse((await call('GET', url)).json())).toMatchObject({
      path: '/Libri/Verne.pdf',
      page: 7,
    });
    expect(nc.log.length).toBe(asked);
  });

  it('has no books until the folder exists', async () => {
    const { call } = await setup();
    expect(bookListSchema.parse((await call('GET', '/api/books')).json()).books).toEqual([]);
  });

  it('lists the PDFs of «Libri», remembers the page even after a move, and keeps bookmarks', async () => {
    const { ctx, call } = await setup();
    const nc = ctx.http.nextcloud;
    nc.addFile('/Libri/Il_piccolo_principe.pdf', '%PDF-1.4');
    nc.addFile('/Libri/Verne/Ventimila leghe.PDF', '%PDF-1.4');
    nc.addFile('/Libri/copertina.jpg', 'x');
    nc.addFile('/Altro/fuori.pdf', '%PDF-1.4');
    const list = async () => bookListSchema.parse((await call('GET', '/api/books')).json()).books;

    const before = await list();
    expect(before.map((book) => [book.title, book.folder, book.page])).toEqual([
      ['Il piccolo principe', null, null],
      ['Ventimila leghe', 'Verne', null],
    ]);
    const verne = before[1];
    if (!verne) throw new Error('missing book');
    const url = `/api/books/${String(verne.id)}`;

    expect((await call('PUT', `${url}/progress`, { page: 41, pages: 300 })).statusCode).toBe(200);
    expect((await call('PUT', `${url}/progress`, { page: 301, pages: 300 })).statusCode).toBe(400);
    await call('POST', `${url}/bookmarks`, { page: 50, note: null });
    await call('POST', `${url}/bookmarks`, { page: 12, note: 'Il Nautilus' });
    // The same page again: the note is replaced.
    await call('POST', `${url}/bookmarks`, { page: 50, note: 'Da rileggere' });

    // Moved on Nextcloud: same file id.
    await call('POST', '/api/drive/move', { from: verne.path, toFolder: '/Libri' });
    const after = await list();
    expect(after[0]).toMatchObject({ id: verne.id, folder: null, page: 41, pages: 300 });

    const detail = bookDetailSchema.parse((await call('GET', url)).json());
    expect(detail.bookmarks.map((item) => [item.page, item.note])).toEqual([
      [12, 'Il Nautilus'],
      [50, 'Da rileggere'],
    ]);
    const first = detail.bookmarks[0];
    const left = await call('DELETE', `${url}/bookmarks/${String(first?.id)}`);
    expect(bookBookmarksSchema.parse(left.json()).bookmarks).toHaveLength(1);
    expect((await call('GET', '/api/books/999999')).statusCode).toBe(404);
  });
});

describe('book from a link', () => {
  const add = (call: Awaited<ReturnType<typeof setup>>['call'], url: string) =>
    call('POST', '/api/books/link', { url });

  it('downloads the PDF into «Libri», with the name given by the site', async () => {
    const { ctx, call } = await setup();
    const pdf = { 'Content-Type': 'application/pdf' };
    ctx.http.page('https://libri.example.org/get?id=7', '%PDF-1.4 uno', {
      ...pdf,
      'Content-Disposition': "attachment; filename*=UTF-8''I%20Malavoglia%3A%20romanzo.pdf",
    });
    ctx.http.page('https://libri.example.org/Pinocchio_1883.pdf', '%PDF-1.4 due', pdf);
    const first = await add(call, 'https://libri.example.org/get?id=7');
    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual({ title: 'I Malavoglia romanzo' });
    await add(call, 'https://libri.example.org/Pinocchio_1883.pdf');
    // The same name twice: the first file is not touched.
    const again = await add(call, 'https://libri.example.org/Pinocchio_1883.pdf');
    expect(again.json()).toEqual({ title: 'Pinocchio 1883 (1)' });

    const { books } = bookListSchema.parse((await call('GET', '/api/books')).json());
    expect(books.map((book) => [book.title, book.size])).toEqual([
      ['I Malavoglia romanzo', 12],
      ['Pinocchio 1883', 12],
      ['Pinocchio 1883 (1)', 12],
    ]);
  });

  it('refuses web pages, missing files and addresses of the home network', async () => {
    const { ctx, call } = await setup();
    ctx.http.page('https://sito.example.org/libro', '<!doctype html><title>Libro</title>', {
      'Content-Type': 'text/html',
    });
    ctx.http.page('https://sito.example.org/via.pdf', 'no', {}, 404);
    ctx.http.page(
      'https://sito.example.org/lan',
      '',
      { Location: 'http://192.168.1.9/a.pdf' },
      302,
    );
    ctx.http.page('http://192.168.1.9/a.pdf', '%PDF-1.4', {});
    const message = async (url: string) => {
      const response = await add(call, url);
      expect(response.statusCode, url).toBe(400);
      return response.json<{ error: { message: string } }>().error.message;
    };
    expect(await message('https://sito.example.org/libro')).toMatch(/non porta a un PDF/);
    expect(await message('https://sito.example.org/via.pdf')).toMatch(/nessun file/);
    expect(await message('https://sito.example.org/lan')).toMatch(/siti pubblici/);
    expect(await message('http://192.168.1.9/a.pdf')).toMatch(/siti pubblici/);
    expect((await add(call, 'ciao')).statusCode).toBe(400);
    const { books } = bookListSchema.parse((await call('GET', '/api/books')).json());
    expect(books).toEqual([]);
  });
});

describe('book to go on with', () => {
  it('is the last one read and not finished, if it is still in the cloud', async () => {
    const { ctx, call } = await setup();
    const nc = ctx.http.nextcloud;
    nc.addFile('/Libri/A.pdf', '%PDF-1.4');
    nc.addFile('/Libri/B.pdf', '%PDF-1.4');
    const current = async () =>
      currentBookSchema.parse((await call('GET', '/api/books/current')).json()).book;
    const [a, b] = bookListSchema.parse((await call('GET', '/api/books')).json()).books;
    if (!a || !b) throw new Error('missing books');
    const read = (id: number, page: number) => {
      ctx.clock.advance(60_000);
      return call('PUT', `/api/books/${String(id)}/progress`, { page, pages: 10 });
    };
    expect(await current()).toBeNull();
    await read(a.id, 3);
    await read(b.id, 5);
    expect(await current()).toMatchObject({ title: 'B', page: 5, pages: 10 });
    await read(b.id, 10);
    expect(await current()).toMatchObject({ title: 'A', page: 3 });
    // Taken off the Home: the page reached stays, and opening the book again brings it back.
    ctx.clock.advance(60_000);
    expect((await call('DELETE', '/api/books/current')).statusCode).toBe(200);
    expect(await current()).toBeNull();
    const kept = bookDetailSchema.parse((await call('GET', `/api/books/${String(a.id)}`)).json());
    expect(kept.page).toBe(3);
    await read(a.id, 3);
    expect(await current()).toMatchObject({ title: 'A', page: 3 });
    await read(a.id, 10);
    expect(await current()).toBeNull();
  });
});

describe('curiosities', () => {
  it('has complete texts, without duplicates', () => {
    for (const language of WORD_LANGUAGES) {
      const words = WORDS[language];
      expect(words.length).toBeGreaterThanOrEqual(60);
      expect(new Set(words.map((item) => item.word)).size).toBe(words.length);
      for (const item of words) {
        expect(item.meaning, item.word).not.toBe('');
        expect(item.example, item.word).not.toBe('');
        if (language === 'it') expect(item.translation, item.word).toBeNull();
        else expect(item.translation, item.word).toBeTruthy();
        expect(Boolean(item.reading), item.word).toBe(language === 'pa');
      }
    }
    // Punjabi really is in Gurmukhi script.
    expect(WORDS.pa.every((item) => /^[\u0A00-\u0A7F ]+$/.test(item.word))).toBe(true);
    expect(FACTS).toHaveLength(70);
    expect(FACTS.every((fact) => fact.title !== '' && fact.text !== '')).toBe(true);
  });

  it('gives a word per chosen language and a fact, the same all day and new tomorrow', async () => {
    const { ctx, call } = await setup();
    const day = async (query = '') =>
      curiositiesSchema.parse((await call('GET', `/api/curiosities${query}`)).json());
    const today = await day();
    expect(today.date).toBe('2026-12-02');
    expect(today.words.map((item) => item.language)).toEqual(['en', 'es', 'it', 'pa']);

    await call('PUT', '/api/curiosities/settings', {
      languages: ['pa', 'en'],
      topics: ['matematica'],
    });
    ctx.clock.advance(86_400_000);
    const tomorrow = await day();
    expect(tomorrow.words.map((item) => item.language)).toEqual(['en', 'pa']);
    expect(tomorrow.words[0]?.word).not.toBe(today.words[0]?.word);
    expect(tomorrow.fact?.topic).toBe('matematica');
    // Yesterday can be read again; the future cannot.
    expect((await day('?data=2026-12-02')).words[0]).toEqual(today.words[0]);
    expect((await call('GET', '/api/curiosities?data=2026-12-04')).statusCode).toBe(400);

    await call('PUT', '/api/curiosities/settings', { languages: [], topics: [] });
    expect(await day()).toMatchObject({ words: [], fact: null });
  });

  it('shows on the Home only what was chosen for it, whatever the page shows', async () => {
    const { call } = await setup();
    const home = async () =>
      homeCuriositiesSchema.parse((await call('GET', '/api/curiosities/home')).json());
    const first = await home();
    expect(first.fact).not.toBeNull();
    expect(first.words.map((item) => item.language)).toEqual(['en', 'es', 'it', 'pa']);

    await call('PUT', '/api/curiosities/home', { fact: false, languages: ['pa', 'en', 'en'] });
    await call('PUT', '/api/curiosities/settings', { languages: ['it'], topics: ['spazio'] });
    const chosen = await home();
    expect(chosen.fact).toBeNull();
    expect(chosen.words.map((item) => item.language)).toEqual(['en', 'pa']);
    const page = curiositiesSchema.parse((await call('GET', '/api/curiosities')).json());
    expect(page.words.map((item) => item.language)).toEqual(['it']);

    await call('PUT', '/api/curiosities/home', { fact: true, languages: [] });
    expect(await home()).toMatchObject({ words: [], fact: { topic: 'spazio' } });
  });
});
