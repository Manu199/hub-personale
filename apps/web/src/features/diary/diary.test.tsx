import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Category, EntryDetail, EntrySummary } from '@qg/shared';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';
import { snippetParts } from './snippet';

const categories: Category[] = [
  {
    id: 1,
    name: 'Cose imparate',
    color: '#2563eb',
    icon: 'lightbulb',
    sortOrder: 0,
    template: '## Cosa ho imparato\n',
    srsEnabled: true,
    entryCount: 1,
  },
  {
    id: 2,
    name: 'Appunti',
    color: '#0d9488',
    icon: 'notebook-pen',
    sortOrder: 1,
    template: '',
    srsEnabled: false,
    entryCount: 1,
  },
];

function summary(overrides: Partial<EntrySummary> = {}): EntrySummary {
  return {
    id: '01937a00-0000-7000-8000-000000000001',
    title: 'Subnetting IPv4',
    excerpt: 'La maschera di rete divide…',
    occurredAt: '2026-12-01T20:05:00.000Z',
    localDate: '2026-12-01',
    categoryId: 1,
    tags: ['scuola/reti'],
    important: true,
    pinned: false,
    review: false,
    private: false,
    locked: false,
    deletedAt: null,
    snippet: null,
    ...overrides,
  };
}

function detail(overrides: Partial<EntryDetail> = {}): EntryDetail {
  return {
    ...summary(),
    body: 'Vedi [[VLAN]] e #homelab.\n\n- [x] fatto',
    manualTags: [],
    createdAt: '2026-12-01T20:05:00.000Z',
    updatedAt: '2026-12-01T20:05:00.000Z',
    backlinks: [],
    links: [
      {
        title: 'VLAN',
        targets: [
          {
            id: '01937a00-0000-7000-8000-000000000002',
            title: 'VLAN',
            occurredAt: '2026-11-01T10:00:00.000Z',
          },
        ],
      },
    ],
    ...overrides,
  };
}

const diaryApi = (extra: Parameters<typeof loggedInApi>[0] = {}) =>
  loggedInApi({
    'GET /api/diary/categories': jsonResponse({ categories }),
    'GET /api/diary/tags': jsonResponse({ tags: [{ path: 'scuola/reti', count: 1 }] }),
    'GET /api/diary/filters': jsonResponse({ filters: [] }),
    'GET /api/diary/vault': jsonResponse({
      configured: false,
      unlocked: false,
      unlockedUntil: null,
    }),
    'GET /api/diary/heatmap': jsonResponse({ days: [{ date: '2026-12-01', count: 1 }] }),
    // The pinned section asks for flag=pinned: nothing is pinned in these tests.
    'GET /api/diary/entries': (_init, url) =>
      jsonResponse({
        entries: url.searchParams.get('flag') === 'pinned' ? [] : [summary()],
        nextCursor: null,
      }),
    ...extra,
  });

describe('snippetParts', () => {
  it('splits highlighted words from plain text', () => {
    expect(snippetParts('la \u0001maschera\u0002 di \u0001rete\u0002…')).toEqual([
      { text: 'la ', hit: false },
      { text: 'maschera', hit: true },
      { text: ' di ', hit: false },
      { text: 'rete', hit: true },
      { text: '…', hit: false },
    ]);
    expect(snippetParts('senza segni')).toEqual([{ text: 'senza segni', hit: false }]);
  });
});

describe('diary timeline', () => {
  it('groups entries by day with category, tags and flags', async () => {
    diaryApi();
    renderRoute('/diario');
    const card = (await screen.findByRole('link', { name: 'Subnetting IPv4' })).closest('article');
    expect(card).not.toBeNull();
    const article = within(card!);
    expect(article.getByText('Cose imparate')).toBeInTheDocument();
    expect(article.getByRole('link', { name: '#scuola/reti' })).toHaveAttribute(
      'href',
      '/diario?tag=scuola%2Freti',
    );
    expect(article.getByText('Importante')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /martedì 1 dicembre 2026/i })).toBeInTheDocument();
  });

  it('searches as you type and keeps the query in the address', async () => {
    const fetchMock = diaryApi();
    const { router } = renderRoute('/diario');
    await userEvent.type(
      await screen.findByRole('searchbox', { name: 'Cerca nel diario' }),
      'maschera',
    );
    await waitFor(() => {
      expect(router.state.location.search).toBe('?q=maschera');
    });
    await waitFor(() => {
      const calls = fetchMock.mock.calls.map(([url]) => (typeof url === 'string' ? url : ''));
      expect(calls.some((url) => url.startsWith('/api/diary/entries?q=maschera'))).toBe(true);
    });
  });

  it('applies filters from the address and offers to reset them', async () => {
    const fetchMock = diaryApi();
    renderRoute('/diario?tag=scuola%2Freti&flag=important');
    await screen.findByRole('link', { name: 'Subnetting IPv4' });
    const urls = fetchMock.mock.calls.map(([url]) => (typeof url === 'string' ? url : ''));
    expect(urls).toContain('/api/diary/entries?tag=scuola%2Freti&flag=important');
    expect(screen.getByRole('button', { name: /Azzera filtri/ })).toBeInTheDocument();
    expect(screen.queryByText(/Attività dell/)).not.toBeInTheDocument();
  });

  it('shows a helpful empty state', async () => {
    diaryApi({ 'GET /api/diary/entries': jsonResponse({ entries: [], nextCursor: null }) });
    renderRoute('/diario');
    expect(await screen.findByText('Il diario è vuoto.')).toBeInTheDocument();
  });
});

describe('entry page', () => {
  it('renders Markdown with in-app links for [[titles]] and #tags', async () => {
    diaryApi({
      'GET /api/diary/entries/01937a00-0000-7000-8000-000000000001': jsonResponse(detail()),
    });
    renderRoute('/diario/01937a00-0000-7000-8000-000000000001');
    expect(
      // The first page with Markdown: its code takes seconds to load on a busy computer.
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Subnetting IPv4' },
        { timeout: 15_000 },
      ),
    ).toBeInTheDocument();
    const prose = (await screen.findByText(/Vedi/)).closest('p') as HTMLElement;
    expect(within(prose).getByRole('link', { name: 'VLAN' })).toHaveAttribute(
      'href',
      '/diario/01937a00-0000-7000-8000-000000000002',
    );
    expect(screen.getByRole('link', { name: '#homelab' })).toHaveAttribute(
      'href',
      '/diario?tag=homelab',
    );
    expect(screen.getByRole('checkbox', { name: 'Completato' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /Modifica/ })).toHaveAttribute(
      'href',
      '/diario/01937a00-0000-7000-8000-000000000001/modifica',
    );
  }, 20_000);

  it('asks to unlock a private entry instead of showing it', async () => {
    diaryApi({
      'GET /api/diary/entries/01937a00-0000-7000-8000-000000000001': jsonResponse(
        detail({ title: null, body: null, excerpt: null, private: true, locked: true, links: [] }),
      ),
      'GET /api/diary/vault': jsonResponse({
        configured: true,
        unlocked: false,
        unlockedUntil: null,
      }),
    });
    renderRoute('/diario/01937a00-0000-7000-8000-000000000001');
    expect(await screen.findByText(/Il contenuto è cifrato/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sblocca' }));
    expect(
      await screen.findByRole('dialog', { name: /Sblocca le voci private/ }),
    ).toBeInTheDocument();
  });
});

describe('entry editor', () => {
  it('starts from the category template, swaps it on category change, and saves', async () => {
    const fetchMock = diaryApi({
      'POST /api/diary/entries': jsonResponse(
        detail({ id: '01937a00-0000-7000-8000-000000000009' }),
        201,
      ),
      'GET /api/diary/entries/01937a00-0000-7000-8000-000000000009': jsonResponse(detail()),
    });
    const { router } = renderRoute('/diario/nuova');
    await screen.findByRole('heading', { name: 'Nuova voce' });
    // The preview shows the template of the first category.
    expect(await screen.findByRole('heading', { name: 'Cosa ho imparato' })).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Titolo (facoltativo)'), 'Subnetting');
    await userEvent.type(screen.getByLabelText('Tag'), 'esame{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Importante' }));
    await userEvent.click(screen.getByRole('button', { name: /Salva/ }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/diario/01937a00-0000-7000-8000-000000000009');
    });
    const body = findCall(fetchMock, 'POST', '/api/diary/entries')?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      title: 'Subnetting',
      body: '## Cosa ho imparato\n',
      categoryId: 1,
      tags: ['esame'],
      important: true,
      private: false,
    });
    expect(typeof body.occurredAt).toBe('string');
  });

  it('asks to set up the vault before marking an entry private', async () => {
    diaryApi();
    renderRoute('/diario/nuova');
    await userEvent.click(await screen.findByRole('button', { name: 'Privata' }));
    expect(await screen.findByRole('dialog', { name: 'Voci private' })).toBeInTheDocument();
    // The dialog hides the page from assistive tech while open, hence `hidden: true`.
    expect(screen.getByRole('button', { name: 'Privata', hidden: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});
