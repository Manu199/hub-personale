import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  categoryListSchema,
  categorySchema,
  entryDetailSchema,
  entryPageSchema,
  heatmapSchema,
  importReportSchema,
  savedFilterListSchema,
  tagListSchema,
  vaultRecoveryKeySchema,
  vaultStatusSchema,
  type EntryDetail,
  type EntryInput,
} from '@qg/shared';
import { VAULT_UNLOCK_TTL_MS } from '../src/modules/diary/vault';
import { TRASH_RETENTION_MS } from '../src/modules/diary/entries';
import { CSRF, createTestApp, login, type TestContext } from './helpers';

const contexts: TestContext[] = [];
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.close();
});

const PASSPHRASE = 'una passphrase lunga e segreta';

async function setup() {
  const ctx = await createTestApp();
  contexts.push(ctx);
  const cookies = await login(ctx.app);
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    ctx.app.inject({
      method,
      url,
      cookies,
      ...(method === 'GET' ? {} : { headers: CSRF }),
      ...(payload === undefined ? {} : { payload: payload as object }),
    });
  const categories = categoryListSchema.parse(
    (await call('GET', '/api/diary/categories')).json(),
  ).categories;
  const categoryId = (name: string) => {
    const found = categories.find((c) => c.name === name);
    if (!found) throw new Error(`no category ${name}`);
    return found.id;
  };
  const create = async (input: Partial<EntryInput> = {}) => {
    const res = await call('POST', '/api/diary/entries', {
      title: null,
      body: '',
      occurredAt: '2026-12-01T21:05:00+01:00',
      categoryId: categoryId('Appunti'),
      tags: [],
      important: false,
      pinned: false,
      review: false,
      private: false,
      ...input,
    });
    if (res.statusCode !== 201) throw new Error(`create failed: ${res.body}`);
    return entryDetailSchema.parse(res.json());
  };
  const list = async (query = '') =>
    entryPageSchema.parse((await call('GET', `/api/diary/entries${query}`)).json());
  const get = async (uid: string) =>
    entryDetailSchema.parse((await call('GET', `/api/diary/entries/${uid}`)).json());
  return { ctx, cookies, call, categoryId, create, list, get };
}

function updateBody(entry: EntryDetail, changes: Partial<EntryInput> = {}) {
  return {
    title: entry.title,
    body: entry.body ?? '',
    occurredAt: entry.occurredAt,
    categoryId: entry.categoryId,
    tags: entry.manualTags,
    important: entry.important,
    pinned: entry.pinned,
    review: entry.review,
    private: entry.private,
    expectedUpdatedAt: entry.updatedAt,
    ...changes,
  };
}

describe('categories', () => {
  it('starts with the seven default categories and their templates', async () => {
    const { call } = await setup();
    const { categories } = categoryListSchema.parse(
      (await call('GET', '/api/diary/categories')).json(),
    );
    expect(categories.map((c) => c.name)).toEqual([
      'Cose imparate',
      'Appunti',
      'Nozioni',
      'Racconti',
      'Idee',
      'Citazioni',
      'Note generali',
    ]);
    const til = categories[0];
    expect(til?.template).toContain('## Cosa ho imparato');
    expect(til?.template).toContain('## Fonte');
    expect(categories.filter((c) => c.srsEnabled).map((c) => c.name)).toEqual([
      'Cose imparate',
      'Nozioni',
    ]);
  });

  it('creates, renames, reorders, and refuses duplicate names', async () => {
    const { call } = await setup();
    const input = {
      name: 'Homelab',
      color: '#0ea5e9',
      icon: 'server',
      template: '',
      srsEnabled: false,
    };
    const created = categorySchema.parse(
      (await call('POST', '/api/diary/categories', input)).json(),
    );
    expect(created.sortOrder).toBe(7);
    expect(
      (await call('POST', '/api/diary/categories', { ...input, name: 'homelab' })).statusCode,
    ).toBe(409);

    const renamed = await call('PUT', `/api/diary/categories/${String(created.id)}`, {
      ...input,
      name: 'Server di casa',
    });
    expect(categorySchema.parse(renamed.json()).name).toBe('Server di casa');

    const all = categoryListSchema.parse(
      (await call('GET', '/api/diary/categories')).json(),
    ).categories;
    const reversed = all.map((c) => c.id).reverse();
    const reordered = await call('PUT', '/api/diary/categories-order', { ids: reversed });
    expect(categoryListSchema.parse(reordered.json()).categories[0]?.name).toBe('Server di casa');
    expect(
      (await call('PUT', '/api/diary/categories-order', { ids: reversed.slice(1) })).statusCode,
    ).toBe(400);
  });

  it('never deletes entries with their category: they must be moved first', async () => {
    const { call, create, categoryId, get } = await setup();
    const entry = await create({ categoryId: categoryId('Racconti'), body: 'storia' });
    const refused = await call('DELETE', `/api/diary/categories/${String(categoryId('Racconti'))}`);
    expect(refused.statusCode).toBe(409);
    expect(apiErrorSchema.parse(refused.json()).error.message).toContain('contiene 1 voci');

    const moved = await call(
      'DELETE',
      `/api/diary/categories/${String(categoryId('Racconti'))}?moveTo=${String(categoryId('Appunti'))}`,
    );
    expect(moved.statusCode).toBe(200);
    expect((await get(entry.id)).categoryId).toBe(categoryId('Appunti'));
  });
});

describe('entries', () => {
  it('creates an entry with category, inline and manual tags and a flag', async () => {
    const { create, categoryId } = await setup();
    const entry = await create({
      title: 'Subnetting IPv4',
      body: 'Oggi ho capito il #Scuola/Reti e la maschera /24.',
      categoryId: categoryId('Cose imparate'),
      tags: ['Homelab'],
      important: true,
    });
    expect(entry).toMatchObject({
      title: 'Subnetting IPv4',
      categoryId: categoryId('Cose imparate'),
      tags: ['homelab', 'scuola/reti'],
      manualTags: ['homelab'],
      important: true,
      pinned: false,
      private: false,
      locked: false,
      localDate: '2026-12-01',
      occurredAt: '2026-12-01T20:05:00.000Z',
    });
    expect(entry.excerpt).toBe('Oggi ho capito il #Scuola/Reti e la maschera /24.');
  });

  it('validates input in Italian', async () => {
    const { call, categoryId } = await setup();
    const res = await call('POST', '/api/diary/entries', {
      title: 'x',
      body: 'y',
      occurredAt: 'ieri',
      categoryId: categoryId('Appunti'),
      tags: ['non valido!'],
      important: false,
      pinned: false,
      review: false,
      private: false,
    });
    expect(res.statusCode).toBe(400);
    const issues = apiErrorSchema.parse(res.json()).error.issues ?? [];
    expect(issues.map((i) => i.path).sort()).toEqual(['occurredAt', 'tags']);
    expect(issues.find((i) => i.path === 'tags')?.message).toBe('Tag non valido: non valido!');

    const missing = await call('POST', '/api/diary/entries', {
      title: null,
      body: '',
      occurredAt: '2026-12-01T10:00:00Z',
      categoryId: 9999,
      tags: [],
      important: false,
      pinned: false,
      review: false,
      private: false,
    });
    expect(missing.statusCode).toBe(404);
  });

  it('refuses a save based on an outdated version (edited elsewhere meanwhile)', async () => {
    const { call, create, ctx } = await setup();
    const entry = await create({ title: 'Bozza', body: 'v1' });
    ctx.clock.advance(1000);
    const first = await call(
      'PUT',
      `/api/diary/entries/${entry.id}`,
      updateBody(entry, { body: 'v2' }),
    );
    expect(first.statusCode).toBe(200);
    const stale = await call(
      'PUT',
      `/api/diary/entries/${entry.id}`,
      updateBody(entry, { body: 'v3' }),
    );
    expect(stale.statusCode).toBe(409);
    expect(apiErrorSchema.parse(stale.json()).error.message).toContain('modificata nel frattempo');
  });

  it('keeps the search index and the tags in sync with edits', async () => {
    const { call, create, list } = await setup();
    const entry = await create({ title: 'Nota', body: 'parlo di #vlan e trunking' });
    await call(
      'PUT',
      `/api/diary/entries/${entry.id}`,
      updateBody(entry, { body: 'ora parlo di #dns' }),
    );
    expect((await list('?q=trunking')).entries).toHaveLength(0);
    expect((await list('?q=dns')).entries).toHaveLength(1);
    const { tags } = tagListSchema.parse((await call('GET', '/api/diary/tags')).json());
    expect(tags).toEqual([{ path: 'dns', count: 1 }]);
  });
});

describe('search and filters', () => {
  async function seeded() {
    const s = await setup();
    const til = s.categoryId('Cose imparate');
    const a = await s.create({
      title: 'Subnetting',
      body: 'Perché la maschera di rete conta. #scuola/reti',
      categoryId: til,
      tags: ['esame'],
      important: true,
      occurredAt: '2026-11-10T09:00:00+01:00',
    });
    const b = await s.create({
      title: 'VLAN sul Proxmox',
      body: 'Configurato il trunk. #homelab/proxmox #scuola',
      occurredAt: '2026-11-20T09:00:00+01:00',
    });
    const c = await s.create({
      title: 'Idea',
      body: 'Una rete mesh in casa',
      categoryId: s.categoryId('Idee'),
      occurredAt: '2026-12-01T09:00:00+01:00',
    });
    return { ...s, a, b, c, til };
  }

  it('finds an entry by text + tag filter (acceptance criterion)', async () => {
    const { list, a } = await seeded();
    const page = await list('?q=maschera&tag=scuola/reti');
    expect(page.entries.map((e) => e.id)).toEqual([a.id]);
    expect(page.entries[0]?.snippet).toContain('\u0001maschera\u0002');
  });

  it('matches prefixes and ignores accents', async () => {
    const { list, a, c } = await seeded();
    expect((await list('?q=perche')).entries.map((e) => e.id)).toEqual([a.id]);
    expect((await list('?q=subnet')).entries.map((e) => e.id)).toEqual([a.id]);
    expect((await list('?q=rete')).entries.map((e) => e.id).sort()).toEqual([a.id, c.id].sort());
  });

  it('ranks title matches first', async () => {
    const { list, b, create } = await seeded();
    await create({ title: 'Altro', body: 'menziono proxmox di sfuggita' });
    expect((await list('?q=proxmox')).entries[0]?.id).toBe(b.id);
  });

  it('treats search operators as plain words', async () => {
    const { list, call } = await seeded();
    for (const q of ['NOT', 'title:x', '"', '(', 'a OR', '*']) {
      const res = await call('GET', `/api/diary/entries?q=${encodeURIComponent(q)}`);
      expect(res.statusCode, q).toBe(200);
    }
    expect((await list(`?q=${encodeURIComponent('"maschera di rete"')}`)).entries).toHaveLength(1);
  });

  it('combines category, tag hierarchy, flag and date filters', async () => {
    const { list, a, b, til } = await seeded();
    expect((await list(`?categoryId=${String(til)}`)).entries.map((e) => e.id)).toEqual([a.id]);
    // #scuola includes #scuola/reti
    expect((await list('?tag=scuola')).entries.map((e) => e.id)).toEqual([b.id, a.id]);
    expect((await list('?flag=important')).entries.map((e) => e.id)).toEqual([a.id]);
    expect((await list('?from=2026-11-15&to=2026-11-30')).entries.map((e) => e.id)).toEqual([b.id]);
    expect((await list('?tag=esame&flag=important&q=subnetting')).entries).toHaveLength(1);
    expect((await list('?tag=esame&flag=pinned')).entries).toHaveLength(0);
  });

  it('lists tags with counts and builds the heatmap', async () => {
    const { call } = await seeded();
    const { tags } = tagListSchema.parse((await call('GET', '/api/diary/tags')).json());
    expect(tags).toEqual([
      { path: 'esame', count: 1 },
      { path: 'homelab/proxmox', count: 1 },
      { path: 'scuola', count: 1 },
      { path: 'scuola/reti', count: 1 },
    ]);
    const heatmap = heatmapSchema.parse(
      (await call('GET', '/api/diary/heatmap?from=2026-11-01&to=2026-11-30')).json(),
    );
    expect(heatmap.days).toEqual([
      { date: '2026-11-10', count: 1 },
      { date: '2026-11-20', count: 1 },
    ]);
  });

  it('saves and deletes filters', async () => {
    const { call } = await seeded();
    const created = await call('POST', '/api/diary/filters', {
      name: 'Ripasso reti',
      filter: { tag: 'scuola/reti', flag: 'important' },
    });
    expect(created.statusCode).toBe(201);
    const { filters } = savedFilterListSchema.parse(
      (await call('GET', '/api/diary/filters')).json(),
    );
    expect(filters).toMatchObject([
      { name: 'Ripasso reti', filter: { tag: 'scuola/reti', flag: 'important' } },
    ]);
    expect((await call('DELETE', `/api/diary/filters/${String(filters[0]?.id)}`)).statusCode).toBe(
      200,
    );
  });
});

describe('timeline', () => {
  it('pages through entries newest first without gaps or duplicates', async () => {
    const { create, list } = await setup();
    const ids: string[] = [];
    for (let i = 0; i < 35; i += 1) {
      const day = String(1 + (i % 28)).padStart(2, '0');
      const entry = await create({
        body: `voce ${String(i)}`,
        occurredAt: `2026-10-${day}T12:00:00+02:00`,
      });
      ids.push(entry.id);
    }
    const first = await list('?limit=30');
    expect(first.entries).toHaveLength(30);
    expect(first.nextCursor).not.toBeNull();
    const second = await list(`?limit=30&cursor=${encodeURIComponent(first.nextCursor ?? '')}`);
    expect(second.entries).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    const seen = [...first.entries, ...second.entries];
    expect(new Set(seen.map((e) => e.id)).size).toBe(35);
    const times = seen.map((e) => e.occurredAt);
    expect([...times].sort().reverse()).toEqual(times);
  });
});

describe('links and backlinks', () => {
  it('resolves [[links]] by title and shows backlinks', async () => {
    const { create, get, call } = await setup();
    const target = await create({ title: 'Subnetting IPv4', body: 'maschere' });
    const source = await create({
      title: 'Esame',
      body: 'Ripassa [[subnetting ipv4|il subnetting]] e [[Inesistente]]',
    });

    const detail = await get(source.id);
    expect(detail.links).toEqual([
      {
        title: 'subnetting ipv4',
        targets: [{ id: target.id, title: 'Subnetting IPv4', occurredAt: target.occurredAt }],
      },
      { title: 'Inesistente', targets: [] },
    ]);
    expect((await get(target.id)).backlinks.map((b) => b.id)).toEqual([source.id]);

    // Renaming the target breaks the link (the text still says the old title).
    await call(
      'PUT',
      `/api/diary/entries/${target.id}`,
      updateBody(target, { title: 'Altro titolo' }),
    );
    expect((await get(target.id)).backlinks).toEqual([]);
  });
});

describe('trash', () => {
  it('moves to the trash, restores, and deletes for good only from there', async () => {
    const { create, list, call } = await setup();
    const entry = await create({ body: 'da cestinare #temp' });
    expect((await call('DELETE', `/api/diary/trash/${entry.id}`)).statusCode).toBe(409);

    await call('DELETE', `/api/diary/entries/${entry.id}`);
    expect((await list()).entries).toHaveLength(0);
    expect((await list('?trash=true')).entries.map((e) => e.id)).toEqual([entry.id]);

    await call('POST', `/api/diary/entries/${entry.id}/restore`);
    expect((await list()).entries).toHaveLength(1);

    await call('DELETE', `/api/diary/entries/${entry.id}`);
    expect((await call('DELETE', `/api/diary/trash/${entry.id}`)).statusCode).toBe(200);
    expect((await call('GET', `/api/diary/entries/${entry.id}`)).statusCode).toBe(404);
    expect(tagListSchema.parse((await call('GET', '/api/diary/tags')).json()).tags).toEqual([]);
  });

  it('empties itself after 30 days (cleanup at startup and every hour)', async () => {
    const { create, call, ctx } = await setup();
    const kept = await create({ body: 'cestinata da poco' });
    const old = await create({ body: 'vecchia' });
    await call('DELETE', `/api/diary/entries/${old.id}`);
    ctx.clock.advance(TRASH_RETENTION_MS - 60_000);
    await call('DELETE', `/api/diary/entries/${kept.id}`);
    await ctx.app.close();

    // Restart 2 minutes after the old entry's 30 days: the startup cleanup purges it.
    const restarted = await createTestApp({
      database: ctx.database,
      clockStart: ctx.clock.current + 2 * 60_000,
    });
    contexts.push(restarted);
    const cookies = await login(restarted.app);
    const get = (uid: string) =>
      restarted.app.inject({ method: 'GET', url: `/api/diary/entries/${uid}`, cookies });
    expect((await get(old.id)).statusCode).toBe(404);
    expect((await get(kept.id)).statusCode).toBe(200);
  });
});

describe('private entries (vault)', () => {
  async function withVault() {
    const s = await setup();
    const res = await s.call('POST', '/api/diary/vault/setup', { passphrase: PASSPHRASE });
    const { recoveryKey } = vaultRecoveryKeySchema.parse(res.json());
    return { ...s, recoveryKey };
  }

  it('requires setup before the first private entry', async () => {
    const { call, categoryId } = await setup();
    const res = await call('POST', '/api/diary/entries', {
      title: 'Segreto',
      body: 'x',
      occurredAt: '2026-12-01T10:00:00Z',
      categoryId: categoryId('Racconti'),
      tags: [],
      important: false,
      pinned: false,
      review: false,
      private: true,
    });
    expect(res.statusCode).toBe(409);
    expect(apiErrorSchema.parse(res.json()).error.message).toContain(
      'Configura prima la passphrase',
    );
  });

  it('stores title and body encrypted, never indexed, and hides them when locked', async () => {
    const { create, call, ctx, list, get, recoveryKey } = await withVault();
    expect(recoveryKey).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
    const entry = await create({
      title: 'Diario segreto',
      body: 'Penso a #qualcosa di [[Riservato]] e al tesoro',
      private: true,
      tags: ['personale'],
    });
    expect(entry).toMatchObject({ title: 'Diario segreto', locked: false, tags: ['personale'] });

    const raw = ctx.database.sqlite
      .prepare('SELECT title, body, enc_payload FROM entries WHERE uid = ?')
      .get(entry.id) as { title: null; body: null; enc_payload: string };
    expect(raw.title).toBeNull();
    expect(raw.body).toBeNull();
    expect(raw.enc_payload).not.toContain('tesoro');
    const dump = JSON.stringify(ctx.database.sqlite.prepare('SELECT * FROM tags').all());
    expect(dump).not.toContain('qualcosa');

    // Unlocked: in-memory search finds it.
    expect((await list('?q=tesoro')).entries.map((e) => e.id)).toEqual([entry.id]);

    await call('POST', '/api/diary/vault/lock');
    const locked = await get(entry.id);
    expect(locked).toMatchObject({
      title: null,
      body: null,
      excerpt: null,
      locked: true,
      private: true,
    });
    expect((await list('?q=tesoro')).entries).toHaveLength(0);
    const edit = await call('PUT', `/api/diary/entries/${entry.id}`, updateBody(entry));
    expect(edit.statusCode).toBe(423);
    expect(apiErrorSchema.parse(edit.json()).error.code).toBe('VAULT_LOCKED');
  });

  it('unlocks with the passphrase or the recovery key, and locks itself after 10 idle minutes', async () => {
    const { call, ctx, recoveryKey } = await withVault();
    await call('POST', '/api/diary/vault/lock');
    const wrong = await call('POST', '/api/diary/vault/unlock', {
      passphrase: 'sbagliata ma lunga',
    });
    expect(wrong.statusCode).toBe(401);
    const ok = await call('POST', '/api/diary/vault/unlock', { passphrase: PASSPHRASE });
    expect(vaultStatusSchema.parse(ok.json())).toMatchObject({ configured: true, unlocked: true });

    ctx.clock.advance(VAULT_UNLOCK_TTL_MS + 1000);
    expect(vaultStatusSchema.parse((await call('GET', '/api/diary/vault')).json()).unlocked).toBe(
      false,
    );

    const byRecovery = await call('POST', '/api/diary/vault/unlock', {
      recoveryKey: recoveryKey.toLowerCase().replaceAll('-', ' '),
    });
    expect(vaultStatusSchema.parse(byRecovery.json()).unlocked).toBe(true);
  });

  it('blocks unlocking after 5 wrong passphrases', async () => {
    const { call } = await withVault();
    await call('POST', '/api/diary/vault/lock');
    for (let i = 0; i < 5; i += 1) {
      await call('POST', '/api/diary/vault/unlock', { passphrase: `sbagliata ${String(i)} lunga` });
    }
    const blocked = await call('POST', '/api/diary/vault/unlock', { passphrase: PASSPHRASE });
    expect(blocked.statusCode).toBe(429);
  });

  it('gives no more tries to passphrases sent all at once', async () => {
    const { call } = await withVault();
    await call('POST', '/api/diary/vault/lock');
    const guesses = await Promise.all(
      Array.from({ length: 8 }, () =>
        call('POST', '/api/diary/vault/unlock', { passphrase: 'sbagliata ma lunga' }),
      ),
    );
    expect(guesses.filter((response) => response.statusCode === 401)).toHaveLength(5);
  });

  it('changes the passphrase without re-encrypting entries', async () => {
    const { call, create, get } = await withVault();
    const entry = await create({ title: 'Privata', body: 'contenuto', private: true });
    expect(
      (
        await call('POST', '/api/diary/vault/passphrase', {
          newPassphrase: 'nuova passphrase lunga',
        })
      ).statusCode,
    ).toBe(200);
    await call('POST', '/api/diary/vault/lock');
    expect(
      (await call('POST', '/api/diary/vault/unlock', { passphrase: PASSPHRASE })).statusCode,
    ).toBe(401);
    expect(
      (await call('POST', '/api/diary/vault/unlock', { passphrase: 'nuova passphrase lunga' }))
        .statusCode,
    ).toBe(200);
    expect((await get(entry.id)).body).toBe('contenuto');
  });
});

describe('export and import', () => {
  function zipFiles(zip: Buffer): Record<string, string> {
    return Object.fromEntries(
      Object.entries(unzipSync(new Uint8Array(zip))).map(([name, data]) => [name, strFromU8(data)]),
    );
  }

  async function populate(s: Awaited<ReturnType<typeof setup>>) {
    await s.call('POST', '/api/diary/categories', {
      name: 'Homelab',
      color: '#0ea5e9',
      icon: 'server',
      template: '## Servizio\n',
      srsEnabled: false,
    });
    const homelab = categoryListSchema
      .parse((await s.call('GET', '/api/diary/categories')).json())
      .categories.find((c) => c.name === 'Homelab');
    await s.create({
      title: 'Subnetting: maschere "e" #numeri',
      body: '\nRiga 1 con #scuola/reti\r\nRiga 2 — perché 🙂\n\n```\n#non-tag\n```\n',
      categoryId: s.categoryId('Cose imparate'),
      tags: ['esame', 'reti/ipv4'],
      important: true,
      review: true,
      occurredAt: '2026-03-29T01:30:00Z',
    });
    await s.create({ title: null, body: 'Senza titolo, vedi [[Stesso titolo]]', pinned: true });
    await s.create({
      title: 'Stesso titolo',
      body: 'a',
      categoryId: homelab?.id ?? 0,
      occurredAt: '2026-07-01T10:00:00+02:00',
    });
    await s.create({
      title: 'Stesso titolo',
      body: 'b',
      categoryId: homelab?.id ?? 0,
      occurredAt: '2026-07-01T10:00:00+02:00',
    });
    await s.call('POST', '/api/diary/filters', {
      name: 'Homelab',
      filter: { categoryId: homelab?.id, q: 'titolo' },
    });
  }

  async function exportZip(s: Awaited<ReturnType<typeof setup>>, mode = 'encrypted') {
    const res = await s.call('GET', `/api/diary/export?privateEntries=${mode}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="qg-diario-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    return res.rawPayload;
  }

  async function importZip(s: Awaited<ReturnType<typeof setup>>, zip: Buffer) {
    const res = await s.ctx.app.inject({
      method: 'POST',
      url: '/api/diary/import',
      cookies: s.cookies,
      headers: { ...CSRF, 'content-type': 'application/zip' },
      payload: zip,
    });
    expect(res.statusCode, res.body).toBe(200);
    return importReportSchema.parse(res.json());
  }

  it('writes Obsidian-friendly files with YAML frontmatter', async () => {
    const s = await setup();
    await populate(s);
    const files = zipFiles(await exportZip(s));
    const names = Object.keys(files).sort();
    expect(names).toContain('_qg/categories.json');
    expect(names).toContain('Diario/Homelab/2026/2026-07-01 1000 Stesso titolo.md');
    expect(names).toContain('Diario/Homelab/2026/2026-07-01 1000 Stesso titolo (2).md');
    const til = Object.entries(files).find(([name]) => name.startsWith('Diario/Cose imparate/'));
    expect(til?.[1]).toMatch(/^---\nid: [0-9a-f-]{36}\ntitle: /);
    expect(til?.[1]).toContain('date: 2026-03-29T03:30:00+02:00');
    expect(til?.[1]).toContain('important: true');
    expect(til?.[1]).not.toContain('pinned:');
  });

  it('re-imports into an empty instance without losing anything (acceptance criterion)', async () => {
    const source = await setup();
    await populate(source);
    const vaultSetup = await source.call('POST', '/api/diary/vault/setup', {
      passphrase: PASSPHRASE,
    });
    expect(vaultSetup.statusCode).toBe(200);
    await source.create({
      title: 'Privata',
      body: 'segreto #nascosto',
      private: true,
      tags: ['personale'],
    });
    const firstExport = await exportZip(source);

    const target = await setup();
    const report = await importZip(target, firstExport);
    expect(report).toMatchObject({
      created: 5,
      updated: 0,
      unchanged: 0,
      categoriesCreated: 1,
      errors: [],
    });

    // Same content, byte for byte, when exported again (manifest timestamp aside).
    await target.call('POST', '/api/diary/vault/unlock', { passphrase: PASSPHRASE });
    const a = zipFiles(firstExport);
    const b = zipFiles(await exportZip(target));
    delete a['_qg/manifest.json'];
    delete b['_qg/manifest.json'];
    expect(b).toEqual(a);

    // And the private entry is readable with the original passphrase.
    const privateEntry = (await target.list('?flag=private')).entries[0];
    expect((await target.get(privateEntry?.id ?? '')).body).toBe('segreto #nascosto');
    // Links, tags, saved filters and category templates came back too.
    const linked = (await target.list('?flag=pinned')).entries[0];
    // [[Stesso titolo]] is ambiguous: both entries with that title are offered.
    expect((await target.get(linked?.id ?? '')).links[0]?.targets).toHaveLength(2);
    expect(
      tagListSchema
        .parse((await target.call('GET', '/api/diary/tags')).json())
        .tags.map((t) => t.path),
    ).toEqual(['esame', 'personale', 'reti/ipv4', 'scuola/reti']);
    const filters = savedFilterListSchema.parse(
      (await target.call('GET', '/api/diary/filters')).json(),
    ).filters;
    expect(filters[0]?.name).toBe('Homelab');
  });

  it('is idempotent: importing the same archive twice changes nothing', async () => {
    const s = await setup();
    await populate(s);
    const zip = await exportZip(s);
    expect(await importZip(s, zip)).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 4,
      errors: [],
    });
  });

  it('restores trashed or edited entries from the archive', async () => {
    const s = await setup();
    await populate(s);
    const zip = await exportZip(s);
    const entry = (await s.list('?flag=pinned')).entries[0];
    await s.call('DELETE', `/api/diary/entries/${entry?.id ?? ''}`);
    expect(await importZip(s, zip)).toMatchObject({ updated: 1, unchanged: 3 });
    expect((await s.list('?flag=pinned')).entries).toHaveLength(1);
  });

  it('imports plain Obsidian notes', async () => {
    const s = await setup();
    const zip = zipSync({
      'Vault/Idee/2026-11-30 1830 Server di backup.md': strToU8('Usare #restic con [[Nextcloud]]'),
      'Note sparse.md': strToU8('---\ntags: [lettura]\naliases: [x]\n---\nUn libro da leggere'),
      'immagine.png': new Uint8Array([1, 2, 3]),
    });
    const report = await importZip(s, Buffer.from(zip));
    expect(report).toMatchObject({ created: 2, errors: [] });
    const page = await s.list();
    const backup = page.entries.find((e) => e.title === 'Server di backup');
    expect(backup).toMatchObject({ tags: ['restic'], localDate: '2026-11-30' });
    expect(backup?.occurredAt).toBe('2026-11-30T17:30:00.000Z');
    expect(page.entries.find((e) => e.title === 'Note sparse')?.tags).toEqual(['lettura']);
  });

  it('reports bad files instead of failing the whole import', async () => {
    const s = await setup();
    const zip = zipSync({
      'rotta.md': strToU8('---\nid: [non chiuso\n---\nx'),
      'buona.md': strToU8('testo'),
    });
    const report = await importZip(s, Buffer.from(zip));
    expect(report.created).toBe(1);
    expect(report.errors).toEqual([{ file: 'rotta.md', message: 'Frontmatter YAML non valido.' }]);

    const notZip = await s.ctx.app.inject({
      method: 'POST',
      url: '/api/diary/import',
      cookies: s.cookies,
      headers: { ...CSRF, 'content-type': 'application/zip' },
      payload: Buffer.from('non sono uno zip'),
    });
    expect(notZip.statusCode).toBe(400);
    expect(apiErrorSchema.parse(notZip.json()).error.message).toBe(
      'Il file non è un archivio ZIP valido.',
    );
  });

  it('exports private entries in clear only when unlocked', async () => {
    const s = await setup();
    await s.call('POST', '/api/diary/vault/setup', { passphrase: PASSPHRASE });
    await s.create({ title: 'Privata', body: 'testo segreto', private: true });
    const encrypted = zipFiles(await exportZip(s, 'encrypted'));
    expect(JSON.stringify(encrypted)).not.toContain('testo segreto');
    expect(Object.keys(encrypted)).toContain('_qg/vault.json');

    const plain = zipFiles(await exportZip(s, 'plain'));
    expect(JSON.stringify(plain)).toContain('testo segreto');

    await s.call('POST', '/api/diary/vault/lock');
    const refused = await s.call('GET', '/api/diary/export?privateEntries=plain');
    expect(refused.statusCode).toBe(423);
    const skipped = zipFiles(await exportZip(s, 'skip'));
    expect(Object.keys(skipped).filter((n) => n.endsWith('.md'))).toHaveLength(0);
  });
});
