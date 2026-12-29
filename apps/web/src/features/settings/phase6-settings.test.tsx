import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { HOME_WIDGET_IDS, type Backup, type HomeData } from '@qg/shared';
import { setDeviceProfile } from '@/features/home/device-profile';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const WIDGETS = HOME_WIDGET_IDS.map((id) => ({ id, visible: true }));
const PROFILE = { id: 'p1', name: 'Schermo', widgets: WIDGETS, hasLink: false };
const HOME: HomeData = {
  userName: '',
  date: '2026-12-02',
  agenda: { today: [], tomorrow: [], schoolToday: [], schoolTomorrow: [], calendarColors: {} },
  tasks: { overdue: [], today: [], tomorrow: [] },
  habits: [],
  review: { new: 0, learning: 0, review: 0, total: 0 },
  onThisDay: [],
  expenses: {
    month: '2026-12',
    totalCents: 0,
    previousTotalCents: 0,
    byCategory: [],
    categories: [],
  },
  week: { expensesCents: 0, previousExpensesCents: 0, tasksDone: 0 },
  homelab: { total: 0, up: 0, down: [], links: [] },
  reading: { unread: 0, latest: [] },
  widgets: WIDGETS,
  profiles: [PROFILE],
};

describe('home settings', () => {
  const body = (init?: RequestInit) => JSON.parse(init?.body as string) as object;

  it('hides a widget of the main layout', async () => {
    const fetchMock = loggedInApi({
      'GET /api/home': jsonResponse(HOME),
      'PUT /api/home/widgets': (init) => jsonResponse(body(init)),
    });
    renderRoute('/impostazioni/home');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Meteo' }));
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: 'Meteo' })).not.toBeChecked();
    });
    const sent = findCall(fetchMock, 'PUT', '/api/home/widgets')?.body as {
      widgets: { id: string; visible: boolean }[];
    };
    expect(sent.widgets.find((widget) => widget.id === 'weather')?.visible).toBe(false);
  });

  it('edits a profile, uses it on this device and creates its link', async () => {
    const fetchMock = loggedInApi({
      'GET /api/home': jsonResponse(HOME),
      'PATCH /api/home/profiles/p1': (init) =>
        jsonResponse({ profiles: [{ ...PROFILE, ...body(init) }] }),
      'POST /api/home/profiles/p1/link': jsonResponse({
        profiles: [{ ...PROFILE, hasLink: true }],
        secret: 'segreto',
      }),
    });
    renderRoute('/impostazioni/home');
    await userEvent.click(await screen.findByRole('button', { name: 'Schermo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Usa su questo dispositivo' }));
    expect(screen.getByText('In uso su questo dispositivo.')).toBeInTheDocument();
    expect(localStorage.getItem('qg.home.profile')).toBe('p1');

    await userEvent.click(screen.getByRole('checkbox', { name: 'Mercati' }));
    await waitFor(() => {
      expect(screen.getByRole('checkbox', { name: 'Mercati' })).not.toBeChecked();
    });
    expect(findCall(fetchMock, 'PUT', '/api/home/widgets')).toBeUndefined();

    await userEvent.click(screen.getByRole('button', { name: 'Crea il link' }));
    expect(await screen.findByLabelText(/Copialo adesso/)).toHaveValue(
      `${window.location.origin}/schermo#segreto`,
    );
    act(() => {
      setDeviceProfile(null);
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
