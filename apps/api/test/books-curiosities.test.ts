import { afterEach, describe, expect, it } from 'vitest';
import {
  bookBookmarksSchema,
  bookDetailSchema,
  bookListSchema,
  curiositiesSchema,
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
});
