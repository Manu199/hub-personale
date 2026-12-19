import { useMemo } from 'react';
import { addDays, isoWeekday, type HabitDay } from '@qg/shared';
import { formatCalendarDate } from '@/lib/format';

const CELL = 11;
const GAP = 3;
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/**
 * The habit's last year, one square per day (Monday at the top): full colour when done, faded
 * when started but short of the target, grey when due and missed, empty when not due.
 */
export function HabitHeatmap({
  days,
  color,
  name,
}: {
  days: HabitDay[];
  color: string;
  name: string;
}) {
  const weeks = useMemo(() => {
    const first = days[0];
    if (!first) return [];
    // Pad the first week so every column starts on Monday.
    const padded: (HabitDay | null)[] = [];
    for (let day = isoWeekday(first.date); day > 1; day -= 1) padded.push(null);
    padded.push(...days);
    const result: (HabitDay | null)[][] = [];
    for (let index = 0; index < padded.length; index += 7)
      result.push(padded.slice(index, index + 7));
    return result;
  }, [days]);

  const done = days.filter((day) => day.done).length;
  const width = weeks.length * (CELL + GAP);
  const height = 7 * (CELL + GAP) + 14;

  return (
    <figure className="space-y-1">
      <div className="overflow-x-auto pb-1" data-no-swipe>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`Storico di «${name}»: fatta ${String(done)} volte nell'ultimo anno`}
          className="text-muted-foreground"
        >
          {weeks.map((week, column) => {
            const monday = week.find((day) => day !== null);
            const label =
              monday &&
              (column === 0 || addDays(monday.date, -7).slice(5, 7) !== monday.date.slice(5, 7))
                ? MONTHS[Number(monday.date.slice(5, 7)) - 1]
                : null;
            return (
              <g key={monday?.date ?? column}>
                {label && (
                  <text x={column * (CELL + GAP)} y={9} className="fill-current text-[9px]">
                    {label}
                  </text>
                )}
                {week.map((day, row) =>
                  day ? (
                    <rect
                      key={day.date}
                      x={column * (CELL + GAP)}
                      y={14 + row * (CELL + GAP)}
                      width={CELL}
                      height={CELL}
                      rx={2}
                      fill={day.done || day.count > 0 ? color : 'currentColor'}
                      fillOpacity={day.done ? 1 : day.count > 0 ? 0.45 : day.due ? 0.18 : 0.05}
                    >
                      <title>
                        {formatCalendarDate(day.date)}:{' '}
                        {day.done
                          ? 'fatta'
                          : day.count > 0
                            ? `${String(day.count)} volte`
                            : day.due
                              ? 'non fatta'
                              : 'non prevista'}
                      </title>
                    </rect>
                  ) : null,
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}
