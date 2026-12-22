import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Bell, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { COMMODITIES, type WatchlistItem } from '@qg/shared';
import { QueryState } from '@/components/query-state';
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
import { DragLayer } from '@/components/drag-layer';
import { dragEnded, dragStarted, useHoldToDragSensors } from '@/lib/drag';
import { useLiveQuote } from '@/lib/live';
import { useDebounced } from '@/lib/use-debounced';
import { AnimatedItem, AnimatedList, SelectionIndicator } from '@/lib/motion';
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
import { Disclaimer, PriceChange, QuoteBadges, QuotePrice, Sparkline } from './quote-parts';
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
      <div className="scrollbar-none -my-1.5 overflow-x-auto py-1.5" data-no-swipe>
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
  if (!status.data) return null;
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
  const sensors = useHoldToDragSensors();
  const reorder = useReorderWatchlist();
  const [active, setActive] = useState<string | null>(null);
  const onEnd = ({ active: moved, over }: DragEndEvent) => {
    dragEnded();
    setActive(null);
    const from = symbols.indexOf(String(moved.id));
    const to = over ? symbols.indexOf(String(over.id)) : -1;
    if (from < 0 || to < 0 || from === to) return;
    reorder.mutate(arrayMove(symbols, from, to), {
      onError: (error) => toast.error(errorMessage(error)),
    });
  };
  const activeItem = watchlist.data?.find((item) => item.symbol === active);
  return (
    <QueryState query={watchlist} label="la lista dei titoli">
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
          <div className="space-y-2">
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={({ active: picked }) => {
                dragStarted();
                setActive(String(picked.id));
              }}
              onDragEnd={onEnd}
              onDragCancel={() => {
                dragEnded();
                setActive(null);
              }}
            >
              <SortableContext items={symbols} strategy={verticalListSortingStrategy}>
                <ul className="divide-y rounded-xl border bg-card">
                  <AnimatedList>
                    {items.map((item, index) => (
                      <WatchlistRow
                        key={item.symbol}
                        item={item}
                        index={index}
                        count={items.length}
                        symbols={symbols}
                        sparkline={sparklines.data?.[item.symbol]}
                      />
                    ))}
                  </AnimatedList>
                </ul>
              </SortableContext>
              <DragLayer
                dropAnimation={{ duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
              >
                {activeItem && (
                  <div className="scale-[1.02] cursor-grabbing rounded-xl border bg-card shadow-2xl">
                    <div className="flex items-center gap-3 pr-3">
                      <RowBody item={activeItem} sparkline={sparklines.data?.[activeItem.symbol]} />
                      <span className="size-9 shrink-0" aria-hidden />
                    </div>
                  </div>
                )}
              </DragLayer>
            </DndContext>
            {items.length > 1 && (
              <p className="text-center text-xs text-muted-foreground">
                Tieni premuto un titolo e trascinalo per cambiare l&apos;ordine.
              </p>
            )}
          </div>
        )
      }
    </QueryState>
  );
}

function WatchlistRow({
  item,
  index,
  count,
  symbols,
  sparkline,
}: {
  item: WatchlistItem;
  index: number;
  count: number;
  symbols: string[];
  sparkline: number[] | undefined;
}) {
  const remove = useRemoveFromWatchlist();
  const reorder = useReorderWatchlist();
  const { setNodeRef, listeners, isDragging, transform, transition } = useSortable({
    id: item.symbol,
  });
  const move = (delta: number) => {
    const next = [...symbols];
    next.splice(index, 1);
    next.splice(index + delta, 0, item.symbol);
    reorder.mutate(next);
  };
  return (
    // No layout animation and no clipping here: the row slides by the drag's own transform.
    <AnimatedItem layout={false} className="group/row overflow-visible">
      <div
        ref={setNodeRef}
        {...listeners}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={cn(
          'relative flex touch-manipulation items-center gap-3 bg-card pr-3 select-none group-first/row:rounded-t-xl group-last/row:rounded-b-xl [-webkit-touch-callout:none]',
          isDragging && 'z-10 opacity-30',
        )}
      >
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
            <DropdownMenuItem disabled={index === count - 1} onSelect={() => move(1)}>
              <ArrowDown aria-hidden />
              Sposta giù
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() =>
                remove.mutate(item.symbol, {
                  onSuccess: () => toast.success(`${item.symbol} tolto dalla lista.`),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
            >
              <Trash2 aria-hidden />
              Togli dalla lista
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </AnimatedItem>
  );
}

/** The symbol, its small chart and its price (the row, and the copy that follows the finger). */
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
            points={sparkline}
            up={quote?.change === null || quote?.change === undefined ? null : quote.change >= 0}
            label={`Andamento di oggi di ${item.symbol}`}
          />
        </span>
        <span className="flex flex-col items-end gap-0.5 text-right">
          <QuotePrice quote={quote} />
          <PriceChange quote={quote} className="text-xs" />
        </span>
      </Link>
      <span className="hidden md:block">
        <QuoteBadges quote={quote} />
      </span>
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
            Cerca per nome o simbolo. Per la Borsa di Milano i simboli finiscono in .MI (es.
            ENI.MI), per Xetra in .DE. Oro, petrolio e le altre materie prime si trovano anche per
            nome italiano.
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
