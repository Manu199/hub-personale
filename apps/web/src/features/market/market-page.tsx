import { RowsSkeleton } from '@/components/skeletons';
import { ArrowDown, ArrowUp, Bell, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { COMMODITIES, type WatchlistItem } from '@qg/shared';
import { QueryState } from '@/components/query-state';
import { SortableList } from '@/components/sortable-list';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { useLiveQuote } from '@/lib/live';
import { useDebounced } from '@/lib/use-debounced';
import { QGDeleteRow } from '@/components/qg-rows';
import { deleteWithUndo, usePendingDeletes } from '@/lib/undo';
import { moved } from '@/lib/moved';
import { SelectionIndicator } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { AlertsPanel } from './alerts-panel';
import {
  useAddToWatchlist,
  useMarketStatus,
  useRemoveFromWatchlist,
  useReorderWatchlist,
  useSparklines,
  useSymbolSearch,
  useWatchlist,
} from './api';
import { PatternScanPanel } from './patterns-panel';
import { PortfolioPanel } from './portfolio-panel';
import { Disclaimer, PriceChange, QuoteState, QuotePrice, Sparkline } from './quote-parts';
import { liveSparkline } from './live-bar';
import { QGAnimatedMark } from '@/components/qg-motion';

const TABS = [
  { id: 'lista', label: 'Lista' },
  { id: 'segnali', label: 'Segnali' },
  { id: 'portafoglio', label: 'Portafoglio' },
  { id: 'avvisi', label: 'Avvisi' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function MarketPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: TabId = TABS.some((item) => item.id === searchParams.get('tab'))
    ? (searchParams.get('tab') as TabId)
    : 'lista';
  const [adding, setAdding] = useState(false);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="qg-display">Mercati</h1>
        {tab === 'lista' && (
          <Button onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Aggiungi titolo
          </Button>
        )}
      </header>
      <MarketStatusStrip />
      <div className="scrollbar-none -mt-1.5 mb-3.5 overflow-x-auto py-1.5" data-no-swipe>
        <div
          role="tablist"
          aria-label="Sezioni dei mercati"
          className="flex w-max gap-1 rounded-lg bg-muted p-1"
        >
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setSearchParams(item.id === 'lista' ? {} : { tab: item.id })}
              className={cn(
                'qg-tap relative isolate rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                tab === item.id ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab === item.id && (
                <SelectionIndicator
                  layoutId="market-tab"
                  className="rounded-md bg-card shadow-sm dark:bg-background"
                />
              )}
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'lista' && <Watchlist onAdd={() => setAdding(true)} />}
      {tab === 'segnali' && <PatternScanPanel />}
      {tab === 'portafoglio' && <PortfolioPanel />}
      {tab === 'avvisi' && <AlertsPanel />}
      <Disclaimer />
      {adding && <AddSymbolDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function MarketStatusStrip() {
  const status = useMarketStatus();
  // Its line is there from the start, or the list below would jump.
  if (!status.data) return <div className="h-5" />;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Stato delle borse">
      {status.data.exchanges.map((exchange) => (
        <li key={exchange.exchange} className="flex items-center gap-2">
          <span
            className={cn(
              'size-2 rounded-full',
              exchange.state === 'open'
                ? 'bg-success'
                : exchange.state === 'closed'
                  ? 'bg-muted-foreground/40'
                  : 'bg-warning',
            )}
            aria-hidden
          />
          <span className="font-medium">{exchange.label}</span>
          <span className="text-muted-foreground">{exchange.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function Watchlist({ onAdd }: { onAdd: () => void }) {
  const watchlist = useWatchlist();
  const symbols = watchlist.data?.map((item) => item.symbol) ?? [];
  const sparklines = useSparklines(symbols);
  const reorder = useReorderWatchlist();
  const deleting = usePendingDeletes();
  return (
    <QueryState query={watchlist} label="la lista dei titoli" skeleton={<RowsSkeleton rows={5} />}>
      {(items) =>
        items.length === 0 ? (
          <div className="rounded-xl border border-dashed py-12 text-center">
            <p className="text-sm text-muted-foreground">La lista è vuota.</p>
            <Button variant="outline" className="mt-3" onClick={onAdd}>
              <Plus aria-hidden />
              Aggiungi il primo titolo
            </Button>
          </div>
        ) : (
          <div>
            <SortableList
              items={items}
              getId={(item) => item.symbol}
              onReorder={(next) => reorder.mutateAsync(next.map((item) => item.symbol))}
              className="divide-y rounded-xl border bg-card"
              closed={(item) => deleting.has(`watch:${item.symbol}`)}
              hint
            >
              {(item, index) => (
                <WatchlistRow
                  item={item}
                  index={index}
                  symbols={symbols}
                  sparkline={sparklines.data?.[item.symbol]}
                />
              )}
            </SortableList>
          </div>
        )
      }
    </QueryState>
  );
}

function WatchlistRow({
  item,
  index,
  symbols,
  sparkline,
}: {
  item: WatchlistItem;
  index: number;
  symbols: string[];
  sparkline: number[] | undefined;
}) {
  const remove = useRemoveFromWatchlist();
  const reorder = useReorderWatchlist();
  const move = (delta: number) => {
    reorder.mutate(moved(symbols, index, delta), {
      onError: (error) => toast.error(errorMessage(error)),
    });
  };
  const erase = () =>
    deleteWithUndo(`watch:${item.symbol}`, `${item.symbol} tolto dalla lista.`, () =>
      remove.mutateAsync(item.symbol),
    );
  return (
    <QGDeleteRow label="Togli" flat className="flex items-center gap-3 pr-3" onDelete={erase}>
      <RowBody item={item} sparkline={sparkline} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Azioni per ${item.symbol}`}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link to={`/mercati/${encodeURIComponent(item.symbol)}#avvisi`}>
              <Bell aria-hidden />
              Avvisi di prezzo
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={index === 0} onSelect={() => move(-1)}>
            <ArrowUp aria-hidden />
            Sposta su
          </DropdownMenuItem>
          <DropdownMenuItem disabled={index === symbols.length - 1} onSelect={() => move(1)}>
            <ArrowDown aria-hidden />
            Sposta giù
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => void erase()}>
            <Trash2 aria-hidden />
            Togli dalla lista
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </QGDeleteRow>
  );
}

/** The symbol, its small chart and its price. */
function RowBody({ item, sparkline }: { item: WatchlistItem; sparkline: number[] | undefined }) {
  const quote = useLiveQuote(item.symbol, item.quote);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3">
      <Link
        to={`/mercati/${encodeURIComponent(item.symbol)}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{item.symbol}</span>
          <span className="block truncate text-xs text-muted-foreground">{item.name}</span>
        </span>
        <span className="hidden sm:block">
          <Sparkline
            points={liveSparkline(sparkline, quote)}
            up={quote?.change === null || quote?.change === undefined ? null : quote.change >= 0}
            label={`Andamento di oggi di ${item.symbol}`}
          />
        </span>
        <span className="flex flex-col items-end gap-0.5 text-right">
          <QuotePrice quote={quote} />
          <PriceChange quote={quote} className="text-xs" />
        </span>
        <span className="hidden w-40 md:block">
          <QuoteState quote={quote} />
        </span>
      </Link>
    </div>
  );
}

/** Search by name or ticker (Yahoo symbols: ENI.MI for Milan, VWCE.DE for Xetra). */
function AddSymbolDialog({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim());
  const results = useSymbolSearch(debounced);
  const add = useAddToWatchlist();
  const watchlist = useWatchlist();
  const tracked = new Set((watchlist.data ?? []).map((item) => item.symbol));
  const addSymbol = (symbol: string, label: string) => {
    add.mutate(symbol, {
      onSuccess: () => {
        toast.success(`${label} aggiunto.`);
        onClose();
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Aggiungi un titolo</DialogTitle>
          <DialogDescription>
            Per nome o simbolo. Milano finisce in .MI (ENI.MI), Xetra in .DE.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            aria-label="Cerca un titolo"
            placeholder="Apple, ENI.MI, oro, petrolio…"
            className="pl-9"
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {debounced === '' && (
          <section aria-labelledby="commodities-title" className="space-y-2">
            <h3 id="commodities-title" className="text-sm font-medium">
              Materie prime
            </h3>
            <ul className="grid grid-cols-2 gap-2">
              {COMMODITIES.map((item) => {
                const present = tracked.has(item.symbol);
                return (
                  <li key={item.symbol}>
                    <button
                      type="button"
                      disabled={add.isPending || present}
                      aria-label={
                        present ? `${item.name}, già nella lista` : `Aggiungi ${item.name}`
                      }
                      className="flex min-h-14 w-full flex-col items-start justify-center rounded-lg border bg-card px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:hover:bg-card"
                      onClick={() => {
                        addSymbol(item.symbol, item.name);
                      }}
                    >
                      <span className="flex w-full items-center justify-between gap-2 font-medium">
                        {item.name}
                        {present ? (
                          <span className="text-xs font-normal text-muted-foreground">
                            in lista
                          </span>
                        ) : (
                          <Plus className="size-4 text-muted-foreground" aria-hidden />
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">{item.unit}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {results.isFetching && (
          <QGAnimatedMark variant="loader" size={16} label="Ricerca in corso" />
        )}
        {results.isError && (
          <p className="text-sm text-destructive">{errorMessage(results.error)}</p>
        )}
        {results.data?.length === 0 && debounced !== '' && !results.isFetching && (
          <p className="text-sm text-muted-foreground">Nessun risultato.</p>
        )}
        <ul className="divide-y rounded-lg border empty:hidden">
          {(debounced === '' ? [] : (results.data ?? [])).map((result) => (
            <li key={result.symbol}>
              <button
                type="button"
                disabled={add.isPending}
                className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-60"
                onClick={() => {
                  addSymbol(result.symbol, result.symbol);
                }}
              >
                <span className="w-24 shrink-0 font-semibold">{result.symbol}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{result.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {result.exchange}
                  {result.type ? ` · ${result.type}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
