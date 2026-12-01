import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SystemStatus } from '@qg/shared';
import { jsonResponse, neverSettles, renderRoute } from '@/test/render';

const status: SystemStatus = {
  app: {
    name: 'Quartier Generale',
    version: '0.1.0',
    environment: 'production',
    nodeVersion: 'v26.14.0',
    startedAt: '2026-12-01T20:00:00.000Z',
    uptimeSeconds: 3725,
  },
  database: {
    ok: true,
    sqliteVersion: '3.54.1',
    journalMode: 'wal',
    sizeBytes: 37_088,
    migrations: { applied: 1, latest: '0000_init' },
  },
  time: { now: '2026-12-01T21:02:05.000Z', timezone: 'Europe/Rome' },
};

describe('StatusPage', () => {
  it('redirects the root to the status page and shows the loading skeleton first', async () => {
    vi.stubGlobal('fetch', vi.fn(neverSettles));
    const { router } = renderRoute('/');
    expect(await screen.findByRole('heading', { name: 'Stato del sistema' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sistema');
    expect(screen.getByLabelText('Caricamento in corso')).toBeInTheDocument();
  });

  it('renders application, database and clock details in Italian', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(jsonResponse(status))),
    );
    renderRoute('/sistema');

    expect(await screen.findByText('0.1.0')).toBeInTheDocument();
    expect(screen.getByText('Produzione')).toBeInTheDocument();
    expect(screen.getByText('1 h 2 min')).toBeInTheDocument();
    expect(screen.getByText('Operativo')).toBeInTheDocument();
    expect(screen.getByText('WAL')).toBeInTheDocument();
    expect(screen.getByText('36,2 KB')).toBeInTheDocument();
    expect(screen.getByText('0000_init')).toBeInTheDocument();
    expect(screen.getByText('1 dic 2026, 22:02')).toBeInTheDocument();
  });

  it('shows the server error message and recovers with "Aggiorna"', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'SERVICE_UNAVAILABLE', message: 'Il database non risponde.' } },
          503,
        ),
      )
      .mockResolvedValue(jsonResponse(status));
    vi.stubGlobal('fetch', fetchMock);
    renderRoute('/sistema');

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Impossibile leggere lo stato')).toBeInTheDocument();
    expect(within(alert).getByText(/Il database non risponde\./)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Aggiorna/ }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Operativo')).toBeInTheDocument();
  });

  it('shows a friendly 404 page for unknown URLs', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderRoute('/non-esiste');
    expect(await screen.findByRole('heading', { name: 'Pagina non trovata' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Torna all/ })).toHaveAttribute('href', '/');
  });
});

describe('ThemeToggle', () => {
  it('switches to dark mode and remembers the choice', async () => {
    vi.stubGlobal('fetch', vi.fn(neverSettles));
    renderRoute('/sistema');

    const dark = await screen.findByRole('button', { name: 'Tema scuro' });
    await userEvent.click(dark);
    expect(dark).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('qg-theme')).toBe('dark');

    await userEvent.click(screen.getByRole('button', { name: 'Tema di sistema' }));
    expect(localStorage.getItem('qg-theme')).toBeNull();
  });
});
