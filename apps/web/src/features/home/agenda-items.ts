import {
  addDays,
  type EventOccurrence,
  type HomeData,
  type SchoolEvent,
  type SchoolEventKind,
} from '@qg/shared';
import { SCHOOL_KINDS, schoolEventTitle } from '@/features/school/kinds';
import { formatTime } from '@/lib/format';
import { readableOn } from '@/lib/readable-on';

/** One line of the Home agenda: a calendar event or a school register event. */
export interface AgendaItem {
  key: string;
  title: string;
  /** "21:00–22:00", "Tutto il giorno". */
  time: string;
  allDay: boolean;
  /** For sorting (ms; all-day events first) and for telling past events. */
  startMs: number;
  endMs: number;
  color: string;
  /** Text on a `color` background. */
  onColor: string;
  location: string | null;
  /** Set for school register events. */
  kind: SchoolEventKind | null;
  /** The calendar on its day, with the event open. */
  to: string;
}

function calendarLink(date: string, event: Record<string, string>): string {
  return `/calendario?${new URLSearchParams({ data: date, ...event }).toString()}`;
}

/** Used when a calendar has no colour in the answer (it was deleted meanwhile). */
const FALLBACK_COLOR = 'var(--primary)';

function timeOf(allDay: boolean, start: string, end: string): string {
  if (allDay) return 'Tutto il giorno';
  return `${formatTime(new Date(start))}–${formatTime(new Date(end))}`;
}

function fromEvent(
  event: EventOccurrence,
  colors: Record<string, string>,
  date: string,
): AgendaItem {
  const color = colors[String(event.calendarId)] ?? FALLBACK_COLOR;
  return {
    key: `event-${event.key}`,
    title: event.title,
    time: timeOf(event.allDay, event.start, event.end),
    allDay: event.allDay,
    startMs: event.allDay ? 0 : Date.parse(event.start),
    endMs: event.allDay ? Number.MAX_SAFE_INTEGER : Date.parse(event.end),
    color,
    onColor: readableOn(color),
    location: event.location,
    kind: null,
    to: calendarLink(date, {
      evento: event.uid,
      ...(event.recurrenceId === null ? {} : { ricorrenza: event.recurrenceId }),
    }),
  };
}

function fromSchool(event: SchoolEvent, date: string): AgendaItem {
  return {
    key: `school-${String(event.id)}`,
    title: schoolEventTitle(event),
    time: timeOf(event.allDay, event.start, event.end),
    allDay: event.allDay,
    startMs: event.allDay ? 0 : Date.parse(event.start),
    endMs: event.allDay ? Number.MAX_SAFE_INTEGER : Date.parse(event.end),
    color: SCHOOL_KINDS[event.kind].color,
    onColor: readableOn(SCHOOL_KINDS[event.kind].color),
    location: null,
    kind: event.kind,
    to: calendarLink(date, { registro: String(event.id) }),
  };
}

/** Calendar and register events of one day, all-day first, then by start time. */
export function agendaItems(home: HomeData, day: 'today' | 'tomorrow'): AgendaItem[] {
  const { agenda } = home;
  const date = day === 'today' ? home.date : addDays(home.date, 1);
  const events = day === 'today' ? agenda.today : agenda.tomorrow;
  const school = day === 'today' ? agenda.schoolToday : agenda.schoolTomorrow;
  return [
    ...events.map((event) => fromEvent(event, agenda.calendarColors, date)),
    ...school.map((event) => fromSchool(event, date)),
  ].sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title, 'it-IT'));
}
