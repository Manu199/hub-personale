import { CardsSkeleton } from '@/components/skeletons';
import { CARD_STATE_LABELS, CARD_STATES, type ReviewStats } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CountUp } from '@/lib/count-up';
import { formatCalendarDate } from '@/lib/format';
import { useReviewStats } from './api';

export function StatsPage() {
  const stats = useReviewStats();
  return (
    <QueryState
      query={stats}
      label="le statistiche"
      skeleton={<CardsSkeleton cards={4} className="grid gap-3 sm:grid-cols-2" />}
    >
      {(data) => <Stats stats={data} />}
    </QueryState>
  );
}

function Stats({ stats }: { stats: ReviewStats }) {
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Schede" value={stats.totalCards} />
        <Tile label="Ripassate oggi" value={stats.reviewedToday} />
        <Tile
          label="Ricordate (30 giorni)"
          value={stats.retention}
          format={(value) => `${percent.format(value)}%`}
        />
        <Tile label="Sospese" value={stats.suspended} />
      </dl>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Per stato</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            {CARD_STATES.map((state) => (
              <li key={state} className="flex justify-between rounded-md bg-muted px-3 py-2">
                <span className="text-muted-foreground">{CARD_STATE_LABELS[state]}</span>
                <span className="font-semibold qg-num">{stats.byState[state]}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <BarChart title="Ripassi negli ultimi 30 giorni" days={stats.history} unit="ripassi" />
        <BarChart title="In scadenza nei prossimi 14 giorni" days={stats.forecast} unit="schede" />
      </div>
    </div>
  );
}

const percent = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });

function Tile({
  label,
  value,
  format = (number) => String(Math.round(number)),
}: {
  label: string;
  value: number | null;
  format?: (value: number) => string;
}) {
  return (
    <div className="rounded-xl border p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold qg-num">
        {value === null ? '—' : <CountUp value={value} format={format} />}
      </dd>
    </div>
  );
}

/** Simple bars, one per day; the full numbers are in the screen-reader list. */
function BarChart({
  title,
  days,
  unit,
}: {
  title: string;
  days: { date: string; count: number }[];
  unit: string;
}) {
  const max = Math.max(1, ...days.map((day) => day.count));
  const total = days.reduce((sum, day) => sum + day.count, 0);
  return (
    <Card data-no-swipe>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {total} {unit} in totale
        </p>
      </CardHeader>
      <CardContent>
        <ol className="flex h-32 items-end gap-0.5" aria-label={title}>
          {days.map((day) => (
            <li
              key={day.date}
              className="flex h-full flex-1 items-end"
              title={`${formatCalendarDate(day.date)}: ${String(day.count)}`}
            >
              <span className="sr-only">
                {formatCalendarDate(day.date)}: {day.count}
              </span>
              <span
                className="w-full rounded-t-sm bg-primary/70"
                style={{
                  height: `${String((day.count / max) * 100)}%`,
                  minHeight: day.count > 0 ? 2 : 0,
                }}
                aria-hidden
              />
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
