import { z } from 'zod';
import {
  addDays,
  APP_TIMEZONE,
  excludedSchoolDays,
  weekdayCode,
  timetableSchema,
  type Timetable,
  type timetableInputSchema,
} from '@qg/shared';
import type { DatabaseHandle } from '../../db/client';
import { getSetting, setSetting } from '../settings/repo';
import type { EventService } from './events';
import { wallTimeMs } from './recurrence';

type TimetableData = z.output<typeof timetableInputSchema>;
type Slot = Timetable['slots'][number];

const SETTING = 'calendar.timetable';
const storedSchema = z.object({
  timetable: timetableSchema.nullable(),
  /** Slot id → uid of the recurring event that holds its lessons. */
  events: z.record(z.string(), z.string()),
});
type Stored = z.infer<typeof storedSchema>;
const EMPTY: Stored = { timetable: null, events: {} };

export const LESSON_DESCRIPTION = 'Lezione dell’orario scolastico (Calendario → Orario scuola).';

function minutes(time: string): { hour: number; minute: number } {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return { hour, minute };
}

function instant(date: string, time: string): string {
  const { hour, minute } = minutes(time);
  return new Date(wallTimeMs(date, hour, minute, APP_TIMEZONE)).toISOString();
}

/** The first day of the period that falls on the slot's weekday (null if none). */
function firstDay(timetable: Pick<Timetable, 'startDate' | 'endDate'>, slot: Slot): string | null {
  for (let date = timetable.startDate, i = 0; i < 7; date = addDays(date, 1), i += 1) {
    if (date > timetable.endDate) return null;
    if (weekdayCode(date) === slot.weekday) return date;
  }
  return null;
}

/** Occurrence ids (the lesson's start instant) of the days off on the slot's weekday. */
function excludedIds(timetable: Timetable, slot: Slot): string[] {
  return excludedSchoolDays(timetable)
    .filter((day) => weekdayCode(day.date) === slot.weekday)
    .map((day) => instant(day.date, slot.start));
}

/**
 * The school timetable: one weekly recurring event per lesson (weekday + hours), from the first
 * to the last day of school, without national holidays and the breaks. Saving again rewrites the
 * same events, so a change of holidays reaches every lesson; lessons edited or deleted one by one
 * in the calendar keep their changes.
 */
export class TimetableService {
  constructor(
    private readonly database: DatabaseHandle,
    private readonly events: EventService,
    private readonly now: () => number,
  ) {}

  private stored(): Stored {
    return getSetting(this.database.db, SETTING, storedSchema, EMPTY);
  }

  get(): Timetable | null {
    return this.stored().timetable;
  }

  save(input: TimetableData): Timetable {
    const previous = this.stored();
    const timetable: Timetable = { ...input, updatedAt: new Date(this.now()).toISOString() };
    const events: Record<string, string> = {};

    this.database.sqlite.transaction(() => {
      for (const slot of timetable.slots) {
        const first = firstDay(timetable, slot);
        const uid = previous.events[slot.id];
        if (first === null) continue;
        const eventInput = {
          calendarId: timetable.calendarId,
          title: slot.title,
          description: LESSON_DESCRIPTION,
          location: slot.location,
          allDay: false,
          start: instant(first, slot.start),
          end: instant(first, slot.end),
          rrule: `FREQ=WEEKLY;BYDAY=${slot.weekday};UNTIL=${timetable.endDate.replaceAll('-', '')}`,
          reminders: [],
        };
        const add = excludedIds(timetable, slot);
        const oldSlot = previous.timetable?.slots.find((item) => item.id === slot.id);
        const drop = previous.timetable && oldSlot ? excludedIds(previous.timetable, oldSlot) : [];
        if (uid !== undefined && this.events.replaceSeries(uid, eventInput, { drop, add })) {
          events[slot.id] = uid;
        } else {
          events[slot.id] = this.events.create(eventInput, undefined, add).event.uid;
        }
      }
      // Lessons taken out of the timetable go to the calendar's trash.
      for (const [slotId, uid] of Object.entries(previous.events)) {
        if (events[slotId] === uid) continue;
        const row = this.events.findRow(uid);
        if (row?.deleted_at === null) this.events.delete(uid, 'all');
      }
      setSetting(this.database.db, SETTING, { timetable, events }, new Date(this.now()));
    })();
    return timetable;
  }

  /** Takes every lesson off the calendar (to the trash) and forgets the timetable. */
  remove(): void {
    const previous = this.stored();
    this.database.sqlite.transaction(() => {
      for (const uid of Object.values(previous.events)) {
        const row = this.events.findRow(uid);
        if (row?.deleted_at === null) this.events.delete(uid, 'all');
      }
      setSetting(this.database.db, SETTING, EMPTY, new Date(this.now()));
    })();
  }
}
