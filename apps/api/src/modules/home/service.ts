import { z } from 'zod';
import {
  addDays,
  bookmarkInputSchema,
  entryInputSchema,
  expenseInputSchema,
  FALLBACK_EXPENSE_CATEGORY,
  formatEuro,
  eventInputSchema,
  homeWidgetSchema,
  normalizeHomeWidgets,
  parseCapture,
  manualOrder,
  weekStart,
  taskInputSchema,
  type CaptureResult,
  type HomeData,
  type HomeWidget,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { AppError } from '../../lib/errors';
import { fromRomeWallTime, localDateOf } from '../../lib/time';
import type { BookmarkService } from '../bookmarks/service';
import type { CalendarService } from '../calendar/calendars';
import type { EventService } from '../calendar/events';
import type { CategoryService } from '../diary/categories';
import type { EntryService } from '../diary/entries';
import type { ExpenseService } from '../expenses/service';
import type { HabitService } from '../habits/service';
import type { ServiceMonitor } from '../homelab/monitor';
import type { ReviewService } from '../review/service';
import type { SchoolService } from '../school/service';
import type { HomeProfileService } from './profiles';
import { getSetting, setSetting } from '../settings/repo';
import { toTaskOccurrence, type TaskRow, type TaskService } from '../tasks/service';

const WIDGETS_KEY = 'home.widgets';
const NAME_KEY = 'home.userName';
/** Diary category of quick-capture entries (the first category if it was renamed). */
const CAPTURE_CATEGORY = 'Appunti';

const dayFormat = new Intl.DateTimeFormat('it-IT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

export interface HomeDeps {
  database: DatabaseHandle;
  entries: EntryService;
  categories: CategoryService;
  calendars: CalendarService;
  events: EventService;
  tasks: TaskService;
  habits: HabitService;
  review: ReviewService;
  bookmarks: BookmarkService;
  expenses: ExpenseService;
  homelab: ServiceMonitor;
  school: SchoolService;
  profiles: HomeProfileService;
  now: () => number;
}

/** Number of unread links listed in the "Da leggere" widget. */
const READING_WIDGET_ITEMS = 3;

/** "Oggi": one request with everything the Home shows, and the quick-capture field. */
export class HomeService {
  constructor(private readonly deps: HomeDeps) {}

  private today(): string {
    return localDateOf(this.deps.now());
  }

  widgets(): HomeWidget[] {
    return normalizeHomeWidgets(
      getSetting(this.deps.database.db, WIDGETS_KEY, z.array(homeWidgetSchema), []),
    );
  }

  setWidgets(widgets: HomeWidget[]): HomeWidget[] {
    const normalized = normalizeHomeWidgets(widgets);
    setSetting(this.deps.database.db, WIDGETS_KEY, normalized, new Date(this.deps.now()));
    return normalized;
  }

  userName(): string | null {
    return getSetting(this.deps.database.db, NAME_KEY, z.string().nullable(), null);
  }

  setUserName(name: string): string {
    setSetting(this.deps.database.db, NAME_KEY, name, new Date(this.deps.now()));
    return name;
  }

  home(sessionId: string): HomeData {
    const today = this.today();
    const tomorrow = addDays(today, 1);
    const startOf = (date: string) => fromRomeWallTime(date, 0, 0);
    const { events, tasks, habits, review, entries } = this.deps;

    const agendaEvents = events.occurrences(today, addDays(today, 2));
    const startsOn = (start: string, allDay: boolean, end: string, date: string) => {
      if (allDay) return start <= date && end > date;
      const from = startOf(date);
      const to = startOf(addDays(date, 1));
      return Date.parse(start) < to && Date.parse(end) > from;
    };
    const openTasks = (from: number, to: number) =>
      tasks.dueBetween(from, to, { includeCompleted: false });
    // Same order as the «Attività» page, rows moved by hand included.
    const listed = (rows: TaskRow[]) => manualOrder(rows).map(toTaskOccurrence);

    return {
      userName: this.userName(),
      date: today,
      agenda: {
        today: agendaEvents.filter((event) =>
          startsOn(event.start, event.allDay, event.end, today),
        ),
        tomorrow: agendaEvents.filter((event) =>
          startsOn(event.start, event.allDay, event.end, tomorrow),
        ),
        schoolToday: this.deps.school.events(today, tomorrow),
        schoolTomorrow: this.deps.school.events(tomorrow, addDays(today, 2)),
        calendarColors: Object.fromEntries(
          this.deps.calendars.list().map((calendar) => [String(calendar.id), calendar.color]),
        ),
      },
      tasks: {
        // Due before today, or earlier today at a time already gone.
        overdue: listed(
          openTasks(0, startOf(today)).concat(
            openTasks(startOf(today), this.deps.now()).filter((task) => task.due_at !== null),
          ),
        ),
        today: listed(
          openTasks(startOf(today), startOf(tomorrow)).filter(
            (task) => task.due_at === null || task.due_at >= this.deps.now(),
          ),
        ),
        tomorrow: listed(openTasks(startOf(tomorrow), startOf(addDays(today, 2)))),
      },
      habits: habits.dueToday(),
      week: {
        ...this.deps.expenses.weekSummary(),
        tasksDone: tasks.completedSince(startOf(weekStart(today))),
      },
      review: review.counts(),
      onThisDay: entries.onThisDay(today, sessionId),
      expenses: {
        ...this.deps.expenses.homeSummary(),
        categories: this.deps.expenses.categories(),
      },
      homelab: this.deps.homelab.summary(),
      reading: this.deps.bookmarks.unread(READING_WIDGET_ITEMS),
      widgets: this.widgets(),
      profiles: this.deps.profiles.list(),
    };
  }

  /**
   * Creates a diary entry, a to-do, an event, a bookmark or an expense from one line (see
   * parseCapture). Used by the Home and by POST /api/capture with a personal token (no session:
   * `sessionId` is then empty, which only matters for private entries, never created here).
   */
  async capture(text: string, sessionId: string): Promise<CaptureResult> {
    const now = this.deps.now();
    const today = this.today();
    const parsed = parseCapture(text, today, {
      expenseCategories: this.deps.expenses.categories(),
    });
    const when = (date: string) => {
      if (date === today) return 'oggi';
      if (date === addDays(today, 1)) return 'domani';
      if (date === addDays(today, -1)) return 'ieri';
      return dayFormat.format(new Date(`${date}T00:00:00Z`));
    };

    switch (parsed.kind) {
      case 'invalid':
        throw new AppError(400, 'BAD_REQUEST', parsed.message);
      case 'bookmark': {
        const input = bookmarkInputSchema.safeParse({ url: parsed.url, tags: parsed.tags });
        if (!input.success) {
          throw new AppError(
            400,
            'BAD_REQUEST',
            input.error.issues[0]?.message ?? 'Link non valido.',
          );
        }
        const bookmark = await this.deps.bookmarks.create(input.data);
        return {
          kind: 'bookmark',
          id: String(bookmark.id),
          message: `Link salvato da leggere: «${bookmark.title}».`,
          url: '/segnalibri',
        };
      }
      case 'expense': {
        const expense = this.deps.expenses.create(
          expenseInputSchema.parse({
            amountCents: parsed.amountCents,
            category: parsed.category ?? FALLBACK_EXPENSE_CATEGORY,
            note: parsed.note,
            date: parsed.date,
          }),
        );
        return {
          kind: 'expense',
          id: String(expense.id),
          message: `Spesa di ${formatEuro(expense.amountCents)} in «${expense.category}», ${when(expense.date)}.`,
          url: `/spese?mese=${expense.date.slice(0, 7)}`,
        };
      }
      case 'entry': {
        const categories = this.deps.categories.list();
        const category =
          this.deps.categories.findByName(CAPTURE_CATEGORY) ?? categories.at(0) ?? null;
        if (!category) {
          throw new AppError(400, 'BAD_REQUEST', 'Crea prima una categoria del diario.');
        }
        const entry = this.deps.entries.create(
          entryInputSchema.parse({
            title: null,
            body: parsed.body,
            occurredAt: new Date(now).toISOString(),
            categoryId: category.id,
            important: false,
            pinned: false,
            review: false,
            private: false,
            tags: [],
          }),
          sessionId,
        );
        return {
          kind: 'entry',
          id: entry.id,
          message: `Voce salvata nel diario («${category.name}»).`,
          url: `/diario/${entry.id}`,
        };
      }
      case 'task': {
        const dueAt =
          parsed.dueDate !== null && parsed.dueTime !== null
            ? new Date(fromRomeWallTime(parsed.dueDate, ...hoursAndMinutes(parsed.dueTime)))
            : null;
        const task = this.deps.tasks.create(
          taskInputSchema.parse({
            title: parsed.title,
            notes: '',
            dueDate: dueAt === null ? parsed.dueDate : null,
            dueAt: dueAt?.toISOString() ?? null,
            priority: 0,
            project: null,
            reminders: [],
            parentUid: null,
          }),
        );
        const due =
          parsed.dueDate === null
            ? ''
            : ` per ${when(parsed.dueDate)}${parsed.dueTime === null ? '' : ` alle ${parsed.dueTime}`}`;
        return { kind: 'task', id: task.uid, message: `To-do aggiunta${due}.`, url: '/attivita' };
      }
      case 'event': {
        const calendar = this.deps.calendars.list().at(0);
        if (!calendar) throw new AppError(400, 'BAD_REQUEST', 'Crea prima un calendario.');
        const allDay = parsed.startTime === null;
        const input = eventInputSchema.parse({
          calendarId: calendar.id,
          title: parsed.title,
          description: '',
          location: '',
          allDay,
          start: allDay
            ? parsed.date
            : new Date(
                fromRomeWallTime(parsed.date, ...hoursAndMinutes(parsed.startTime ?? '00:00')),
              ).toISOString(),
          end: allDay
            ? addDays(parsed.date, 1)
            : new Date(
                fromRomeWallTime(parsed.date, ...hoursAndMinutes(parsed.endTime ?? '23:59')),
              ).toISOString(),
          rrule: null,
          reminders: [],
        });
        const event = this.deps.events.create(input);
        const time = allDay ? ' (tutto il giorno)' : ` alle ${parsed.startTime ?? ''}`;
        return {
          kind: 'event',
          id: event.event.uid,
          message: `Evento aggiunto in «${calendar.name}» per ${when(parsed.date)}${time}.`,
          url: `/calendario?data=${parsed.date}`,
        };
      }
    }
  }
}

function hoursAndMinutes(time: string): [number, number] {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return [hours, minutes];
}
