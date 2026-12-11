import type { EventOccurrence, HomeData, SchoolEvent, SchoolEventKind } from '@qg/shared';
import { SCHOOL_KINDS, schoolEventTitle } from '@/features/school/kinds';
import { formatTime } from '@/lib/format';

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
  location: string | null;
  /** Set for school register events. */
  kind: SchoolEventKind | null;
}

/** Used when a calendar has no colour in the answer (it was deleted meanwhile). */
const FALLBACK_COLOR = '#2563eb';

function timeOf(allDay: boolean, start: string, end: string): string {
  if (allDay) return 'Tutto il giorno';
  return `${formatTime(new Date(start))}–${formatTime(new Date(end))}`;
}

function fromEvent(event: EventOccurrence, colors: Record<string, string>): AgendaItem {
  return {
    key: `event-${event.key}`,
    title: event.title,
    time: timeOf(event.allDay, event.start, event.end),
    allDay: event.allDay,
    startMs: event.allDay ? 0 : Date.parse(event.start),
    endMs: event.allDay ? Number.MAX_SAFE_INTEGER : Date.parse(event.end),
    color: colors[String(event.calendarId)] ?? FALLBACK_COLOR,
    location: event.location,
    kind: null,
  };
}

function fromSchool(event: SchoolEvent): AgendaItem {
  return {
    key: `school-${String(event.id)}`,
    title: schoolEventTitle(event),
    time: timeOf(event.allDay, event.start, event.end),
    allDay: event.allDay,
    startMs: event.allDay ? 0 : Date.parse(event.start),
    endMs: event.allDay ? Number.MAX_SAFE_INTEGER : Date.parse(event.end),
    color: SCHOOL_KINDS[event.kind].color,
    location: null,
    kind: event.kind,
  };
}

/** Calendar and register events of one day, all-day first, then by start time. */
export function agendaItems(home: HomeData, day: 'today' | 'tomorrow'): AgendaItem[] {
  const { agenda } = home;
  const events = day === 'today' ? agenda.today : agenda.tomorrow;
  const school = day === 'today' ? agenda.schoolToday : agenda.schoolTomorrow;
  return [
    ...events.map((event) => fromEvent(event, agenda.calendarColors)),
    ...school.map(fromSchool),
  ].sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title, 'it-IT'));
}

/** Black or white, whichever reads better on this "#rrggbb" background. */
export function readableOn(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  if (Number.isNaN(value)) return '#ffffff';
  const channel = (shift: number) => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  // Contrast with white vs with black: pick the higher.
  return 1.05 / (luminance + 0.05) >= (luminance + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
