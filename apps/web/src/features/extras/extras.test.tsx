import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Bookmark, ExpenseMonth, GlobalSearchResults, Homelab, Service } from '@qg/shared';
import { romeToday } from '@/lib/rome-time';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const today = romeToday();
const month = today.slice(0, 7);

function bookmark(overrides: Partial<Bookmark> = {}): Bookmark {
  return {
    id: 1,
    url: 'https://blog.example.com/sqlite',
    title: 'Guida a SQLite',
    description: 'Come funziona il journal.',
    siteName: 'Blog',
    hasImage: false,
    tags: ['database'],
    readAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    previewFailed: false,
    ...overrides,
  };
}

const EMPTY_MONTH: ExpenseMonth = {
  month,
  expenses: [],
  totalCents: 0,
  previousTotalCents: 0,
  previousPeriodCents: 0,
  byCategory: [],
  trend: [],
  categories: [],
};

describe('bookmarks page', () => {
  it('lists unread links, saves a new one and marks one as read', async () => {
    const fetchMock = loggedInApi({
      'GET /api/bookmarks': jsonResponse({
        bookmarks: [bookmark()],
        tags: [{ name: 'database', count: 1 }],
        unread: 1,
      }),
      'POST /api/bookmarks': jsonResponse(bookmark({ id: 2, url: 'https://example.org/a' }), 201),
      'PUT /api/bookmarks/1': jsonResponse(bookmark({ readAt: '2026-12-02T10:00:00.000Z' })),
    });
    renderRoute('/segnalibri');
    expect(await screen.findByText('Guida a SQLite')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Link'), 'https://example.org/a');
    await userEvent.type(screen.getByLabelText('Tag (facoltativi)'), '#reti video');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/bookmarks')?.body).toEqual({
        url: 'https://example.org/a',
        tags: ['reti', 'video'],
      });
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Segna «Guida a SQLite» come letto' }),
    );
    await waitFor(() => {
      expect(findCall(fetchMock, 'PUT', '/api/bookmarks/1')?.body).toEqual({ read: true });
    });
  });
});

describe('expenses page', () => {
  const data: ExpenseMonth = {
    ...EMPTY_MONTH,
    expenses: [
      {
        id: 1,
        amountCents: 450,
        category: 'Cibo',
        note: 'caffè al bar',
        date: today,
        createdAt: '2026-12-02T08:00:00.000Z',
        walletState: null,
        walletError: null,
      },
    ],
    totalCents: 450,
    previousTotalCents: 1000,
    previousPeriodCents: 300,
    byCategory: [{ category: 'Cibo', totalCents: 450, previousCents: 300, count: 1 }],
    trend: [{ month, totalCents: 450 }],
    categories: ['Cibo', 'Trasporti', 'Altro'],
  };

  it('shows the month and adds an expense typed the Italian way', async () => {
    const fetchMock = loggedInApi({
      'GET /api/expenses': jsonResponse(data),
      'POST /api/expenses': jsonResponse(
        { ...data.expenses[0], id: 2, amountCents: 1250, category: 'Trasporti', note: 'treno' },
        201,
      ),
    });
    renderRoute('/spese');
    expect(await screen.findByText('caffè al bar')).toBeInTheDocument();
    // The same days of the month before, not the whole of it.
    const story = screen.getByText('1 spesa').closest('p');
    expect(story).toHaveTextContent(/^1 spesa, 1,50.€ in più di \w+/);
    expect(story).toHaveTextContent(
      /Soprattutto Cibo \(100%\), anche la voce cresciuta di più: 1,50.€ in più\.$/,
    );

    await userEvent.click(screen.getByRole('button', { name: /Nuova spesa/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Importo (€)'), '12,50');
    await userEvent.type(within(dialog).getByLabelText('Categoria'), 'Trasporti');
    await userEvent.type(within(dialog).getByLabelText('Nota (facoltativa)'), 'treno');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Aggiungi' }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/expenses')?.body).toEqual({
        amountCents: 1250,
        category: 'Trasporti',
        note: 'treno',
        date: today,
      });
    });
  });
});

describe('homelab page', () => {
  const service: Service = {
    id: 1,
    name: 'Jellyfin',
    url: 'https://jellyfin.lan:8920',
    openUrl: 'https://jellyfin.example.org/',
    kind: 'http',
    skipTlsVerify: true,
    notify: true,
    sortOrder: 0,
    status: 'down',
    latencyMs: null,
    lastError: 'HTTP 503',
    lastCheckedAt: '2026-12-02T09:00:00.000Z',
    lastChangeAt: '2026-12-02T08:58:00.000Z',
    uptime24h: 97.5,
    history: Array.from({ length: 48 }, (_, index) => (index === 47 ? 0 : 1)),
  };
  const data: Homelab = {
    services: [service],
    proxmox: {
      configured: false,
      node: null,
      guests: [],
      error: null,
      fetchedAt: null,
      refreshing: false,
    },
  };

  it('shows each service with its state and explains how to connect Proxmox', async () => {
    const fetchMock = loggedInApi({
      'GET /api/homelab': jsonResponse(data),
      'POST /api/homelab/services/1/check': jsonResponse({ ...service, status: 'up' }),
    });
    renderRoute('/homelab');
    const list = await screen.findByRole('list', { name: 'Servizi' });
    expect(within(list).getByRole('link', { name: /Jellyfin/ })).toHaveAttribute(
      'href',
      'https://jellyfin.example.org/',
    );
    expect(within(list).getByText(/Non risponde/)).toBeInTheDocument();
    expect(within(list).getByText(/HTTP 503/)).toBeInTheDocument();
    expect(screen.getByText('Proxmox non collegato')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Azioni per Jellyfin' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Controlla adesso/ }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/homelab/services/1/check')).toBeDefined();
    });
  });
});

describe('command palette', () => {
  const results: GlobalSearchResults = {
    entries: [
      {
        id: '01937a00-0000-7000-8000-0000000000d1',
        title: 'Gita al lago',
        snippet: 'Giornata sul <mark>Garda</mark>.',
        occurredAt: '2026-11-20T10:00:00.000Z',
        locked: false,
      },
    ],
    events: [],
    tasks: [
      {
        uid: '01937a00-0000-7000-8000-0000000000t1',
        title: 'Mappa del Garda',
        done: false,
        dueDate: null,
      },
    ],
    files: { available: true, items: [] },
    bookmarks: [],
  };

  it('opens with Ctrl+K, searches everything and closes on a choice', async () => {
    const fetchMock = loggedInApi({
      'GET /api/search': jsonResponse(results),
      'GET /api/expenses': jsonResponse(EMPTY_MONTH),
    });
    renderRoute('/spese');
    await screen.findByRole('button', { name: /Nuova spesa/ });
    await userEvent.keyboard('{Control>}k{/Control}');
    const input = await screen.findByRole('combobox', { name: 'Cerca o vai a una pagina' });
    await userEvent.type(input, 'garda');
    expect(await screen.findByRole('option', { name: /Gita al lago/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Mappa del Garda/ })).toBeInTheDocument();
    expect(findCall(fetchMock, 'GET', '/api/search')?.url).toContain('q=garda');

    await userEvent.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => {
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });
  });
});
