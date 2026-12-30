import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import {
  addDays,
  APP_TIMEZONE,
  FACT_TOPIC_LABELS,
  SCREEN_WIDGET_IDS,
  formatEuro,
  formatWorkMinutes,
  screenCalendarSchema,
  screenSchema,
  weekStart,
  WORD_LANGUAGE_LABELS,
  type HomeData,
  type HomeWidgetId,
  type Screen,
  type ScreenCalendar,
  type ScreenCard,
  type ScreenEvent,
  type ScreenLine,
  type Service,
} from '@qg/shared';
import { AppError } from '../../lib/errors';
import { fromRomeWallTime, localDateOf } from '../../lib/time';
import type { CalendarService } from '../calendar/calendars';
import type { EventService } from '../calendar/events';
import type { CuriosityService } from '../curiosities/service';
import type { ServiceMonitor } from '../homelab/monitor';
import type { MarketService } from '../market/service';
import type { SchoolService } from '../school/service';
import type { WalletService } from '../wallet/service';
import type { WorkService } from '../work/service';
import type { HomeProfileService } from './profiles';
import type { HomeService } from './service';
import type { WeatherPlaceService } from './weather-places';

const MAX_LINES = 5;
/** Services are one short line each: more of them fit. */
const MAX_SERVICE_LINES = 8;
/** Any month with the days around it (six weeks), and at least two weeks after today. */
const CALENDAR_DAYS = 56;

const timeFormat = new Intl.DateTimeFormat('it-IT', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: APP_TIMEZONE,
});
const dayFormat = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
  timeZone: APP_TIMEZONE,
});
const numberFormat = new Intl.NumberFormat('it-IT', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const line = (text: string, extra: Partial<ScreenLine> = {}): ScreenLine => ({
  label: null,
  text,
  value: null,
  tone: 'normal',
  detail: null,
  status: null,
  ...extra,
});
const nothing = (text: string) => [line(text, { tone: 'muted' })];

export interface ScreenDeps {
  home: HomeService;
  calendars: Pick<CalendarService, 'list'>;
  events: Pick<EventService, 'occurrences'>;
  school: Pick<SchoolService, 'events'>;
  profiles: HomeProfileService;
  weather: WeatherPlaceService;
  homelab: Pick<ServiceMonitor, 'list'>;
  market: MarketService;
  work: WorkService;
  wallet: WalletService;
  curiosities: Pick<CuriosityService, 'home'>;
  now: () => number;
}

/** Turns the boxes of a profile into plain lines of text for a screen nobody is logged in on. */
export class ScreenService {
  constructor(private readonly deps: ScreenDeps) {}

  /** The boxes the link's profile shows. */
  private chosen(secret: string): HomeWidgetId[] {
    const profile = this.deps.profiles.byLink(secret);
    // Not a 401: the page would take it for an expired login.
    if (!profile) throw new AppError(404, 'NOT_FOUND', 'Questo link non è valido o è stato tolto.');
    return profile.widgets
      .filter((widget) => widget.visible && SCREEN_WIDGET_IDS.includes(widget.id))
      .map((widget) => widget.id);
  }

  calendar(secret: string): ScreenCalendar {
    if (!this.chosen(secret).includes('agenda')) return { days: null };
    const from = weekStart(`${localDateOf(this.deps.now()).slice(0, 7)}-01`);
    const to = addDays(from, CALENDAR_DAYS);
    const colors = new Map(this.deps.calendars.list().map(({ id, color }) => [id, color]));
    const items = [
      ...this.deps.events
        .occurrences(from, to)
        .map((event) => ({ ...event, color: colors.get(event.calendarId) ?? null })),
      ...this.deps.school
        .events(from, to)
        .map((event) => ({ ...event, title: schoolTitle(event), color: null })),
    ].map(({ title, allDay, start, end, color }) => ({
      title,
      color,
      allDay,
      start: allDay ? fromRomeWallTime(start, 0, 0) : Date.parse(start),
      end: allDay ? fromRomeWallTime(end, 0, 0) : Date.parse(end),
    }));

    const days = Array.from({ length: CALENDAR_DAYS }, (_, index) => {
      const date = addDays(from, index);
      const midnight = fromRomeWallTime(date, 0, 0);
      const next = fromRomeWallTime(addDays(date, 1), 0, 0);
      const events = items
        // The start counts too: an event may have no length.
        .filter((item) => item.start < next && (item.end > midnight || item.start === midnight))
        .sort((a, b) => dayOrder(a, midnight) - dayOrder(b, midnight) || a.start - b.start)
        .map(({ title, allDay, start, end, color }): ScreenEvent => ({
          title,
          time: allDay || start < midnight ? null : timeFormat.format(new Date(start)),
          end: new Date(end).toISOString(),
          color,
        }));
      return { date, events };
    });
    return { days: days.filter(({ events }) => events.length > 0) };
  }

  async screen(secret: string): Promise<Screen> {
    const ids = this.chosen(secret);
    // No session: private diary entries stay locked (and the diary is never shown anyway).
    const home = this.deps.home.home('');
    const [weather, ...cards] = await Promise.all([
      ids.includes('weather') ? this.deps.weather.home().catch(() => null) : null,
      ...ids.filter((id) => id !== 'weather').map((id) => this.card(id, home, ids)),
    ]);
    return { weather, cards: cards.filter((card) => card !== null) };
  }

  private async card(
    id: HomeWidgetId,
    home: HomeData,
    chosen: readonly HomeWidgetId[],
  ): Promise<ScreenCard | null> {
    const content = await this.content(id, home, chosen).catch(() => ({
      title: TITLES[id] ?? '',
      lines: nothing('Non disponibile in questo momento.'),
    }));
    if (!content) return null;
    const { title, lines } = content;
    const max = id === 'homelab' ? MAX_SERVICE_LINES : MAX_LINES;
    const shown = lines.length > max ? lines.slice(0, max - 1) : lines;
    return { id, title, lines: shown, more: lines.length - shown.length };
  }

  private async content(
    id: HomeWidgetId,
    home: HomeData,
    chosen: readonly HomeWidgetId[],
  ): Promise<{ title: string; lines: ScreenLine[] } | null> {
    const title = TITLES[id];
    if (title === undefined) return null;
    switch (id) {
      case 'week':
        return this.week(title, home, chosen);
      case 'needs':
        return this.needs(title, home, chosen);
      case 'agenda':
        return { title, lines: this.agenda(home) };
      case 'tasks': {
        const { overdue, today, tomorrow } = home.tasks;
        const lines = [
          ...overdue.map((task) => line(task.title, { label: 'Scaduta', tone: 'bad' })),
          ...today.map((task) =>
            line(task.title, {
              label: task.allDay ? 'Oggi' : timeFormat.format(new Date(task.start)),
            }),
          ),
          ...tomorrow.map((task) => line(task.title, { label: 'Domani', tone: 'muted' })),
        ];
        return { title, lines: lines.length > 0 ? lines : nothing('Niente in scadenza.') };
      }
      case 'habits': {
        const lines = home.habits.map((habit) => {
          const done = habit.periodCount >= habit.target;
          return line(habit.name, {
            value: done ? 'fatto' : `${String(habit.periodCount)}/${String(habit.target)}`,
            tone: done ? 'good' : 'normal',
          });
        });
        return { title, lines: lines.length > 0 ? lines : nothing('Nessuna abitudine per oggi.') };
      }
      case 'review': {
        const { total } = home.review;
        return {
          title,
          lines:
            total === 0
              ? nothing('Tutto ripassato.')
              : [line(total === 1 ? '1 scheda' : `${String(total)} schede`)],
        };
      }
      case 'markets': {
        const lines = this.deps.market.watchlist().map(({ name, quote, currency }) => {
          const change = quote?.changePercent ?? null;
          const price = quote?.price ?? null;
          return line(name, {
            label: price === null ? null : `${numberFormat.format(price)} ${currency}`,
            value:
              change === null ? '—' : `${change > 0 ? '+' : ''}${numberFormat.format(change)}%`,
            tone: change === null || change === 0 ? 'normal' : change > 0 ? 'good' : 'bad',
          });
        });
        return { title, lines: lines.length > 0 ? lines : nothing('La lista è vuota.') };
      }
      case 'work': {
        if (!this.deps.work.status().configured) return null;
        const data = await this.deps.work.summary();
        const { minutes } = data.yesterday;
        return {
          title,
          lines: [
            line('Questo mese', { value: `${formatWorkMinutes(data.totalMinutes)} h` }),
            line('Ieri', {
              value: minutes === null ? 'riposo' : `${formatWorkMinutes(minutes)} h`,
            }),
          ],
        };
      }
      case 'expenses':
        return {
          title,
          lines: [line('Questo mese', { value: formatEuro(home.expenses.totalCents) })],
        };
      case 'wallet': {
        if (!this.deps.wallet.status().configured) return null;
        const data = await this.deps.wallet.summary();
        return {
          title,
          lines: [
            line('Totale', { value: formatEuro(data.totalEurCents) }),
            line('Uscite del mese', { value: formatEuro(data.expenseCents) }),
          ],
        };
      }
      case 'homelab': {
        const services = this.deps.homelab.list();
        if (services.length === 0) return { title, lines: nothing('Nessun servizio da seguire.') };
        const up = services.filter((service) => service.status === 'up').length;
        // The ones in trouble first, so they never end up among the lines left out.
        const lines = [...services]
          .sort((a, b) => SERVICE_ORDER[a.status] - SERVICE_ORDER[b.status])
          .map((service) => line(service.name, SERVICE_LINES[service.status]));
        return { title: `${title} · ${String(up)}/${String(services.length)} attivi`, lines };
      }
      case 'reading': {
        const lines = home.reading.latest.map((item) => line(item.title));
        return { title, lines: lines.length > 0 ? lines : nothing('Niente da leggere.') };
      }
      case 'curiosities': {
        const { fact, words } = this.deps.curiosities.home();
        const lines = [
          ...(fact
            ? [line(fact.title, { label: FACT_TOPIC_LABELS[fact.topic], detail: fact.text })]
            : []),
          ...words.map((item) =>
            line(
              `${item.reading ? `${item.word} (${item.reading})` : item.word}: ${item.meaning}`,
              {
                label: WORD_LANGUAGE_LABELS[item.language],
                detail: item.example,
              },
            ),
          ),
        ];
        return lines.length > 0 ? { title, lines } : null;
      }
      default:
        return null;
    }
  }

  /**
   * This and `needs` gather what other boxes tell: only the ones chosen for this screen count, so
   * neither shows money, hours or to-dos that the owner left out. Without any, no box.
   */
  private async week(title: string, home: HomeData, chosen: readonly HomeWidgetId[]) {
    const lines: ScreenLine[] = [];
    if (chosen.includes('work') && this.deps.work.status().configured) {
      const work = await this.deps.work.summary().catch(() => null);
      if (work) {
        lines.push(line('Ore di lavoro', { value: `${formatWorkMinutes(work.week.minutes)} h` }));
      }
    }
    if (chosen.includes('expenses')) {
      lines.push(line('Spese', { value: formatEuro(home.week.expensesCents) }));
    }
    if (chosen.includes('tasks')) {
      lines.push(line('Attività completate', { value: String(home.week.tasksDone) }));
    }
    return lines.length > 0 ? { title, lines } : null;
  }

  private needs(title: string, home: HomeData, chosen: readonly HomeWidgetId[]) {
    if (!(['homelab', 'tasks', 'review'] as const).some((id) => chosen.includes(id))) return null;
    const { total } = home.review;
    const lines = [
      ...(chosen.includes('homelab')
        ? home.homelab.down.map((name) => line(name, { label: 'Non risponde', status: 'down' }))
        : []),
      ...(chosen.includes('tasks')
        ? home.tasks.overdue.map((task) => line(task.title, { label: 'Scaduta', tone: 'bad' }))
        : []),
      ...(chosen.includes('review') && total > 0
        ? [line(total === 1 ? '1 scheda da ripassare' : `${String(total)} schede da ripassare`)]
        : []),
    ];
    return { title, lines: lines.length > 0 ? lines : nothing('Tutto a posto.') };
  }

  /** Today's events still to come and tomorrow's, with the school register's ones. */
  private agenda(home: HomeData): ScreenLine[] {
    const now = this.deps.now();
    const { today, tomorrow, schoolToday, schoolTomorrow } = home.agenda;
    const day = (
      items: { title: string; allDay: boolean; start: string; end: string }[],
      name: string,
    ) =>
      items
        .filter((item) => item.allDay || Date.parse(item.end) > now)
        .sort(
          (a, b) =>
            (a.allDay ? 0 : Date.parse(a.start)) - (b.allDay ? 0 : Date.parse(b.start)) ||
            a.title.localeCompare(b.title, 'it-IT'),
        )
        .map((item) => {
          const time = item.allDay ? null : timeFormat.format(new Date(item.start));
          return line(item.title, {
            label: time === null ? name : `${name} ${time}`,
            tone: name === 'Oggi' ? 'normal' : 'muted',
          });
        });
    const school = (items: HomeData['agenda']['schoolToday']) =>
      items.map((item) => ({
        ...item,
        title: schoolTitle(item),
      }));
    const lines = [
      ...day([...today, ...school(schoolToday)], 'Oggi'),
      ...day([...tomorrow, ...school(schoolTomorrow)], 'Domani'),
    ];
    const until = dayFormat.format(new Date(`${addDays(home.date, 1)}T12:00:00Z`));
    return lines.length > 0 ? lines : nothing(`Nessun impegno fino al ${until}.`);
  }
}

/** Whole days first, then by the time they start. */
const dayOrder = (item: { allDay: boolean; start: number }, midnight: number) =>
  item.allDay ? -1 : Math.max(item.start - midnight, 0);

const schoolTitle = ({ title, subject }: { title: string; subject: string | null }) =>
  subject && !title.toLowerCase().includes(subject.toLowerCase()) ? `${subject} · ${title}` : title;

const SERVICE_ORDER: Record<Service['status'], number> = { down: 0, unknown: 1, up: 2 };
const SERVICE_LINES: Record<Service['status'], Partial<ScreenLine>> = {
  down: { value: 'fermo', tone: 'bad', status: 'down' },
  unknown: { value: 'da controllare', tone: 'muted', status: 'unknown' },
  // The green dot says it.
  up: { status: 'up' },
};

const TITLES: Partial<Record<HomeWidgetId, string>> = {
  week: 'La tua settimana',
  needs: 'Tocca a te',
  agenda: 'Impegni',
  tasks: 'To-do',
  habits: 'Abitudini',
  review: 'Da ripassare',
  markets: 'Mercati',
  work: 'Ore di lavoro',
  expenses: 'Spese',
  wallet: 'Conti',
  homelab: 'Homelab',
  reading: 'Da leggere',
  curiosities: 'Curiosità e parole',
};

const secretOf = (authorization: string | undefined) =>
  /^Bearer\s+(\S+)$/i.exec(authorization ?? '')?.[1] ?? '';

/**
 * `GET /api/screen` with the link's secret in `Authorization: Bearer …`. The page keeps it in the
 * address after `#`, which browsers never send, so it stays out of every log.
 */
export const screenRoutes: FastifyPluginAsyncZod<{ screen: ScreenService }> = async (
  app,
  { screen },
) => {
  const config = {
    public: true,
    bearerAuth: true,
    rateLimit: { max: 60, timeWindow: '1 minute' },
  };
  app.get('/', { config, schema: { response: { 200: screenSchema } } }, async (request) =>
    screen.screen(secretOf(request.headers.authorization)),
  );
  app.get(
    '/calendar',
    { config, schema: { response: { 200: screenCalendarSchema } } },
    async (request) => screen.calendar(secretOf(request.headers.authorization)),
  );
};
