import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { habit } from '@/test/fixtures';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const READING = habit({
  id: 2,
  name: 'Leggere',
  icon: '📚',
  frequency: 'weekly',
  target: 3,
  periodCount: 2,
  streak: 5,
});

const habitsApi = (extra: Parameters<typeof loggedInApi>[0] = {}) =>
  loggedInApi({
    'GET /api/habits': (_init, url) =>
      jsonResponse({
        habits: url.searchParams.get('archived') === 'true' ? [] : [habit(), READING],
      }),
    ...extra,
  });

describe('habits page', () => {
  it('lists habits with streak, record, consistency and the week', async () => {
    habitsApi();
    renderRoute('/abitudini');
    const water = (await screen.findByRole('heading', { name: 'Bere acqua' })).closest('li');
    expect(within(water!).getByText('Ogni giorno')).toBeInTheDocument();
    expect(within(water!).getByText('4 g')).toBeInTheDocument();
    expect(within(water!).getByText('80%')).toBeInTheDocument();
    expect(
      within(within(water!).getByRole('list', { name: 'Ultimi 7 giorni' })).getAllByRole('button'),
    ).toHaveLength(7);

    const reading = screen.getByRole('heading', { name: 'Leggere' }).closest('li');
    expect(within(reading!).getByText('3 volte a settimana')).toBeInTheDocument();
    expect(within(reading!).getByLabelText('2 su 3 questa settimana')).toBeInTheDocument();
  });

  it('creates a habit', async () => {
    const fetchMock = habitsApi({
      'POST /api/habits': jsonResponse(habit({ id: 3, name: 'Stretching' }), 201),
    });
    renderRoute('/abitudini');
    await userEvent.click(await screen.findByRole('button', { name: 'Nuova abitudine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuova abitudine' });
    await userEvent.type(within(dialog).getByLabelText('Nome'), 'Stretching');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Icona 🧘' }));
    // Only on weekdays.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Sab' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Dom' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crea' }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'POST', '/api/habits')?.body).toEqual({
        name: 'Stretching',
        icon: '🧘',
        color: '#10b981',
        frequency: 'daily',
        target: 1,
        weekdays: [1, 2, 3, 4, 5],
      });
    });
  });

  it('marks a forgotten day from the week strip', async () => {
    const yesterday = habit().lastDays[5]!;
    const fetchMock = habitsApi({
      [`PUT /api/habits/1/days/${yesterday.date}`]: jsonResponse(habit()),
    });
    renderRoute('/abitudini');
    const water = (await screen.findByRole('heading', { name: 'Bere acqua' })).closest('li');
    const strip = within(water!).getByRole('list', { name: 'Ultimi 7 giorni' });
    await userEvent.click(within(strip).getAllByRole('button')[5]!);
    await waitFor(() => {
      // Already done: the tap clears it.
      expect(findCall(fetchMock, 'PUT', `/api/habits/1/days/${yesterday.date}`)?.body).toEqual({
        count: 0,
      });
    });
  });
});
