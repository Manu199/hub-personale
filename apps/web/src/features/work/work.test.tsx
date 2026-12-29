import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { BriefingState, WorkMonth, WorkSummary } from '@qg/shared';
import { shiftMonth } from '@/features/expenses/months';
import { romeToday } from '@/lib/rome-time';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const month = romeToday().slice(0, 7);
const year = Number(month.slice(0, 4));

function workMonth(overrides: Partial<WorkMonth> = {}): WorkMonth {
  return {
    month,
    exists: true,
    days: [
      { date: `${month}-01`, start: '6:00', end: '14:00', minutes: 480 },
      { date: `${month}-02`, start: null, end: null, minutes: null },
      { date: `${month}-03`, start: '7:00', end: '10:30', minutes: 210 },
    ],
    totalMinutes: 690,
    daysWorked: 2,
    totals: [
      { cell: 'G18', label: 'Ore mese', value: '11:30' },
      { cell: 'G20', label: 'Lordo del mese (€)', value: '€ 1.765,38' },
      { cell: 'G24', label: 'Netto', value: '1.044,00 €' },
    ],
    pay: { grossCents: 11735, netCents: 9388 },
    sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
    fetchedAt: '2026-12-05T10:00:00.000Z',
    stale: false,
    ...overrides,
  };
}

const status = (configured = true) => jsonResponse({ configured, years: configured ? [year] : [] });

describe('work page', () => {
  it('explains how to connect the sheet', async () => {
    loggedInApi({ 'GET /api/work/status': status(false) });
    renderRoute('/lavoro');
    expect(await screen.findByText('Il foglio delle ore non è collegato')).toBeInTheDocument();
    expect(screen.getByText(/WORK_HOURS_URL/)).toBeInTheDocument();
  });

  it('shows the month of the sheet and refreshes it on request', async () => {
    let hoursAdded = false;
    const fetchMock = loggedInApi({
      'GET /api/work/status': status(),
      [`GET /api/work/months/${month}`]: (_init, url) =>
        jsonResponse(
          url.searchParams.get('refresh') === '1' && hoursAdded
            ? workMonth({
                totalMinutes: 1170,
                daysWorked: 3,
                pay: { grossCents: 19899, netCents: 15919 },
              })
            : workMonth(),
        ),
      'GET /api/work/summary': jsonResponse({}),
    });
    renderRoute('/lavoro');
    expect(await screen.findByText('11:30 h')).toBeInTheDocument();
    expect(screen.getByText('2 giorni lavorati')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Giorni lavorati' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(within(table).getByText('7:00–10:30')).toBeInTheDocument();
    expect(within(table).getByText('3:30')).toBeInTheDocument();
    expect(screen.getByText('Netto')).toBeInTheDocument();
    // The pay follows the hours; the sheet's whole-month gross is left out while the month goes on.
    expect(screen.getByText(/117,35/)).toBeInTheDocument();
    expect(screen.getByText(/93,88/)).toBeInTheDocument();
    expect(screen.queryByText('Lordo del mese (€)')).not.toBeInTheDocument();
    expect(screen.getByText('1.044,00 €')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Apri il foglio/ })).toHaveAttribute(
      'href',
      'https://docs.google.com/spreadsheets/d/abc/edit',
    );
    expect(screen.getByRole('button', { name: 'Mese successivo' })).toBeDisabled();

    hoursAdded = true;
    await userEvent.click(screen.getByRole('button', { name: /Aggiorna/ }));
    expect(await screen.findByText('19:30 h')).toBeInTheDocument();
    expect(screen.getByText(/198,99/)).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(
        ([input]) => typeof input === 'string' && input.includes('refresh=1'),
      ),
    ).toBe(true);
  });

  it('reads the hours just added on its own when the page opens', async () => {
    loggedInApi({
      'GET /api/work/status': status(),
      [`GET /api/work/months/${month}`]: (_init, url) =>
        jsonResponse(
          url.searchParams.get('refresh') === '1'
            ? workMonth({ totalMinutes: 1170, pay: { grossCents: 19899, netCents: null } })
            : workMonth(),
        ),
      'GET /api/work/summary': jsonResponse({}),
    });
    renderRoute('/lavoro');
    expect(await screen.findByText('19:30 h')).toBeInTheDocument();
    expect(screen.getByText(/198,99/)).toBeInTheDocument();
    expect(screen.queryByText('Netto stimato')).not.toBeInTheDocument();
  });

  it('says when a month has no sheet yet and when Google is down', async () => {
    const previous = shiftMonth(month, -1);
    loggedInApi({
      'GET /api/work/status': status(),
      [`GET /api/work/months/${month}`]: jsonResponse(workMonth({ stale: true })),
      [`GET /api/work/months/${previous}`]: jsonResponse(
        workMonth({ month: previous, exists: false, days: [], totals: [], totalMinutes: 0 }),
      ),
    });
    renderRoute('/lavoro');
    expect(await screen.findByText(/Google non risponde: sono i dati salvati/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mese precedente' }));
    expect(await screen.findByText(/Il foglio di questo mese non c'è ancora/)).toBeInTheDocument();
  });
});

describe('work widget', () => {
  it('shows this month, yesterday and the comparison on the Home', async () => {
    const summary: WorkSummary = {
      month,
      totalMinutes: 1440,
      daysWorked: 3,
      yesterday: { date: '2026-12-03', minutes: 480 },
      previousToDateMinutes: 960,
      week: {
        minutes: 600,
        previousToDateMinutes: 480,
        days: Array.from({ length: 7 }, (_, index) => ({
          date: `2026-12-${String(index + 7).padStart(2, '0')}`,
          minutes: index === 0 ? 600 : 0,
          previousMinutes: 480,
        })),
      },
      sheetUrl: 'https://docs.google.com/spreadsheets/d/abc/edit',
      fetchedAt: '2026-12-05T10:00:00.000Z',
      stale: false,
    };
    loggedInApi({
      'GET /api/home': jsonResponse(HOME_WITH_WORK_ONLY),
      'GET /api/work/status': status(),
      'GET /api/work/summary': jsonResponse(summary),
    });
    renderRoute('/');
    expect(await screen.findByText('24:00 h')).toBeInTheDocument();
    const story = screen.getByText('10:00 h').closest('p');
    expect(story).toHaveTextContent(/3 giorni di lavoro\. Questa settimana 10:00 h/);
    expect(story).toHaveTextContent('2:00 h in più della scorsa negli stessi giorni.');
    expect(
      within(screen.getByRole('list', { name: 'Ore per giorno' })).getAllByRole('listitem'),
    ).toHaveLength(7);
    // The widget link and the menu entry both lead to the page.
    for (const link of screen.getAllByRole('link', { name: /Lavoro/ })) {
      expect(link).toHaveAttribute('href', '/lavoro');
    }
  });
});

describe('morning summary settings', () => {
  const state: BriefingState = {
    settings: {
      enabled: true,
      time: '07:30',
      days: [1, 2, 3, 4, 5, 6, 7],
      sections: ['weather', 'work'],
    },
    lastSentDate: null,
    hasChannels: false,
  };

  it('saves time, days and sections, and shows the preview', async () => {
    const fetchMock = loggedInApi({
      'GET /api/briefing': jsonResponse(state),
      'PUT /api/briefing': (init) =>
        jsonResponse({
          ...state,
          settings: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as unknown,
        }),
      'GET /api/briefing/preview': jsonResponse({
        title: 'Buongiorno! Lunedì 7 dicembre',
        body: '💼 Lavoro: ieri 8:00 h',
        lines: [{ section: 'work', text: '💼 Lavoro: ieri 8:00 h' }],
      }),
    });
    renderRoute('/impostazioni/riepilogo');
    expect(await screen.findByText(/Nessun canale attivo/)).toBeInTheDocument();

    const time = screen.getByLabelText('Ora');
    await userEvent.clear(time);
    await userEvent.type(time, '06:45');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Dom' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Ore di lavoro' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Abitudini da segnare' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => {
      expect(findCall(fetchMock, 'PUT', '/api/briefing')?.body).toEqual({
        enabled: true,
        time: '06:45',
        days: [1, 2, 3, 4, 5, 6],
        sections: ['weather', 'habits'],
      });
    });

    await userEvent.click(screen.getByRole('button', { name: /Anteprima/ }));
    const preview = await screen.findByRole('figure', { name: 'Anteprima del riepilogo' });
    expect(within(preview).getByText('Buongiorno! Lunedì 7 dicembre')).toBeInTheDocument();
    expect(within(preview).getByText('💼 Lavoro: ieri 8:00 h')).toBeInTheDocument();
  });
});

const HOME_WITH_WORK_ONLY = {
  profiles: [],
  userName: '',
  date: '2026-12-04',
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
  widgets: [{ id: 'work', visible: true }],
};
