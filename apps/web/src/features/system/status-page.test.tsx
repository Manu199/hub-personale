import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { SystemStatus } from '@qg/shared';
import { jsonResponse, loggedInApi, neverSettles, renderRoute } from '@/test/render';

const status: SystemStatus = {
  app: {
    name: 'QG · Quartier Generale',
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
    migrations: { applied: 2, latest: '0001_auth' },
  },
  time: { now: '2026-12-01T21:02:05.000Z', timezone: 'Europe/Rome' },
};

describe('StatusPage', () => {
  it('shows the loading skeleton first', async () => {
    loggedInApi({ 'GET /api/system/status': () => neverSettles() });
    renderRoute('/impostazioni/sistema');
    expect(await screen.findByRole('heading', { name: 'Stato del sistema' })).toBeInTheDocument();
    expect(screen.getByLabelText('Caricamento in corso')).toBeInTheDocument();
  });

  it('renders application, database and clock details in Italian', async () => {
    loggedInApi({ 'GET /api/system/status': jsonResponse(status) });
    renderRoute('/impostazioni/sistema');

    expect(await screen.findByText('0.1.0')).toBeInTheDocument();
    expect(screen.getByText('Produzione')).toBeInTheDocument();
    expect(screen.getByText('1 h 2 min')).toBeInTheDocument();
    expect(screen.getByText('Operativo')).toBeInTheDocument();
    expect(screen.getByText('WAL')).toBeInTheDocument();
    expect(screen.getByText('36,2 KB')).toBeInTheDocument();
    expect(screen.getByText('0001_auth')).toBeInTheDocument();
    expect(screen.getByText('1 dic 2026, 22:02')).toBeInTheDocument();
  });

  it('shows the server error message and recovers with "Aggiorna"', async () => {
    let calls = 0;
    loggedInApi({
      'GET /api/system/status': () => {
        calls += 1;
        return calls === 1
          ? jsonResponse(
              { error: { code: 'SERVICE_UNAVAILABLE', message: 'Il database non risponde.' } },
              503,
            )
          : jsonResponse(status);
      },
    });
    renderRoute('/impostazioni/sistema');

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Impossibile leggere lo stato')).toBeInTheDocument();
    expect(within(alert).getByText(/Il database non risponde\./)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Aggiorna/ }));
    await waitFor(() => {
      expect(screen.queryByText('Impossibile leggere lo stato')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Operativo')).toBeInTheDocument();
  });

  it('keeps the old /sistema address working', async () => {
    loggedInApi({ 'GET /api/system/status': jsonResponse(status) });
    const { router } = renderRoute('/sistema');
    expect(await screen.findByRole('heading', { name: 'Stato del sistema' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/impostazioni/sistema');
  });
});
