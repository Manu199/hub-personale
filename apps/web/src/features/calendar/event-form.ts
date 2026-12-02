import {
  buildRecurrence,
  parseRecurrence,
  type EventOccurrence,
  type CalendarEvent,
  type RecurrenceSpec,
} from '@qg/shared';
import { fromRomeInputValue, toRomeInputValue } from '@/lib/rome-time';

/** "2026-12-07" + n days (calendar arithmetic, no time zones involved). */
export function addDaysToDate(date: string, days: number): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export type RecurrenceState =
  | { mode: 'none' }
  | { mode: 'spec'; spec: RecurrenceSpec }
  /** A rule the form cannot edit (e.g. from a future CalDAV import): kept as it is. */
  | { mode: 'custom'; rrule: string };

export interface EventFormValues {
  calendarId: number;
  title: string;
  description: string;
  location: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  /** Inclusive for all-day events (what people expect to read). */
  endDate: string;
  endTime: string;
  recurrence: RecurrenceState;
  reminders: number[];
}

type Timed = Pick<EventOccurrence, 'allDay' | 'start' | 'end'>;

/** Splits API timing into the form's date and time fields (Italian time). */
export function timingToForm(timing: Timed) {
  if (timing.allDay) {
    return {
      allDay: true,
      startDate: timing.start,
      startTime: '09:00',
      endDate: addDaysToDate(timing.end, -1),
      endTime: '10:00',
    };
  }
  const start = toRomeInputValue(timing.start);
  const end = toRomeInputValue(timing.end);
  return {
    allDay: false,
    startDate: start.slice(0, 10),
    startTime: start.slice(11),
    endDate: end.slice(0, 10),
    endTime: end.slice(11),
  };
}

export function recurrenceToForm(rrule: string | null, startDate: string): RecurrenceState {
  if (rrule === null) return { mode: 'none' };
  const spec = parseRecurrence(rrule, startDate);
  return spec ? { mode: 'spec', spec } : { mode: 'custom', rrule };
}

/** Form values for editing an occurrence (or a single event) of a series. */
export function formFromEvent(
  event: CalendarEvent,
  occurrence: EventOccurrence | null,
): EventFormValues {
  const source = occurrence ?? event;
  const timing = timingToForm(source);
  return {
    calendarId: event.calendarId,
    title: source.title,
    description: source.description,
    location: source.location,
    ...timing,
    recurrence: recurrenceToForm(event.rrule, timing.startDate),
    reminders: source.reminders,
  };
}

/** Form values for a new event in the given slot. */
export function newEventForm(
  calendarId: number,
  slot: { allDay: boolean; start: string; end: string },
): EventFormValues {
  return {
    calendarId,
    title: '',
    description: '',
    location: '',
    ...timingToForm(slot),
    recurrence: { mode: 'none' },
    reminders: slot.allDay ? [] : [10],
  };
}

export class FormProblem extends Error {}

/** Converts the form into the API's timing and rule; throws FormProblem with an Italian message. */
export function formToApi(values: EventFormValues): {
  allDay: boolean;
  start: string;
  end: string;
  rrule: string | null;
} {
  let start: string;
  let end: string;
  if (values.allDay) {
    if (values.endDate < values.startDate) {
      throw new FormProblem('La data di fine deve essere uguale o successiva all’inizio.');
    }
    start = values.startDate;
    end = addDaysToDate(values.endDate, 1);
  } else {
    const startIso = fromRomeInputValue(`${values.startDate}T${values.startTime}`);
    const endIso = fromRomeInputValue(`${values.endDate}T${values.endTime}`);
    if (startIso === null || endIso === null) throw new FormProblem('Completa data e ora.');
    if (endIso < startIso) throw new FormProblem('La fine deve essere dopo l’inizio.');
    start = startIso;
    end = endIso;
  }
  const { recurrence } = values;
  let rrule: string | null = null;
  if (recurrence.mode === 'custom') rrule = recurrence.rrule;
  if (recurrence.mode === 'spec') {
    if (recurrence.spec.end.kind === 'until' && recurrence.spec.end.date < values.startDate) {
      throw new FormProblem('La ripetizione deve finire dopo l’inizio dell’evento.');
    }
    rrule = buildRecurrence(recurrence.spec, values.startDate);
  }
  return { allDay: values.allDay, start, end, rrule };
}

// --- Reminders ------------------------------------------------------------------------------

export const TIMED_REMINDERS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
export const ALL_DAY_REMINDERS = [0, 1440, 2880, 10080];

/** "10 minuti prima", "Il giorno prima alle 9:00"… */
export function reminderLabel(minutes: number, allDay: boolean): string {
  if (allDay) {
    // Minutes from the event day's midnight at which the reminder fires (09:00 − offset).
    const at = 9 * 60 - minutes;
    const dayOffset = Math.floor(at / 1440);
    const ofDay = at - dayOffset * 1440;
    const time = `${String(Math.floor(ofDay / 60))}:${String(ofDay % 60).padStart(2, '0')}`;
    const daysBefore = -dayOffset;
    if (daysBefore === 0) return `Il giorno stesso alle ${time}`;
    if (daysBefore === 1) return `Il giorno prima alle ${time}`;
    if (daysBefore === 7) return `Una settimana prima alle ${time}`;
    return `${String(daysBefore)} giorni prima alle ${time}`;
  }
  if (minutes === 0) return 'All’inizio';
  if (minutes % 10080 === 0) {
    const weeks = minutes / 10080;
    return weeks === 1 ? '1 settimana prima' : `${String(weeks)} settimane prima`;
  }
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '1 giorno prima' : `${String(days)} giorni prima`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 ora prima' : `${String(hours)} ore prima`;
  }
  return `${String(minutes)} minuti prima`;
}
