import { ArrowLeft, Plus } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { commodityFor, HISTORY_RANGES, HISTORY_RANGE_LABELS, type HistoryRange } from '@qg/shared';
import { QGSegment } from '@/components/qg-segment';
import { QueryState } from '@/components/query-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useLiveQuote } from '@/lib/live';
import { usePersistentState } from '@/lib/use-persistent-state';
import { AlertsPanel } from './alerts-panel';
import { useAddToWatchlist, useHistory, useQuote, useWatchlist } from './api';
import { NewsSection } from './news-section';
import { SymbolPatternsSection } from './patterns-panel';
import { PriceChart, type ChartKind } from './price-chart';
import { Disclaimer, PriceChange, QuoteState, QuotePrice } from './quote-parts';

const CHART_KINDS: { value: ChartKind; label: string }[] = [
  { value: 'line', label: 'Linea' },
  { value: 'candles', label: 'Candele' },
];
const RANGES = HISTORY_RANGES.map((value) => ({ value, label: HISTORY_RANGE_LABELS[value] }));

export function SymbolPage() {
  const symbol = (useParams().symbol ?? '').toUpperCase();
  const loaded = useQuote(symbol);
  const quote = useLiveQuote(symbol, loaded.data);
  const watchlist = useWatchlist();
  const add = useAddToWatchlist();
  const [range, setRange] = usePersistentState<HistoryRange>('qg.market.range', '1mo', (value) =>
    (HISTORY_RANGES as readonly unknown[]).includes(value),
  );
  const history = useHistory(symbol, range);
  const [kind, setKind] = usePersistentState<ChartKind>('qg.market.chartKind', 'line', (value) =>
    (['line', 'candles'] as unknown[]).includes(value),
  );
  const item = watchlist.data?.find((entry) => entry.symbol === symbol);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Torna ai mercati">
            <Link to="/mercati">
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <div>
            <h1 className="qg-h1">{symbol}</h1>
            {item && (
              <p className="text-sm text-muted-foreground">
                {item.name} · {commodityFor(symbol)?.unit ?? item.exchange}
              </p>
            )}
          </div>
        </div>
        {watchlist.data && !item && (
          <Button
            variant="outline"
            disabled={add.isPending}
            onClick={() =>
              add.mutate(symbol, {
                onSuccess: () => toast.success(`${symbol} aggiunto alla lista.`),
                onError: (error) => toast.error(errorMessage(error)),
              })
            }
          >
            <Plus aria-hidden />
            Aggiungi alla lista
          </Button>
        )}
      </header>

      <QueryState
        query={loaded}
        label="la quotazione"
        skeleton={<Skeleton className="h-16 w-64" />}
      >
        {() => (
          <section aria-label="Quotazione" className="space-y-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <QuotePrice quote={quote} className="text-3xl" />
              <PriceChange quote={quote} className="text-lg" />
            </div>
            <QuoteState quote={quote} showProvider />
            {quote?.asOf && (
              <p className="qg-num text-xs text-muted-foreground">
                Ultimo prezzo: {formatDateTime(quote.asOf)}
              </p>
            )}
          </section>
        )}
      </QueryState>

      <section aria-label="Grafico" className="space-y-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <QGSegment label="Periodo" options={RANGES} value={range} onChange={setRange} />
          <QGSegment
            label="Tipo di grafico"
            options={CHART_KINDS}
            value={kind}
            onChange={setKind}
          />
        </div>
        <QueryState
          query={history}
          label="il grafico"
          skeleton={<Skeleton className="h-72 w-full" />}
        >
          {(data) =>
            data.points.length < 2 ? (
              <p className="py-20 text-center text-sm text-muted-foreground">
                Nessun dato per questo periodo.
              </p>
            ) : (
              <PriceChart
                history={data}
                intraday={data.range === '1d' || data.range === '5d'}
                kind={kind}
                quote={quote}
              />
            )
          }
        </QueryState>
        {item?.exchange === 'Spot' && (
          <p className="text-xs text-muted-foreground">
            Il grafico è del contratto future più vicino, la linea tratteggiata è il prezzo di
            adesso.
          </p>
        )}
      </section>

      <SymbolPatternsSection symbol={symbol} />

      <NewsSection symbol={symbol} />

      <section id="avvisi" aria-labelledby="alerts-heading" className="space-y-3">
        <h2 id="alerts-heading" className="text-lg font-semibold">
          Avvisi di prezzo
        </h2>
        <AlertsPanel symbol={symbol} />
      </section>
      <Disclaimer />
    </div>
  );
}
