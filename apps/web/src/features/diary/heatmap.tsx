import { useMemo } from 'react';
import { formatLongDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays, heatmapStart, weekday } from './heatmap-dates';

const WEEKDAY_LABELS = ['lun', '', 'mer', '', 'ven', '', ''];
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const CELL = 11;
const GAP = 3;

function level(count: number): number {
  if (count === 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 5) return 3;
  return 4;
}

/**
 * GitHub-style calendar of the last year: one square per day, darker = more entries.
 * Each day is a button that filters the timeline to that day.
 */
export function DiaryHeatmap({
  today,
  counts,
  selected,
  onSelect,
}: {
  today: string;
  counts: Map<string, number>;
  selected?: string | undefined;
  onSelect: (date: string) => void;
}) {
  const weeks = useMemo(() => {
    const start = heatmapStart(today);
    const result: string[][] = [];
    for (let day = start; day <= today; day = addDays(day, 1)) {
      if (weekday(day) === 0) result.push([]);
      result.at(-1)?.push(day);
    }
    return result;
  }, [today]);

  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const width = weeks.length * (CELL + GAP) + 24;
  const height = 7 * (CELL + GAP) + 16;

  return (
    <figure className="space-y-2">
      <div className="overflow-x-auto pb-1" data-no-swipe>
        <svg
          width={width}
          height={height}
          role="group"
          aria-label={`Voci per giorno nell'ultimo anno: ${String(total)} in totale`}
          className="text-muted-foreground"
        >
          {weeks.map((week, column) => {
            const first = week[0];
            const showMonth = first !== undefined && (column === 0 || first.slice(8) <= '07');
            return showMonth && first ? (
              <text
                key={`m-${first}`}
                x={24 + column * (CELL + GAP)}
                y={9}
                className="fill-current text-[9px]"
              >
                {MONTHS[Number(first.slice(5, 7)) - 1]}
              </text>
            ) : null;
          })}
          {WEEKDAY_LABELS.map((label, row) =>
            label ? (
              <text
                key={label}
                x={0}
                y={16 + row * (CELL + GAP) + 9}
                className="fill-current text-[9px]"
              >
                {label}
              </text>
            ) : null,
          )}
          {weeks.map((week, column) =>
            week.map((day) => {
              const count = counts.get(day) ?? 0;
              const label = `${formatLongDate(new Date(`${day}T12:00:00Z`))}: ${count === 0 ? 'nessuna voce' : count === 1 ? '1 voce' : `${String(count)} voci`}`;
              return (
                <rect
                  key={day}
                  x={24 + column * (CELL + GAP)}
                  y={16 + weekday(day) * (CELL + GAP)}
                  width={CELL}
                  height={CELL}
                  rx={2}
                  role="button"
                  tabIndex={count > 0 ? 0 : -1}
                  aria-label={label}
                  aria-pressed={selected === day}
                  onClick={() => count > 0 && onSelect(day)}
                  onKeyDown={(event) => {
                    if ((event.key === 'Enter' || event.key === ' ') && count > 0) {
                      event.preventDefault();
                      onSelect(day);
                    }
                  }}
                  className={cn(
                    'heatmap-cell outline-none focus-visible:stroke-ring focus-visible:stroke-2',
                    count > 0 && 'cursor-pointer',
                    selected === day && 'stroke-foreground stroke-2',
                  )}
                  data-level={level(count)}
                >
                  <title>{label}</title>
                </rect>
              );
            }),
          )}
        </svg>
      </div>
      <figcaption className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
        meno
        {[0, 1, 2, 3, 4].map((value) => (
          <svg key={value} width={CELL} height={CELL} aria-hidden>
            <rect width={CELL} height={CELL} rx={2} className="heatmap-cell" data-level={value} />
          </svg>
        ))}
        più
      </figcaption>
    </figure>
  );
}
