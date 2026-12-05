import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import {
  APP_LOCALE,
  APP_TIMEZONE,
  BRIEFING_LATEST_HOUR,
  DEFAULT_BRIEFING_SETTINGS,
  briefingSettingsSchema,
  formatWorkMinutes,
  isoWeekday,
  type BriefingPreview,
  type BriefingSection,
  type BriefingSettings,
  type BriefingState,
  type BriefingTestResult,
  type EventOccurrence,
  type TaskOccurrence,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import type { WeatherClient } from '../../integrations/weather/open-meteo';
import { isoInRome, localDateOf } from '../../lib/time';
import type { HomeService } from '../home/service';
import type { PortfolioService } from '../market/portfolio';
import type { NotificationService } from '../notifications/service';
import { getSetting, setSetting } from '../settings/repo';
import type { WorkService } from '../work/service';

const SETTINGS_KEY = 'briefing.settings';
const LAST_SENT_KEY = 'briefing.lastSent';
/** Items named in a line before "e altri N". */
const NAMED_ITEMS = 3;

export interface BriefingDeps {
  database: DatabaseHandle;
  notifications: NotificationService;
  home: HomeService;
  weather: WeatherClient;
  work: WorkService;
  portfolio: PortfolioService;
  log: FastifyBaseLogger;
  now: () => number;
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function list(names: string[]): string {
  const shown = names.slice(0, NAMED_ITEMS).join(', ');
  const rest = names.length - NAMED_ITEMS;
  return rest > 0 ? `${shown} e altri ${String(rest)}` : shown;
}

const euro = new Intl.NumberFormat(APP_LOCALE, {
  style: 'currency',
  currency: 'EUR',
  signDisplay: 'always',
});
const percent = new Intl.NumberFormat(APP_LOCALE, {
  style: 'percent',
  maximumFractionDigits: 1,
  signDisplay: 'always',
});
const temperature = new Intl.NumberFormat(APP_LOCALE, { maximumFractionDigits: 0 });

/**
 * The morning summary: one notification at the chosen time (Italian), on the chosen weekdays,
 * on every channel (Web Push and ntfy). If the server was off at that time it goes out as soon
 * as it is back, but only until BRIEFING_LATEST_HOUR (or an hour after a later time), and never
 * twice the same day. Each section can be turned off; an empty one is left out.
 */
export class BriefingService {
  constructor(private readonly deps: BriefingDeps) {}

  settings(): BriefingSettings {
    return getSetting(
      this.deps.database.db,
      SETTINGS_KEY,
      briefingSettingsSchema,
      DEFAULT_BRIEFING_SETTINGS,
    );
  }

  state(): BriefingState {
    return {
      settings: this.settings(),
      lastSentDate: getSetting(this.deps.database.db, LAST_SENT_KEY, z.string().nullable(), null),
      hasChannels: this.deps.notifications.hasChannels(),
    };
  }

  update(settings: BriefingSettings): BriefingState {
    const normalized = {
      ...settings,
      days: [...settings.days].sort((a, b) => a - b),
    };
    setSetting(this.deps.database.db, SETTINGS_KEY, normalized, new Date(this.deps.now()));
    return this.state();
  }

  /** Called every minute: sends today's summary when it is due. */
  async tick(): Promise<boolean> {
    const settings = this.settings();
    if (!settings.enabled) return false;
    const now = this.deps.now();
    const today = localDateOf(now);
    if (!settings.days.includes(isoWeekday(today))) return false;
    const lastSent = getSetting(this.deps.database.db, LAST_SENT_KEY, z.string().nullable(), null);
    if (lastSent === today) return false;
    const current = minutesOf(isoInRome(now).slice(11, 16));
    const from = minutesOf(settings.time);
    const until = Math.max(BRIEFING_LATEST_HOUR * 60, from + 60);
    if (current < from || current >= until) return false;
    if (!this.deps.notifications.hasChannels()) return false;
    // Marked first: a slow or failing send is never repeated in a loop.
    setSetting(this.deps.database.db, LAST_SENT_KEY, today, new Date(now));
    const preview = await this.preview();
    const report = await this.deps.notifications.send(this.notification(preview));
    if (report.error)
      this.deps.log.warn({ error: report.error }, 'morning summary not delivered everywhere');
    return true;
  }

  /** Sends the summary now (button «Invia ora una prova»); today's automatic one still goes. */
  async test(): Promise<BriefingTestResult> {
    const preview = await this.preview();
    const delivery = await this.deps.notifications.send(this.notification(preview));
    return { preview, delivery };
  }

  private notification(preview: BriefingPreview) {
    return { title: preview.title, body: preview.body, url: '/', tag: 'qg-briefing' };
  }

  async preview(): Promise<BriefingPreview> {
    const settings = this.settings();
    const now = this.deps.now();
    const lines: BriefingPreview['lines'] = [];
    const home = this.deps.home.home('');
    for (const section of settings.sections) {
      const text = await this.section(section, home).catch((error: unknown) => {
        this.deps.log.warn({ err: error, section }, 'morning summary section failed');
        return null;
      });
      if (text) lines.push({ section, text });
    }
    const day = new Intl.DateTimeFormat(APP_LOCALE, {
      timeZone: APP_TIMEZONE,
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(now);
    return {
      title: `Buongiorno! ${day.charAt(0).toUpperCase()}${day.slice(1)}`,
      body:
        lines.length > 0 ? lines.map((line) => line.text).join('\n') : 'Niente in programma oggi.',
      lines,
    };
  }

  private async section(
    section: BriefingSection,
    home: ReturnType<HomeService['home']>,
  ): Promise<string | null> {
    switch (section) {
      case 'weather': {
        const weather = await this.deps.weather.current();
        const today = weather.days[0];
        if (!today) return null;
        const rain =
          today.precipitationProbability !== null && today.precipitationProbability >= 20
            ? `, pioggia ${String(today.precipitationProbability)}%`
            : '';
        return `🌤️ ${weather.location}: ${temperature.format(today.min)}–${temperature.format(today.max)} °C${rain}`;
      }
      case 'agenda': {
        const events = home.agenda.today;
        if (events.length === 0) return null;
        const label = (event: EventOccurrence) =>
          event.allDay
            ? event.title
            : `${isoInRome(Date.parse(event.start)).slice(11, 16)} ${event.title}`;
        return `📅 ${events.length === 1 ? '1 impegno' : `${String(events.length)} impegni`}: ${list(events.map(label))}`;
      }
      case 'tasks': {
        const { overdue, today } = home.tasks;
        if (overdue.length === 0 && today.length === 0) return null;
        const names = (tasks: TaskOccurrence[]) => tasks.map((task) => task.title);
        const parts: string[] = [];
        if (today.length > 0) parts.push(`${String(today.length)} per oggi`);
        if (overdue.length > 0) parts.push(`${String(overdue.length)} scaduti`);
        return `✅ To-do ${parts.join(', ')}: ${list(names(overdue).concat(names(today)))}`;
      }
      case 'habits': {
        const open = home.habits.filter((habit) => !habit.today.done);
        if (open.length === 0) return null;
        return `🔁 Abitudini da segnare: ${list(open.map((habit) => habit.name))}`;
      }
      case 'review': {
        const total = home.review.total;
        if (total === 0) return null;
        return `🧠 ${total === 1 ? '1 carta' : `${String(total)} carte`} da ripassare`;
      }
      case 'work': {
        if (!this.deps.work.status().configured) return null;
        const summary = await this.deps.work.summary();
        const yesterday =
          summary.yesterday.minutes === null
            ? 'ieri riposo'
            : `ieri ${formatWorkMinutes(summary.yesterday.minutes)} h`;
        const month = new Intl.DateTimeFormat(APP_LOCALE, {
          month: 'long',
          timeZone: 'UTC',
        }).format(Date.parse(`${summary.month}-01T00:00:00Z`));
        const days = summary.daysWorked === 1 ? '1 giorno' : `${String(summary.daysWorked)} giorni`;
        return `💼 Lavoro: ${yesterday} · ${month} ${formatWorkMinutes(summary.totalMinutes)} h (${days})`;
      }
      case 'markets': {
        const portfolio = await this.deps.portfolio.portfolio();
        if (portfolio.positions.length === 0) return null;
        const change = Number(portfolio.totals.dayChangeEur);
        const value = Number(portfolio.totals.marketValueEur);
        const base = value - change;
        const share = base > 0 ? ` (${percent.format(change / base)})` : '';
        return `📈 Portafoglio ${euro.format(change)}${share} rispetto alla chiusura precedente`;
      }
    }
  }
}
