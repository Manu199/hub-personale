import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Task } from '@qg/shared';
import { romeToday } from '@/lib/rome-time';
import { addDaysToDate } from '@/features/calendar/event-form';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

function task(overrides: Partial<Task> = {}): Task {
  return {
    uid: '01937a00-0000-7000-8000-000000000001',
    parentUid: null,
    title: 'Preparare la verifica',
    notes: '',
    dueDate: null,
    dueAt: null,
    priority: 0,
    project: null,
    reminders: [],
    completedAt: null,
    createdAt: '2026-12-01T20:00:00.000Z',
    updatedAt: '2026-12-01T20:00:00.000Z',
    deletedAt: null,
    position: null,
    subtasks: [],
    ...overrides,
  };
}

const today = romeToday();
const TASKS = [
  task({
    uid: '01937a00-0000-7000-8000-000000000001',
    title: 'Pagare la bolletta',
    dueDate: addDaysToDate(today, -2),
    priority: 3,
  }),
  task({
    uid: '01937a00-0000-7000-8000-000000000002',
    title: 'Ripassare le VLAN',
    dueDate: today,
    project: 'Scuola',
  }),
  task({
    uid: '01937a00-0000-7000-8000-000000000003',
    title: 'Riordinare il rack',
    subtasks: [
      {
        ...task({ uid: '01937a00-0000-7000-8000-000000000004', title: 'Etichettare i cavi' }),
        parentUid: '01937a00-0000-7000-8000-000000000003',
      },
    ],
  }),
];

const tasksApi = (extra: Parameters<typeof loggedInApi>[0] = {}) =>
  loggedInApi({
    'GET /api/tasks': jsonResponse({ tasks: TASKS }),
    'GET /api/tasks/projects': jsonResponse({ projects: [{ name: 'Scuola', open: 1 }] }),
    ...extra,
  });

describe('tasks page', () => {
  it('groups open to-do by due date and shows subtasks', async () => {
    tasksApi();
    renderRoute('/attivita');
    const overdue = (await screen.findByRole('heading', { name: 'In ritardo' })).closest('section');
    expect(within(overdue!).getByText('Pagare la bolletta')).toBeInTheDocument();
    expect(within(overdue!).getByText('Alta')).toBeInTheDocument();
    const todaySection = screen.getByRole('heading', { name: 'Oggi' }).closest('section');
    expect(within(todaySection!).getByText('Scuola')).toBeInTheDocument();
    const undated = screen.getByRole('heading', { name: 'Senza scadenza' }).closest('section');
    expect(within(undated!).getByText('Etichettare i cavi')).toBeInTheDocument();
    expect(within(undated!).getByText('0/1 sottoattività')).toBeInTheDocument();
  });

  it('adds a to-do with the quick field and completes one', async () => {
    const fetchMock = tasksApi({
      'POST /api/tasks': jsonResponse(task({ title: 'Nuova' }), 201),
      'PUT /api/tasks/01937a00-0000-7000-8000-000000000002/completed': jsonResponse(TASKS[1]),
    });
    renderRoute('/attivita');
    await userEvent.type(
      await screen.findByLabelText('Nuova attività'),
      'Comprare il toner{Enter}',
    );
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/tasks')?.body).toMatchObject({
        title: 'Comprare il toner',
        dueDate: null,
        parentUid: null,
      });
    });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Completata: Ripassare le VLAN' }));
    await waitFor(() => {
      expect(
        findCall(fetchMock, 'PUT', '/api/tasks/01937a00-0000-7000-8000-000000000002/completed')
          ?.body,
      ).toEqual({ completed: true });
    });
  });
});

describe('notification settings', () => {
  it('saves ntfy without ever showing the stored token', async () => {
    const settings = {
      ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'qg-mio', hasToken: true },
      alerts: { newDevice: true, bruteForce: true },
      pushDevices: 0,
    };
    const fetchMock = loggedInApi({
      'GET /api/notifications/settings': jsonResponse(settings),
      'PUT /api/notifications/settings': jsonResponse(settings),
      'GET /api/notifications/devices': jsonResponse({ devices: [] }),
    });
    renderRoute('/impostazioni/notifiche');
    const token = await screen.findByLabelText('Token di accesso (facoltativo)');
    expect(token).toHaveValue('');
    expect(screen.getByText(/Un token è salvato/)).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Argomento'));
    await userEvent.type(screen.getByLabelText('Argomento'), 'qg-nuovo');
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'PUT', '/api/notifications/settings')?.body).toEqual({
        ntfy: { enabled: true, serverUrl: 'https://ntfy.sh', topic: 'qg-nuovo' },
        alerts: { newDevice: true, bruteForce: true },
      });
    });
  });
});
