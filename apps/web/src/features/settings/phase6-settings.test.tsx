import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HOME_WIDGET_IDS, type Backup } from '@qg/shared';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

describe('home settings', () => {
  it('hides a widget and moves another', async () => {
    const widgets = HOME_WIDGET_IDS.map((id) => ({ id, visible: true }));
    const fetchMock = loggedInApi({
      'GET /api/home/widgets': jsonResponse({ widgets }),
      'PUT /api/home/widgets': (init) => jsonResponse(JSON.parse(init?.body as string) as unknown),
    });
    renderRoute('/impostazioni/home');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Meteo' }));
    await waitFor(() => {
      const body = findCall(fetchMock, 'PUT', '/api/home/widgets')?.body as {
        widgets: { id: string; visible: boolean }[];
      };
      expect(body.widgets.find((widget) => widget.id === 'weather')?.visible).toBe(false);
    });
  });
});

describe('backup settings', () => {
  const BACKUPS: Backup[] = [
    {
      id: 2,
      kind: 'daily',
      status: 'ok',
      startedAt: '2026-12-02T02:30:00.000Z',
      finishedAt: '2026-12-02T02:30:04.000Z',
      fileName: 'qg-2026-12-02-0330-giornaliero.sqlite.gz',
      sizeBytes: 1_572_864,
      error: null,
    },
    {
      id: 1,
      kind: 'daily',
      status: 'failed',
      startedAt: '2026-12-01T02:30:00.000Z',
      finishedAt: '2026-12-01T02:30:30.000Z',
      fileName: null,
      sizeBytes: null,
      error: 'Nextcloud non risponde.',
    },
  ];

  it('lists the backups and runs one on demand', async () => {
    const fetchMock = loggedInApi({
      'GET /api/system/backups': jsonResponse({
        configured: true,
        folder: '/QG/Backup',
        nextRunAt: '2026-12-03T02:30:00.000Z',
        backups: BACKUPS,
      }),
      'POST /api/system/backups': jsonResponse(
        { ...BACKUPS[0]!, id: 3, kind: 'manual' } satisfies Backup,
        201,
      ),
    });
    renderRoute('/impostazioni/backup');
    const list = await screen.findByRole('list', { name: 'Backup recenti' });
    expect(within(list).getByText('1,5 MB')).toBeInTheDocument();
    expect(within(list).getByText('Nextcloud non risponde.')).toBeInTheDocument();
    expect(
      within(list).getByRole('link', { name: 'Scarica qg-2026-12-02-0330-giornaliero.sqlite.gz' }),
    ).toHaveAttribute(
      'href',
      '/api/drive/file?path=%2FQG%2FBackup%2Fqg-2026-12-02-0330-giornaliero.sqlite.gz',
    );
    expect(screen.getByText(/restore --nextcloud --conferma/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Esegui un backup ora' }));
    expect(await screen.findByText('Backup salvato su Nextcloud.')).toBeInTheDocument();
    expect(findCall(fetchMock, 'POST', '/api/system/backups')).toBeDefined();
  });

  it('explains that Nextcloud is required', async () => {
    loggedInApi({
      'GET /api/system/backups': jsonResponse({
        configured: false,
        folder: '/QG/Backup',
        nextRunAt: '2026-12-03T02:30:00.000Z',
        backups: [],
      }),
    });
    renderRoute('/impostazioni/backup');
    expect(await screen.findByText('Nextcloud non è configurato')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Esegui un backup ora' })).toBeDisabled();
  });
});
