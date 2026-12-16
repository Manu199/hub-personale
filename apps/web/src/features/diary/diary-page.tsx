import {
  Bookmark,
  CalendarDays,
  Download,
  Loader2,
  Lock,
  MoreHorizontal,
  Plus,
  Search,
  Shapes,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { Category, EntryFilter, EntrySummary } from '@qg/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { errorMessage } from '@/lib/api';
import { formatLongDate } from '@/lib/format';
import { romeToday } from '@/lib/rome-time';
import { useInView } from '@/lib/use-in-view';
import {
  useCategories,
  useDeleteFilter,
  useEntries,
  useHeatmap,
  useSavedFilters,
  useSaveFilter,
  useTags,
  useVaultLock,
  useVaultStatus,
} from './api';
import { EntryCard } from './entry-card';
import { DiaryHeatmap } from './heatmap';
import { heatmapStart } from './heatmap-dates';
import { TransferDialog } from './transfer-dialog';
import { useDiaryFilter } from './use-diary-filter';
import { cn } from '@/lib/utils';
import { VaultDialog } from './vault-dialog';

const FLAG_LABELS = {
  important: 'Importanti',
  pinned: 'Fissate',
  review: 'Da rivedere',
  private: 'Private',
} as const;

const ALL = '__all__';

export function DiaryPage() {
  const { filter, setFilter, isFiltered } = useDiaryFilter();
  const categories = useCategories();
  const categoryById = useMemo(
    () => new Map((categories.data ?? []).map((category) => [category.id, category])),
    [categories.data],
  );
  const [dialog, setDialog] = useState<'transfer' | 'vault' | null>(null);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Diario</h1>
        <div className="flex items-center gap-2">
          <VaultIndicator onOpen={() => setDialog('vault')} />
          <Button asChild className="hidden sm:inline-flex">
            <Link to="/diario/nuova">
              <Plus aria-hidden />
              Nuova voce
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Altre azioni del diario">
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to="/diario/categorie">
                  <Shapes aria-hidden />
                  Categorie
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('vault')}>
                <Lock aria-hidden />
                Voci private
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDialog('transfer')}>
                <Download aria-hidden />
                Esporta e importa
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/diario/cestino">
                  <Trash2 aria-hidden />
                  Cestino
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <FilterBar
        filter={filter}
        setFilter={setFilter}
        categories={categories.data ?? []}
        isFiltered={isFiltered}
      />
      {!isFiltered && <HeatmapSection onSelect={(date) => setFilter({ from: date, to: date })} />}
      {!isFiltered && <PinnedEntries categoryById={categoryById} />}
      <Timeline filter={filter} categoryById={categoryById} />

      {/* Phones: a floating button, above the bottom navigation. */}
      <Button
        asChild
        size="icon"
        className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 size-14 rounded-full shadow-lg sm:hidden"
      >
        <Link to="/diario/nuova" aria-label="Nuova voce">
          <Plus className="size-6" aria-hidden />
        </Link>
      </Button>

      <TransferDialog
        open={dialog === 'transfer'}
        onOpenChange={(open) => setDialog(open ? 'transfer' : null)}
      />
      <VaultDialog
        open={dialog === 'vault'}
        onOpenChange={(open) => setDialog(open ? 'vault' : null)}
      />
    </div>
  );
}

function VaultIndicator({ onOpen }: { onOpen: () => void }) {
  const vault = useVaultStatus();
  const lock = useVaultLock();
  if (!vault.data?.configured) return null;
  if (!vault.data.unlocked) {
    return (
      <Button variant="ghost" size="sm" onClick={onOpen}>
        <Lock aria-hidden />
        <span className="hidden sm:inline">Sblocca private</span>
      </Button>
    );
  }
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() =>
        lock.mutate(undefined, { onSuccess: () => toast.success('Voci private bloccate.') })
      }
      title="Le voci private sono visibili: premi per bloccarle"
    >
      <Lock aria-hidden />
      <span className="hidden sm:inline">Blocca private</span>
    </Button>
  );
}

function FilterBar({
  filter,
  setFilter,
  categories,
  isFiltered,
}: {
  filter: EntryFilter;
  setFilter: (filter: EntryFilter, options?: { replace?: boolean }) => void;
  categories: Category[];
  isFiltered: boolean;
}) {
  const tags = useTags();
  const savedFilters = useSavedFilters();
  const saveFilter = useSaveFilter();
  const deleteFilter = useDeleteFilter();
  const [query, setQuery] = useState(filter.q ?? '');
  // Phones: the five filters fold behind one button, so the entries start near the top.
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [filter.categoryId, filter.tag, filter.flag, filter.from, filter.to].filter(
    (value) => value !== undefined,
  ).length;

  // Keep the box in sync when the URL changes (back button, saved filter, tag click):
  // adjusting state while rendering, as React recommends, instead of an extra effect.
  const [syncedQ, setSyncedQ] = useState(filter.q ?? '');
  if ((filter.q ?? '') !== syncedQ) {
    setSyncedQ(filter.q ?? '');
    setQuery(filter.q ?? '');
  }

  // Search as you type, without flooding history: replace the URL after a short pause.
  useEffect(() => {
    if (query === (filter.q ?? '')) return;
    const timer = setTimeout(() => {
      const { q: _q, ...rest } = filter;
      setFilter(query.trim() ? { ...rest, q: query.trim() } : rest, { replace: true });
    }, 300);
    return () => {
      clearTimeout(timer);
    };
  }, [query, filter, setFilter]);

  const update = (patch: Partial<EntryFilter>) => {
    const merged = { ...filter, ...patch };
    setFilter(
      Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)),
    );
  };

  return (
    <section aria-label="Ricerca e filtri" className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cerca nel diario…"
            aria-label="Cerca nel diario"
            className="h-10 pl-9"
          />
        </div>
        <Button
          variant="outline"
          className="h-10 md:hidden"
          aria-expanded={filtersOpen}
          aria-controls="diary-filters"
          onClick={() => {
            setFiltersOpen(!filtersOpen);
          }}
        >
          <SlidersHorizontal aria-hidden />
          Filtri
          {activeFilters > 0 && (
            <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground tabular-nums">
              <span className="sr-only">attivi: </span>
              {activeFilters}
            </span>
          )}
        </Button>
      </div>
      <div
        id="diary-filters"
        className={cn('grid-cols-2 gap-2 md:grid md:grid-cols-5', filtersOpen ? 'grid' : 'hidden')}
      >
        <Select
          value={filter.categoryId === undefined ? ALL : String(filter.categoryId)}
          onValueChange={(value) =>
            update({ categoryId: value === ALL ? undefined : Number(value) })
          }
        >
          <SelectTrigger aria-label="Categoria" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Tutte le categorie</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.id} value={String(category.id)}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filter.tag ?? ALL}
          onValueChange={(value) => update({ tag: value === ALL ? undefined : value })}
        >
          <SelectTrigger aria-label="Tag" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Tutti i tag</SelectItem>
            {filter.tag && !(tags.data ?? []).some((t) => t.path === filter.tag) && (
              <SelectItem value={filter.tag}>#{filter.tag}</SelectItem>
            )}
            {(tags.data ?? []).map((tag) => (
              <SelectItem key={tag.path} value={tag.path}>
                #{tag.path} ({tag.count})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filter.flag ?? ALL}
          onValueChange={(value) =>
            update({ flag: value === ALL ? undefined : (value as EntryFilter['flag']) })
          }
        >
          <SelectTrigger aria-label="Flag" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Tutte le voci</SelectItem>
            {Object.entries(FLAG_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1">
          <Label htmlFor="filter-from" className="shrink-0 text-xs text-muted-foreground">
            Dal
          </Label>
          <Input
            id="filter-from"
            type="date"
            value={filter.from ?? ''}
            max={filter.to}
            onChange={(event) => update({ from: event.target.value || undefined })}
            className="min-w-0"
          />
        </div>
        <div className="flex items-center gap-1">
          <Label htmlFor="filter-to" className="shrink-0 text-xs text-muted-foreground">
            Al
          </Label>
          <Input
            id="filter-to"
            type="date"
            value={filter.to ?? ''}
            min={filter.from}
            onChange={(event) => update({ to: event.target.value || undefined })}
            className="min-w-0"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(savedFilters.data ?? []).map((saved) => (
          <Badge key={saved.id} variant="outline" className="gap-1 py-1 pr-1 pl-2">
            <button
              type="button"
              onClick={() => setFilter(saved.filter)}
              className="hover:underline"
            >
              <Bookmark className="mr-1 inline size-3" aria-hidden />
              {saved.name}
            </button>
            <button
              type="button"
              onClick={() =>
                deleteFilter.mutate(saved.id, {
                  onSuccess: () => toast.success(`Filtro "${saved.name}" eliminato.`),
                  onError: (error) => toast.error(errorMessage(error)),
                })
              }
              aria-label={`Elimina il filtro ${saved.name}`}
              className="rounded p-0.5 hover:bg-muted"
            >
              <X className="size-3" aria-hidden />
            </button>
          </Badge>
        ))}
        {isFiltered && (
          <>
            <SaveFilterForm
              pending={saveFilter.isPending}
              onSave={(name, done) =>
                saveFilter.mutate(
                  { name, filter },
                  {
                    onSuccess: () => {
                      toast.success(`Filtro "${name}" salvato.`);
                      done();
                    },
                    onError: (error) => toast.error(errorMessage(error)),
                  },
                )
              }
            />
            <Button variant="ghost" size="sm" onClick={() => setFilter({})}>
              <X aria-hidden />
              Azzera filtri
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** "Salva filtro" opens a small inline field for the name. */
function SaveFilterForm({
  pending,
  onSave,
}: {
  pending: boolean;
  onSave: (name: string, done: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Bookmark aria-hidden />
        Salva filtro
      </Button>
    );
  }
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) {
          onSave(name.trim(), () => {
            setName('');
            setOpen(false);
          });
        }
      }}
    >
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Nome del filtro"
        aria-label="Nome del filtro"
        maxLength={60}
        className="h-8 w-40"
        // The field appears because the user asked for it: focus it.
        // eslint-disable-next-line jsx-a11y-x/no-autofocus
        autoFocus
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      />
      <Button type="submit" size="sm" disabled={!name.trim() || pending}>
        Salva
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
        Annulla
      </Button>
    </form>
  );
}

function HeatmapSection({ onSelect }: { onSelect: (date: string) => void }) {
  const today = romeToday();
  const heatmap = useHeatmap(heatmapStart(today), today);
  const counts = useMemo(
    () => new Map((heatmap.data?.days ?? []).map((day) => [day.date, day.count])),
    [heatmap.data],
  );
  return (
    <details className="group rounded-xl border bg-card px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
        <CalendarDays className="size-4" aria-hidden />
        Attività dell&apos;ultimo anno
        <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Mostra</span>
      </summary>
      <div className="mt-3">
        {heatmap.isPending ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <DiaryHeatmap today={today} counts={counts} onSelect={onSelect} />
        )}
      </div>
    </details>
  );
}

function PinnedEntries({ categoryById }: { categoryById: Map<number, Category> }) {
  const pinned = useEntries({ flag: 'pinned' });
  const entries = pinned.data?.pages.flatMap((page) => page.entries) ?? [];
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="pinned-title" className="space-y-2">
      <h2 id="pinned-title" className="text-sm font-medium text-muted-foreground">
        Fissate in alto
      </h2>
      <div className="grid gap-2 md:grid-cols-2">
        {entries.slice(0, 6).map((entry) => (
          <EntryCard
            key={entry.id}
            entry={entry}
            category={categoryById.get(entry.categoryId)}
            showDate
          />
        ))}
      </div>
    </section>
  );
}

function groupByDay(entries: EntrySummary[]): [string, EntrySummary[]][] {
  const groups = new Map<string, EntrySummary[]>();
  for (const entry of entries) {
    const list = groups.get(entry.localDate) ?? [];
    list.push(entry);
    groups.set(entry.localDate, list);
  }
  return [...groups.entries()];
}

function Timeline({
  filter,
  categoryById,
}: {
  filter: EntryFilter;
  categoryById: Map<number, Category>;
}) {
  const query = useEntries(filter);
  const { ref, inView } = useInView<HTMLDivElement>();
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    if (inView && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [inView, hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (query.isPending) {
    return (
      <div role="status" aria-label="Caricamento in corso" className="space-y-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-24 w-full rounded-xl" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">
        {errorMessage(query.error)}{' '}
        <Button variant="link" className="h-auto p-0" onClick={() => void query.refetch()}>
          Riprova
        </Button>
      </div>
    );
  }

  const entries = query.data.pages.flatMap((page) => page.entries);
  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
        <p className="font-medium">
          {Object.keys(filter).length > 0
            ? 'Nessuna voce corrisponde ai filtri.'
            : 'Il diario è vuoto.'}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {Object.keys(filter).length > 0
            ? 'Prova con meno filtri o con parole diverse.'
            : 'Scrivi la prima voce: una cosa imparata oggi, un’idea, un appunto.'}
        </p>
        <Button asChild>
          <Link to="/diario/nuova">
            <Plus aria-hidden />
            Nuova voce
          </Link>
        </Button>
      </div>
    );
  }

  const searching = Boolean(filter.q);
  return (
    <section
      aria-label={searching ? 'Risultati della ricerca' : 'Voci per giorno'}
      className="space-y-5"
    >
      {searching ? (
        <div className="space-y-2">
          {entries.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              category={categoryById.get(entry.categoryId)}
              showDate
            />
          ))}
        </div>
      ) : (
        groupByDay(entries).map(([day, dayEntries]) => (
          <div key={day} className="space-y-2">
            <h2 className="sticky top-12 z-10 bg-background/90 py-1 text-sm font-medium text-muted-foreground backdrop-blur first-letter:uppercase md:top-0">
              {formatLongDate(new Date(`${day}T12:00:00Z`))}
            </h2>
            {dayEntries.map((entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                category={categoryById.get(entry.categoryId)}
              />
            ))}
          </div>
        ))
      )}
      <div ref={ref} className="flex justify-center py-4">
        {isFetchingNextPage && (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Caricamento" />
        )}
        {!hasNextPage && entries.length > 10 && (
          <p className="text-xs text-muted-foreground">Fine del diario.</p>
        )}
      </div>
    </section>
  );
}
