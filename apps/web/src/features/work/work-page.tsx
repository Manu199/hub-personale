import { CardsSkeleton } from '@/components/skeletons';
import { ChevronLeft, ChevronRight, ExternalLink, RotateCcw, Settings2 } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { formatEuro, formatWorkMinutes, type WorkMonth } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Sensitive } from '@/components/sensitive';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isMonth, monthLabel, shiftMonth } from '@/features/expenses/months';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { formatCalendarDate, formatTime } from '@/lib/format';
import { romeToday } from '@/lib/rome-time';
import { useFollowWorkMonth, useRefreshWorkMonth, useWorkMonth, useWorkStatus } from './api';
import { QGEmpty, QGSaving } from '@/components/qg-motion';

/** Every day of the month, so the chart keeps its scale while the sheet is still being filled. */
function wholeMonth(work: WorkMonth): { date: string; minutes: number | null }[] {
  const [year = 0, month = 0] = work.month.split('-').map(Number);
  const minutes = new Map(work.days.map((day) => [day.date, day.minutes]));
  return Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, index) => {
    const date = `${work.month}-${String(index + 1).padStart(2, '0')}`;
    return { date, minutes: minutes.get(date) ?? null };
  });
}

/** «Lavoro»: the hours of the «Work hours» sheet, month by month (read only). */
export function WorkPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const thisMonth = romeToday().slice(0, 7);
  const monthParam = searchParams.get('mese');
  const month = isMonth(monthParam) && monthParam <= thisMonth ? monthParam : thisMonth;
  const status = useWorkStatus();
  const configured = status.data?.configured === true;
  const data = useWorkMonth(month, configured);
  useFollowWorkMonth(month, configured && month === thisMonth && data.isSuccess);
  const { refresh, refreshing } = useRefreshWorkMonth(month);
  const firstYear = status.data?.years[0];
  const goTo = (target: string) => {
    setSearchParams(target === thisMonth ? {} : { mese: target });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="qg-display">Lavoro</h1>
          <p className="text-sm text-muted-foreground">Dal foglio «Work hours».</p>
        </div>
        {configured && (
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={refreshing}
              onClick={() => {
                refresh().catch((error: unknown) => {
                  toast.error(errorMessage(error));
                });
              }}
            >
              {refreshing ? <QGSaving /> : <RotateCcw aria-hidden />}
              Aggiorna
            </Button>
            {data.data?.sheetUrl && (
              <Button variant="outline" asChild>
                <a href={data.data.sheetUrl} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden />
                  Apri il foglio
                </a>
              </Button>
            )}
          </div>
        )}
      </header>

      {status.data && !configured ? (
        <NotConfigured />
      ) : (
        <>
          <nav className="flex items-center justify-between gap-2" aria-label="Mese">
            <Button
              variant="outline"
              size="icon"
              aria-label="Mese precedente"
              disabled={firstYear !== undefined && month <= `${String(firstYear)}-01`}
              onClick={() => goTo(shiftMonth(month, -1))}
            >
              <ChevronLeft aria-hidden />
            </Button>
            <h2 className="text-lg font-medium first-letter:uppercase" aria-live="polite">
              {monthLabel(month)}
            </h2>
            <Button
              variant="outline"
              size="icon"
              aria-label="Mese successivo"
              disabled={month >= thisMonth}
              onClick={() => goTo(shiftMonth(month, 1))}
            >
              <ChevronRight aria-hidden />
            </Button>
          </nav>
          <QueryState
            query={data}
            label="le ore di lavoro"
            skeleton={<CardsSkeleton cards={2} lines={3} />}
          >
            {(work) => <MonthView work={work} current={month === thisMonth} />}
          </QueryState>
        </>
      )}
    </div>
  );
}

function NotConfigured() {
  return (
    <Alert>
      <Settings2 aria-hidden />
      <AlertTitle>Il foglio delle ore non è collegato</AlertTitle>
      <AlertDescription>
        <p>
          Ripubblica lo script di «Work hours» con il segreto di sola lettura, poi scrivi nel file
          .env del server WORK_HOURS_URL, WORK_HOURS_SECRET e WORK_HOURS_DOCUMENTS e riavvia QG.
        </p>
      </AlertDescription>
    </Alert>
  );
}

/** The sheet's gross and net of the whole month: a forecast while the month is still going. */
const WHOLE_MONTH_CELLS = new Set(['G20', 'G23']);

function MonthView({ work, current }: { work: WorkMonth; current: boolean }) {
  if (!work.exists) {
    return (
      <QGEmpty className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
        <p>
          Il foglio di questo mese non c&apos;è ancora: lo crea il bot al primo messaggio del mese.
        </p>
      </QGEmpty>
    );
  }
  const worked = work.days.filter((day) => day.minutes !== null && day.minutes > 0);
  const totals =
    current && work.pay
      ? work.totals.filter((total) => !WHOLE_MONTH_CELLS.has(total.cell))
      : work.totals;
  const max = Math.max(60, ...work.days.map((day) => day.minutes ?? 0));
  return (
    <div className="space-y-4">
      {work.stale && (
        <p className="qg-num text-sm text-warning">
          Google non risponde: sono i dati salvati alle {formatTime(new Date(work.fetchedAt))} del{' '}
          {formatCalendarDate(work.fetchedAt.slice(0, 10))}.
        </p>
      )}
      <div className={cn('grid gap-4 sm:grid-cols-2', work.pay && 'lg:grid-cols-3')}>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ore del mese
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold qg-num">
              <Sensitive>{formatWorkMinutes(work.totalMinutes)} h</Sensitive>
            </p>
            <p className="text-sm text-muted-foreground">
              {work.daysWorked === 1
                ? '1 giorno lavorato'
                : `${String(work.daysWorked)} giorni lavorati`}
            </p>
          </CardContent>
        </Card>
        {work.pay && (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Paga delle ore fatte
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-wrap gap-x-8 gap-y-2">
                <div>
                  <dt className="text-sm text-muted-foreground">Lordo</dt>
                  <dd className="text-2xl font-semibold qg-num">
                    <Sensitive>{formatEuro(work.pay.grossCents)}</Sensitive>
                  </dd>
                </div>
                {work.pay.netCents !== null && (
                  <div>
                    <dt className="text-sm text-muted-foreground">Netto stimato</dt>
                    <dd className="text-2xl font-semibold qg-num">
                      <Sensitive>{formatEuro(work.pay.netCents)}</Sensitive>
                    </dd>
                  </div>
                )}
              </dl>
              <p className="mt-2 text-sm text-muted-foreground">
                Senza ferie, malattia e festività pagate.
              </p>
            </CardContent>
          </Card>
        )}
        <Card className={cn(work.pay && 'sm:col-span-2 lg:col-span-1')}>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ore per giorno
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol
              className="flex h-24 items-end gap-px privacy:pointer-events-none privacy:blur-sm"
              aria-label="Ore per giorno"
            >
              {wholeMonth(work).map((day) => (
                <li key={day.date} className="flex h-full flex-1 flex-col justify-end">
                  <span className="sr-only">
                    {formatCalendarDate(day.date)}:{' '}
                    <Sensitive>
                      {day.minutes ? `${formatWorkMinutes(day.minutes)} h` : 'riposo'}
                    </Sensitive>
                  </span>
                  <span
                    className="w-full rounded-t-sm bg-primary/70"
                    style={{
                      height: `${String(((day.minutes ?? 0) / max) * 100)}%`,
                      minHeight: day.minutes ? 2 : 0,
                    }}
                    title={`${formatCalendarDate(day.date)}: ${day.minutes ? formatWorkMinutes(day.minutes) : '0:00'} h`}
                    aria-hidden
                  />
                </li>
              ))}
            </ol>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden>
              <span>1</span>
              <span>15</span>
              <span>{wholeMonth(work).length}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <h2>Giorni lavorati</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {worked.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nessun giorno lavorato in questo mese.
              </p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Giorni lavorati</caption>
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="pb-2 font-medium">
                      Giorno
                    </th>
                    <th scope="col" className="pb-2 font-medium">
                      Orario
                    </th>
                    <th scope="col" className="pb-2 text-right font-medium">
                      Ore
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {worked.map((day) => (
                    <tr key={day.date}>
                      <td className="py-1.5 first-letter:uppercase">
                        {formatCalendarDate(day.date)}
                      </td>
                      <td className="py-1.5 qg-num">
                        {day.start && day.end ? `${day.start}–${day.end}` : '—'}
                      </td>
                      <td className="py-1.5 text-right qg-num">
                        <Sensitive>{formatWorkMinutes(day.minutes ?? 0)}</Sensitive>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
        {totals.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                <h2>Dal foglio</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y text-sm">
                {totals.map((total) => (
                  <div key={total.cell} className="flex justify-between gap-3 py-1.5">
                    <dt className="text-muted-foreground">{total.label}</dt>
                    <dd className="text-right font-medium qg-num">
                      <Sensitive>{total.value}</Sensitive>
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
