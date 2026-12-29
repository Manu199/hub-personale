import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  HOME_WIDGET_IDS,
  type HomeCuriosities,
  addDays,
  type HomeData,
  type SchoolEvent,
  type Weather,
} from '@qg/shared';
import { romeToday } from '@/lib/rome-time';
import { habit } from '@/test/fixtures';
import { findCall, jsonResponse, loggedInApi, renderRoute } from '@/test/render';

const today = romeToday();

function schoolEvent(
  id: number,
  date: string,
  subject: string,
  kind: SchoolEvent['kind'],
): SchoolEvent {
  return {
    id,
    title: kind === 'verifica' ? 'Verifica scritta' : 'Compiti',
    subject,
    kind,
    description: '',
    allDay: false,
    start: `${date}T20:00:00.000Z`,
    // Never over at the time of the run: what is past leaves the top of the Home.
    end: `${date}T23:59:59.000Z`,
    sourceColor: null,
    firstSeenAt: `${date}T00:00:00.000Z`,
    updatedAt: `${date}T00:00:00.000Z`,
    removedAt: null,
  };
}

const HOME: HomeData = {
  profiles: [],
  userName: '',
  date: today,
  agenda: {
    today: [
      {
        key: 'e1',
        uid: '01937a00-0000-7000-8000-0000000000e1',
        recurrenceId: null,
        calendarId: 1,
        title: 'Verifica di reti',
        description: '',
        location: 'Aula 12',
        allDay: false,
        start: `${today}T08:00:00.000Z`,
        end: `${today}T23:59:59.000Z`,
        reminders: [],
        recurring: false,
        overridden: false,
        sequence: 0,
      },
    ],
    tomorrow: [],
    schoolToday: [schoolEvent(1, today, 'Storia', 'verifica')],
    schoolTomorrow: [
      schoolEvent(2, addDays(today, 1), 'Informatica', 'verifica'),
      schoolEvent(3, addDays(today, 1), 'Matematica', 'compito'),
    ],
    calendarColors: { '1': '#fde047' },
  },
  tasks: {
    overdue: [
      {
        key: 't1',
        uid: '01937a00-0000-7000-8000-0000000000t1',
        parentUid: null,
        title: 'Pagare la bolletta',
        allDay: true,
        start: addDays(today, -2),
        priority: 0,
        project: null,
        completed: false,
      },
    ],
    today: [],
    tomorrow: [],
  },
  habits: [habit()],
  week: { expensesCents: 8400, previousExpensesCents: 9600, tasksDone: 3 },
  review: { new: 3, learning: 1, review: 5, total: 9 },
  onThisDay: [
    {
      id: '01937a00-0000-7000-8000-0000000000d1',
      title: 'Gita al lago',
      excerpt: 'Giornata di sole sul Garda.',
      occurredAt: '2025-12-02T10:00:00.000Z',
      categoryId: 1,
      yearsAgo: 1,
      locked: false,
    },
  ],
  expenses: {
    month: today.slice(0, 7),
    totalCents: 12_350,
    previousTotalCents: 10_000,
    byCategory: [
      { category: 'Cibo', totalCents: 9000, previousCents: 4000 },
      { category: 'Svago', totalCents: 3350, previousCents: 6000 },
    ],
    categories: ['Cibo', 'Trasporti', 'Altro'],
  },
  homelab: {
    total: 3,
    up: 2,
    down: ['Jellyfin'],
    links: [{ id: 2, name: 'Navidrome', url: 'https://musica.example.org/', status: 'up' }],
  },
  reading: {
    unread: 4,
    latest: [{ id: 1, title: 'Guida a SQLite', url: 'https://sqlite.org/docs.html' }],
  },
  widgets: HOME_WIDGET_IDS.map((id) => ({ id, visible: true })),
};

const WEATHER: Weather = {
  location: 'Roma',
  current: {
    temperature: 7.4,
    apparentTemperature: 5.1,
    code: 2,
    isDay: true,
    windSpeed: 9,
    precipitation: 0,
  },
  days: [0, 1, 2].map((offset) => ({
    date: addDays(today, offset),
    code: offset === 1 ? 61 : 2,
    min: 1,
    max: 10,
    precipitationProbability: offset === 1 ? 80 : 0,
    sunrise: '07:38',
    sunset: '16:41',
  })),
  updatedAt: '2026-12-02T09:00:00.000Z',
  stale: false,
};

const CURIOSITIES: HomeCuriosities = {
  words: [
    { language: 'en', word: 'gist', reading: null, meaning: 'succo', example: '', translation: '' },
  ],
  fact: { topic: 'storia', title: 'La guerra più breve', text: 'Durò meno di un’ora.' },
  choice: { fact: true, languages: ['en'] },
};

const homeApi = (extra: Parameters<typeof loggedInApi>[0] = {}) =>
  loggedInApi({
    'GET /api/home': jsonResponse(HOME),
    'GET /api/home/weather/home': jsonResponse({
      places: [
        { id: 'casa', name: 'Roma', weather: WEATHER },
        { id: '3165524', name: 'Torino', weather: null },
      ],
    }),
    'GET /api/market/watchlist': jsonResponse({ items: [] }),
    'GET /api/curiosities/home': jsonResponse(CURIOSITIES),
    ...extra,
  });

describe('home', () => {
  it('asks for the name once, then greets with it', async () => {
    const fetchMock = homeApi({
      'GET /api/home': jsonResponse({ ...HOME, userName: null }),
      'PUT /api/home/name': jsonResponse({ name: 'Ada' }),
    });
    renderRoute('/');
    await userEvent.type(await screen.findByLabelText('Il tuo nome'), 'Ada');
    await userEvent.click(screen.getByRole('button', { name: 'Conferma' }));
    expect(await screen.findByRole('heading', { level: 1, name: /^Buon.* Ada,$/ })).toBeVisible();
    expect(screen.queryByText('Come ti chiami?')).not.toBeInTheDocument();
    expect(findCall(fetchMock, 'PUT', '/api/home/name')?.body).toEqual({ name: 'Ada' });
  });

  it('offers to go on with the started book, and shows nothing without one', async () => {
    const book = {
      id: 7,
      title: 'Ventimila leghe',
      folder: null,
      path: '/Libri/Ventimila leghe.pdf',
      size: 1000,
      version: 'v1',
      page: 41,
      pages: 300,
      lastReadAt: '2026-12-02T09:00:00.000Z',
    };
    const fetchMock = homeApi({
      'GET /api/books/current': jsonResponse({ book }),
      'DELETE /api/books/current': jsonResponse({ ok: true }),
    });
    const { unmount } = renderRoute('/');
    const tile = await screen.findByRole('link', { name: /Riprendi a leggere/ });
    expect(tile).toHaveAttribute('href', '/libri/7');
    expect(tile).toHaveTextContent('Pagina 41 di 300');
    await userEvent.click(screen.getByRole('button', { name: 'Togli il libro dalla Home' }));
    await waitFor(() => expect(tile).not.toBeInTheDocument());
    expect(findCall(fetchMock, 'DELETE', '/api/books/current')).toBeDefined();
    unmount();

    homeApi({ 'GET /api/books/current': jsonResponse({ book: null }) });
    renderRoute('/');
    await screen.findAllByText('Pagare la bolletta');
    expect(screen.queryByRole('link', { name: /Riprendi a leggere/ })).not.toBeInTheDocument();
  });

  it('shows the day from every module', async () => {
    homeApi();
    renderRoute('/');
    // In the highlights at the top and in the «Impegni» widget.
    expect(await screen.findAllByText('Verifica di reti')).toHaveLength(2);
    // In «Tocca a te» and in «To-do».
    expect(screen.getAllByText('Pagare la bolletta')).toHaveLength(2);
    expect(screen.getByText('Bere acqua')).toBeInTheDocument();
    expect(screen.getByText('9 schede')).toBeInTheDocument();
    expect(screen.getByText('Gita al lago')).toBeInTheDocument();
    expect(await screen.findByText('7°')).toBeInTheDocument();
    const cities = screen.getByRole('list', { name: 'Altre città' });
    expect(within(cities).getByRole('link', { name: /Torino.*non disponibile/ })).toHaveAttribute(
      'href',
      '/meteo?citta=3165524',
    );
    expect(screen.getByText('pioggia 80%')).toBeInTheDocument();
    expect(screen.getByText('La lista dei titoli è vuota.')).toBeInTheDocument();
    const quickLinks = screen.getByRole('list', { name: 'Link rapidi' });
    expect(within(quickLinks).getByRole('link', { name: /Navidrome/ })).toHaveAttribute(
      'href',
      'https://musica.example.org/',
    );
  });

  it('shows the fact and the words of the day, and lets the owner choose them', async () => {
    const chosen = {
      ...CURIOSITIES,
      fact: null,
      choice: { fact: false, languages: ['en', 'pa'] },
    };
    const fetchMock = homeApi({ 'PUT /api/curiosities/home': jsonResponse(chosen) });
    renderRoute('/');
    expect(await screen.findByText('La guerra più breve')).toBeInTheDocument();
    expect(screen.getByText('gist')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Scegli cosa mostrare nelle curiosità' }),
    );
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Curiosità del giorno' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Punjabi' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    await waitFor(() => expect(screen.queryByText('La guerra più breve')).not.toBeInTheDocument());
    expect(findCall(fetchMock, 'PUT', '/api/curiosities/home')?.body).toEqual({
      fact: false,
      languages: ['en', 'pa'],
    });
  });

  it('tells the week in a sentence', async () => {
    homeApi();
    renderRoute('/');
    const story = (await screen.findByText(/Questa settimana hai/)).closest('p');
    // The sheet of the hours is not connected here: no hours in the sentence.
    expect(story).toHaveTextContent(
      /^Questa settimana hai segnato 84,00.€ di spese e completato 3 attività\.$/,
    );
    expect(screen.getByText(/della settimana scorsa/, { selector: 'p' })).toHaveTextContent(
      /Spese: 12,00.€ in meno della settimana scorsa negli stessi giorni\./,
    );
  });

  it('lists only what waits for the owner, and settles a late to-do on the spot', async () => {
    const fetchMock = homeApi({
      'PUT /api/tasks/01937a00-0000-7000-8000-0000000000t1/completed': jsonResponse({}),
    });
    renderRoute('/');
    const card = (await screen.findByText('Tocca a te')).closest('[data-slot="card"]');
    const needs = within(card as HTMLElement);
    expect(needs.getByText('1 servizio non risponde')).toBeInTheDocument();
    expect(needs.getByRole('link', { name: 'Ripassa le schede' })).toHaveAttribute(
      'href',
      '/ripasso',
    );
    await userEvent.click(
      needs.getByRole('button', { name: 'Segna «Pagare la bolletta» come fatta' }),
    );
    await waitFor(() => {
      expect(
        findCall(fetchMock, 'PUT', '/api/tasks/01937a00-0000-7000-8000-0000000000t1/completed')
          ?.body,
      ).toEqual({ completed: true });
    });
  });

  it('says so when nothing waits', async () => {
    homeApi({
      'GET /api/home': jsonResponse({
        ...HOME,
        tasks: { overdue: [], today: [], tomorrow: [] },
        review: { new: 0, learning: 0, review: 0, total: 0 },
        homelab: { ...HOME.homelab, up: 3, down: [] },
      }),
    });
    renderRoute('/');
    expect(await screen.findByText('Tutto a posto: niente ti aspetta.')).toBeInTheDocument();
  });

  it('sums up how the watchlist is doing', async () => {
    const item = (symbol: string, changePercent: number | null) => ({
      symbol,
      name: symbol,
      exchange: 'MIL',
      currency: 'EUR',
      sortOrder: 0,
      quote:
        changePercent === null
          ? null
          : {
              symbol,
              price: 10,
              previousClose: 9,
              change: 1,
              changePercent,
              currency: 'EUR',
              marketState: 'closed',
              provider: 'yahoo',
              delayed: true,
              asOf: '2026-12-02T15:00:00.000Z',
              stale: false,
            },
    });
    homeApi({
      'GET /api/market/watchlist': jsonResponse({
        items: [item('A.MI', 2.1), item('BB.MI', -1), item('CCC.MI', 0.5), item('DDDD.MI', null)],
      }),
    });
    renderRoute('/');
    const story = (await screen.findByText('2 titoli su 3')).closest('p');
    expect(story).toHaveTextContent('2 titoli su 3 salgono. Il migliore è A.MI (+2,10%).');
  });

  it('hides the widgets turned off in the settings', async () => {
    homeApi({
      'GET /api/home': jsonResponse({
        ...HOME,
        widgets: HOME_WIDGET_IDS.map((id) => ({ id, visible: id !== 'onThisDay' })),
      }),
    });
    renderRoute('/');
    await screen.findAllByText('Verifica di reti');
    expect(screen.queryByText('Gita al lago')).not.toBeInTheDocument();
  });

  it('puts today’s tests and events at the top, and warns about tomorrow’s tests', async () => {
    // Whatever the time of the run: one event still to come, one already over.
    const [event] = HOME.agenda.today;
    if (!event) throw new Error('fixture without events');
    const hour = 60 * 60 * 1000;
    homeApi({
      'GET /api/home': jsonResponse({
        ...HOME,
        agenda: {
          ...HOME.agenda,
          today: [
            {
              ...event,
              start: new Date(Date.now() - hour).toISOString(),
              end: new Date(Date.now() + hour).toISOString(),
            },
            {
              ...event,
              key: 'past',
              title: 'Riunione finita',
              start: new Date(Date.now() - 3 * hour).toISOString(),
              end: new Date(Date.now() - 2 * hour).toISOString(),
            },
          ],
        },
        widgets: HOME_WIDGET_IDS.map((id) => ({ id, visible: id !== 'agenda' })),
      }),
    });
    renderRoute('/');
    const top = await screen.findByRole('region', { name: 'In evidenza oggi' });
    const test = within(top).getByRole('link', { name: /Verifica oggi/ });
    expect(test).toHaveTextContent('Storia · Verifica scritta');
    expect(test.getAttribute('href')).toMatch(
      new RegExp(`^/calendario\\?data=${today}&registro=\\d+$`),
    );
    // A light calendar colour gets dark text.
    const current = within(top).getByRole('link', { name: /Verifica di reti/ });
    expect(current).toHaveStyle({ color: '#000000' });
    // Once over it leaves the top of the page.
    expect(within(top).queryByText(/Riunione finita/)).not.toBeInTheDocument();
    expect(within(top).getByText(/Domani:/).parentElement).toHaveTextContent(
      'Informatica · Verifica scritta',
    );
    expect(within(top).queryByText(/Matematica/)).not.toBeInTheDocument();
  });

  it('lists register events in «Impegni» next to the calendar', async () => {
    homeApi();
    renderRoute('/');
    const widget = (await screen.findByText('Impegni')).closest('[data-slot="card"]');
    expect(widget).not.toBeNull();
    const card = within(widget as HTMLElement);
    expect(card.getByText('Storia · Verifica scritta')).toBeInTheDocument();
    expect(card.getAllByText('Registro · Verifica')).toHaveLength(2);
    expect(card.getByText('Matematica · Compiti')).toBeInTheDocument();
    // A line opens its own event in the calendar.
    expect(card.getByRole('link', { name: 'Verifica di reti' }).getAttribute('href')).toMatch(
      /^\/calendario\?data=\d{4}-\d{2}-\d{2}&evento=/,
    );
  });

  it('previews and saves a quick capture', async () => {
    const fetchMock = homeApi({
      'POST /api/home/capture': jsonResponse(
        {
          kind: 'task',
          id: '01937a00-0000-7000-8000-0000000000aa',
          message: 'To-do aggiunto per domani.',
          url: '/attivita',
        },
        201,
      ),
    });
    renderRoute('/');
    const input = await screen.findByRole('textbox', { name: /Scrivi un appunto/ });
    await userEvent.type(input, 't: domani compra il latte');
    expect(screen.getByText(/To-do «compra il latte», scadenza/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Salva' }));
    expect(await screen.findByText('To-do aggiunto per domani.')).toBeInTheDocument();
    expect(findCall(fetchMock, 'POST', '/api/home/capture')?.body).toEqual({
      text: 't: domani compra il latte',
    });
    expect(input).toHaveValue('');
  });

  it('ticks a habit from the Home', async () => {
    const fetchMock = homeApi({
      [`PUT /api/habits/1/days/${today}`]: jsonResponse(
        habit({ today: { date: today, count: 1, due: true, done: true } }),
      ),
    });
    renderRoute('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Segna «Bere acqua» come fatta' }),
    );
    await waitFor(() => {
      expect(findCall(fetchMock, 'PUT', `/api/habits/1/days/${today}`)?.body).toEqual({
        count: 1,
      });
    });
  });

  it('completes an overdue to-do', async () => {
    const fetchMock = homeApi({
      'PUT /api/tasks/01937a00-0000-7000-8000-0000000000t1/completed': jsonResponse({}),
    });
    renderRoute('/');
    await userEvent.click(await screen.findByRole('checkbox', { name: /Pagare la bolletta/ }));
    await waitFor(() => {
      expect(
        findCall(fetchMock, 'PUT', '/api/tasks/01937a00-0000-7000-8000-0000000000t1/completed')
          ?.body,
      ).toEqual({ completed: true });
    });
  });
});
