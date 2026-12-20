import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import type { PatternSignalItem, SymbolPatterns } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCalendarDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePatternScan, useSymbolPatterns } from './api';
import { formatPrice } from './format';

const enc = encodeURIComponent;

function SignalList({
  signals,
  currency,
}: {
  signals: PatternSignalItem[];
  currency: string | null;
}) {
  return (
    <ul className="space-y-1.5">
      {signals.map((signal) => (
        <li key={signal.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span
            className={cn(
              'rounded-md px-1.5 py-0.5 text-xs font-medium',
              signal.action === 'BUY'
                ? 'bg-success/10 text-success'
                : 'bg-destructive/10 text-destructive',
            )}
          >
            {signal.action}
          </span>
          <span className="font-medium">{signal.name}</span>
          <span className="text-muted-foreground">
            livello{' '}
            <span className="qg-num text-foreground">{formatPrice(signal.level, currency)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function SessionTable({ patterns }: { patterns: SymbolPatterns }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">Dati delle sedute</summary>
      <div className="mt-2 overflow-x-auto" data-no-swipe>
        <table className="w-full text-right">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 text-left font-medium">
                Seduta
              </th>
              <th scope="col" className="font-medium">
                Apertura
              </th>
              <th scope="col" className="font-medium">
                Massimo
              </th>
              <th scope="col" className="font-medium">
                Minimo
              </th>
              <th scope="col" className="font-medium">
                Chiusura
              </th>
            </tr>
          </thead>
          <tbody>
            {patterns.candles.map((candle) => (
              <tr key={candle.date} className="border-t">
                <td className="py-1 pr-3 text-left whitespace-nowrap">
                  {formatCalendarDate(candle.date)}
                </td>
                {[candle.open, candle.high, candle.low, candle.close].map((value, index) => (
                  <td key={index} className="pl-3 whitespace-nowrap">
                    {formatPrice(value, patterns.currency)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** The scanner on one symbol, for its page. */
export function SymbolPatternsSection({ symbol }: { symbol: string }) {
  const patterns = useSymbolPatterns(symbol);
  return (
    <section aria-labelledby="patterns-heading" className="space-y-3">
      <h2 id="patterns-heading" className="text-lg font-semibold">
        Pattern candele
      </h2>
      <QueryState
        query={patterns}
        label="i pattern"
        skeleton={<Skeleton className="h-24 w-full" />}
      >
        {(data) => {
          const last = data.candles[0];
          return (
            <div className="space-y-3 rounded-xl border bg-card p-4">
              {last ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Ultima seduta chiusa:{' '}
                    <time dateTime={last.date} className="qg-num">
                      {formatCalendarDate(last.date)}
                    </time>
                  </p>
                  {data.signals.length > 0 ? (
                    <SignalList signals={data.signals} currency={data.currency} />
                  ) : (
                    <p className="text-sm">Nessun pattern nell&apos;ultima seduta.</p>
                  )}
                  <SessionTable patterns={data} />
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Servono almeno quattro sedute chiuse per cercare i pattern.
                </p>
              )}
            </div>
          );
        }}
      </QueryState>
    </section>
  );
}

/** The scanner on the whole list: only the symbols with a pattern. */
export function PatternScanPanel() {
  const scan = usePatternScan();
  return (
    <QueryState query={scan} label="i segnali" skeleton={<Skeleton className="h-40 w-full" />}>
      {(data) => {
        const found = data.items.filter((item) => item.signals.length > 0);
        return (
          <div className="space-y-3">
            {data.items.length === 0 && data.failed.length === 0 ? (
              <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                Aggiungi titoli alla lista per cercare i pattern.
              </p>
            ) : found.length === 0 ? (
              <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                Nessun pattern nella lista per l&apos;ultima seduta chiusa.
              </p>
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {found.map((item) => (
                  <li key={item.symbol}>
                    <Link
                      to={`/mercati/${enc(item.symbol)}`}
                      className="flex items-start gap-3 p-4 transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-semibold">{item.symbol}</span>
                          {item.name && (
                            <span className="truncate text-sm text-muted-foreground">
                              {item.name}
                            </span>
                          )}
                          {item.candles[0] && (
                            <time
                              dateTime={item.candles[0].date}
                              className="qg-num text-xs text-muted-foreground"
                            >
                              {formatCalendarDate(item.candles[0].date)}
                            </time>
                          )}
                        </p>
                        <SignalList signals={item.signals} currency={item.currency} />
                      </div>
                      <ChevronRight className="mt-1 size-4 text-muted-foreground" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {data.failed.length > 0 && (
              <p className="text-sm text-muted-foreground">
                Dati non disponibili per {data.failed.join(', ')}: riprova più tardi.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Pattern calcolati sulle candele giornaliere delle ultime sedute chiuse (Yahoo).
            </p>
          </div>
        );
      }}
    </QueryState>
  );
}
