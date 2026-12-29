import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { IconChip } from './widget-card';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useCalendars, useOccurrences } from '@/features/calendar/api';
import { useSchoolEvents, useSchoolStatus } from '@/features/school/api';
import { SCHOOL_KINDS } from '@/features/school/kinds';
import { usePersistentState } from '@/lib/use-persistent-state';
import { cn } from '@/lib/utils';
import { addDays, markDays, monthGrid, shiftMonth } from './month-grid';

const WEEKDAYS = [
  ['L', 'lunedì'],
  ['M', 'martedì'],
  ['M', 'mercoledì'],
  ['G', 'giovedì'],
  ['V', 'venerdì'],
  ['S', 'sabato'],
  ['D', 'domenica'],
] as const;

const monthFormatter = new Intl.DateTimeFormat('it-IT', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayFormatter = new Intl.DateTimeFormat('it-IT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

function utcDate(date: string): Date {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function describeCount(count: number): string {
  if (count === 0) return 'nessun impegno';
  return count === 1 ? '1 impegno' : `${String(count)} impegni`;
}

/**
 * The month at a glance: a dot for each calendar with something on that day (the register's
 * events too), with the same calendars hidden as on the Calendario page. A day opens the
 * calendar on that date.
 */
export function MonthWidget({ today }: { today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const weeks = monthGrid(month);
  const firstDay = weeks[0]?.[0]?.date ?? `${month}-01`;
  const lastDay = weeks.at(-1)?.[6]?.date ?? `${month}-28`;
  const range = { from: firstDay, to: addDays(lastDay, 1) };

  // Same per-device choices as the calendar page: what is hidden there is hidden here.
  const [hidden] = usePersistentState<number[]>(
    'qg.calendar.hidden',
    [],
    (value) => Array.isArray(value) && value.every((item) => typeof item === 'number'),
  );
  const [showSchool] = usePersistentState<boolean>(
    'qg.calendar.school',
    true,
    (value) => typeof value === 'boolean',
  );

  const calendars = useCalendars();
  const occurrences = useOccurrences(range);
  const schoolStatus = useSchoolStatus();
  const schoolEvents = useSchoolEvents(range, schoolStatus.data?.configured === true && showSchool);

  const colors = new Map((calendars.data ?? []).map((calendar) => [calendar.id, calendar.color]));
  const marks = markDays([
    ...(occurrences.data?.events ?? [])
      .filter((event) => !hidden.includes(event.calendarId))
      .map((event) => ({ ...event, color: colors.get(event.calendarId) ?? 'var(--primary)' })),
    ...(schoolEvents.data ?? [])
      .filter((event) => event.removedAt === null)
      .map((event) => ({ ...event, color: SCHOOL_KINDS[event.kind].color })),
  ]);

  const title = monthFormatter.format(utcDate(`${month}-01`));
  const isCurrentMonth = month === today.slice(0, 7);

  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <IconChip icon={CalendarDays} />
          <h2 className="first-letter:uppercase" aria-live="polite">
            {title}
          </h2>
        </CardTitle>
        <CardAction className="flex items-center gap-1">
          {!isCurrentMonth && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setMonth(today.slice(0, 7));
              }}
            >
              Oggi
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Mese precedente"
            onClick={() => {
              setMonth(shiftMonth(month, -1));
            }}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Mese successivo"
            onClick={() => {
              setMonth(shiftMonth(month, 1));
            }}
          >
            <ChevronRight aria-hidden />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        <table className="w-full table-fixed border-collapse text-center">
          <caption className="sr-only">Calendario di {title}</caption>
          <thead>
            <tr>
              {WEEKDAYS.map(([short, long]) => (
                <th
                  key={long}
                  scope="col"
                  abbr={long}
                  className="pb-1 text-xs font-medium text-muted-foreground"
                >
                  {short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week[0]?.date}>
                {week.map((day) => {
                  const mark = marks.get(day.date);
                  const isToday = day.date === today;
                  return (
                    <td key={day.date} className="p-0.5">
                      <Link
                        to={`/calendario?data=${day.date}`}
                        aria-label={`${dayFormatter.format(utcDate(day.date))}: ${describeCount(mark?.count ?? 0)}`}
                        aria-current={isToday ? 'date' : undefined}
                        className={cn(
                          'flex h-10 flex-col items-center justify-center gap-0.5 rounded-md text-sm qg-num transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                          !day.inMonth && 'text-muted-foreground',
                          isToday &&
                            'bg-primary font-semibold text-primary-foreground hover:bg-primary/90',
                        )}
                      >
                        <span>{Number(day.date.slice(8))}</span>
                        <span className="flex h-1.5 gap-0.5" aria-hidden>
                          {mark?.colors.slice(0, 3).map((color) => (
                            <span
                              key={color}
                              className={cn(
                                'size-1.5 rounded-full',
                                isToday && 'ring-1 ring-primary-foreground',
                              )}
                              style={{ backgroundColor: color }}
                            />
                          ))}
                        </span>
                      </Link>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {occurrences.isError && (
          <p className="text-sm text-destructive">Impegni non disponibili in questo momento.</p>
        )}
      </CardContent>
    </Card>
  );
}
